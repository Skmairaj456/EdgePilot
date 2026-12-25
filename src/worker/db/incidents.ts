import type {
  EvidenceItem,
  Incident,
  IncidentDetail,
  IncidentQuery,
  Page,
  UpdateIncident,
} from "../../shared/records.ts";
import { ApiError } from "../http/errors.ts";
import { redactSecrets } from "../security/redact.ts";
import { type IncidentRow, searchWords, toIncident, toListedIncident } from "./incident-rows.ts";
import { listRunsOfIncident } from "./runs.ts";
import { IN_OWN_WORKSPACE, requireWorkspace } from "./workspaces.ts";

const MAX_NOTE = 2_000;
const RELATED = 4;
const missing = () => new ApiError("not_found", "That incident does not exist.");

// "severity" puts incidents that are not classified yet at the end.
const orders: Record<IncidentQuery["sort"], string> = {
  newest: "created_at DESC",
  oldest: "created_at",
  severity: "severity IS NULL, severity, created_at DESC",
  updated: "updated_at DESC",
};

export async function listIncidents(
  db: D1Database,
  userId: string,
  { workspaceId, q, severity, status, sort, page, pageSize }: IncidentQuery,
): Promise<Page<Incident>> {
  await requireWorkspace(db, userId, workspaceId);
  const where = `WHERE workspace_id = ?1
    AND (?2 = '[]' OR severity IN (SELECT value FROM json_each(?2)))
    AND (?3 = '[]' OR status IN (SELECT value FROM json_each(?3)))
    AND NOT EXISTS (SELECT 1 FROM json_each(?4) AS word WHERE instr(
      lower('inc-' || number || ' ' || title || ' ' || description || ' ' || affected_services || ' ' || COALESCE(category, '')),
      word.value) = 0)`;
  const filter = [
    workspaceId,
    JSON.stringify(severity),
    JSON.stringify(status),
    JSON.stringify(searchWords(q)),
  ];
  const [rows, count] = await db.batch([
    db
      .prepare(`SELECT * FROM incidents ${where} ORDER BY ${orders[sort]}, id LIMIT ?5 OFFSET ?6`)
      .bind(...filter, pageSize, (page - 1) * pageSize),
    db.prepare(`SELECT count(*) AS total FROM incidents ${where}`).bind(...filter),
  ]);
  return {
    items: (rows!.results as IncidentRow[]).map(toListedIncident),
    total: (count!.results as { total: number }[])[0]!.total,
  };
}

const findIncident = (db: D1Database, userId: string, id: string) =>
  db
    .prepare(`SELECT * FROM incidents WHERE ${IN_OWN_WORKSPACE} AND id = ?2`)
    .bind(userId, id)
    .first<IncidentRow>();

export async function getIncident(
  db: D1Database,
  userId: string,
  id: string,
): Promise<IncidentDetail> {
  const row = await findIncident(db, userId, id);
  if (!row) throw missing();
  const [evidence, investigations, related] = await Promise.all([
    db
      .prepare(
        "SELECT label, source, source_ref, content FROM evidence_items WHERE incident_id = ? ORDER BY created_at, length(label), label",
      )
      .bind(id)
      .all<{
        label: string;
        source: EvidenceItem["source"];
        source_ref: string | null;
        content: string;
      }>(),
    listRunsOfIncident(db, id),
    findRelated(db, row),
  ]);
  return {
    ...toIncident(row),
    evidence: evidence.results.map(({ label, source, source_ref, content }) => ({
      label,
      source,
      sourceIncidentId: source === "past_incident" ? source_ref : null,
      content,
      removed: content === "",
    })),
    investigations,
    related,
  };
}

/** Incidents in the same workspace that share words with this one, best match first. */
async function findRelated(db: D1Database, row: IncidentRow): Promise<Incident[]> {
  const words = searchWords(`${row.title} ${row.affected_services}`, /[\p{L}\p{N}]{4,}/gu);
  if (!words.length) return [];
  const { results } = await db
    .prepare(
      `SELECT incidents.* FROM incident_search JOIN incidents ON incidents.id = incident_id
      WHERE incident_search MATCH ?1 AND incidents.workspace_id = ?2 AND incidents.id <> ?3
      ORDER BY bm25(incident_search) LIMIT ?4`,
    )
    // Quoted, so that no word can be read as a search operator.
    .bind(words.map((word) => `"${word}"`).join(" OR "), row.workspace_id, row.id, RELATED)
    .all<IncidentRow>();
  return results.map(toListedIncident);
}

/**
 * Rebuilds an incident's search entry from its current data. Run it in the same batch as any change
 * to the incident's text.
 */
export const reindexIncident = (db: D1Database, userId: string, id: string) => [
  db
    .prepare("DELETE FROM incident_search WHERE user_id = ?1 AND incident_id = ?2")
    .bind(userId, id),
  db
    .prepare(
      `INSERT INTO incident_search (incident_id, user_id, title, description, root_cause, resolution)
      SELECT id, user_id, title, description,
        COALESCE((SELECT summary FROM investigation_steps AS step JOIN investigations AS run ON run.id = investigation_id
          WHERE run.incident_id = incidents.id AND step_key = 'root_cause' AND step.status = 'completed'
          ORDER BY run_number DESC LIMIT 1), ''),
        COALESCE(resolution_note, '')
      FROM incidents WHERE user_id = ?1 AND id = ?2`,
    )
    .bind(userId, id),
];

/** Changes only the fields that were sent. A resolution exists only while the incident is resolved. */
export async function updateIncident(
  db: D1Database,
  userId: string,
  id: string,
  { status, severity, resolutionNote }: UpdateIncident,
): Promise<Incident> {
  const note =
    resolutionNote === undefined ? null : redactSecrets(resolutionNote).slice(0, MAX_NOTE);
  const results = await db.batch([
    db
      .prepare(
        `UPDATE incidents SET
          status = COALESCE(?3, status),
          severity = COALESCE(?4, severity),
          resolution_note = CASE WHEN COALESCE(?3, status) = 'resolved'
            THEN NULLIF(COALESCE(?5, resolution_note), '') END,
          resolved_at = CASE WHEN COALESCE(?3, status) = 'resolved' THEN COALESCE(resolved_at, ?6) END,
          updated_at = ?6
        WHERE ${IN_OWN_WORKSPACE} AND id = ?2
          AND (?5 IS NULL OR COALESCE(?3, status) = 'resolved')
        RETURNING *`,
      )
      .bind(userId, id, status ?? null, severity ?? null, note, Date.now()),
    ...reindexIncident(db, userId, id),
  ]);
  const row = (results[0]!.results as IncidentRow[])[0];
  if (row) return toIncident(row);
  if (!(await findIncident(db, userId, id))) throw missing();
  throw new ApiError("validation_failed", "Some of the values sent are not valid.", {
    resolutionNote: "Only a resolved incident can have a resolution note",
  });
}
