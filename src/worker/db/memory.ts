import type { Evidence } from "../ai/tasks.ts";
import { searchWords } from "./incident-rows.ts";

// Past incidents and preferences, added to a run as labelled evidence. The model must cite them like
// everything else, and the user can see exactly what it was given.

const MAX_PAST = 3;
const MIN_SHARED_WORDS = 3;
// Common words that would make unrelated incidents look alike.
const COMMON = new Set(
  "about after again also because been before being cannot could does down error errors every fail failed failing from have incident into issue just like more only over problem production service since some started still than that their them then there these they this users were what when where which while will with would your".split(
    " ",
  ),
);
const wordsOf = (text: string) =>
  new Set((text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter((w) => !COMMON.has(w)));

type RunInput = {
  incident_id: string;
  user_id: string;
  workspace_id: string;
  title: string;
  description: string;
  ask_clarifications: number;
  use_past_incidents: number;
  tech_stack: string;
  custom_context: string;
};
type EvidenceRow = { label: string; source: string; source_ref: string | null; content: string };

/**
 * Only resolved incidents with a resolution that a person wrote. An unconfirmed conclusion must not
 * become evidence for the next one, or a wrong answer would reinforce itself.
 */
async function findPastIncidents(db: D1Database, run: RunInput) {
  const report = wordsOf(`${run.title} ${run.description}`);
  const words = searchWords([...report].join(" "));
  if (words.length < MIN_SHARED_WORDS) return [];
  const { results } = await db
    .prepare(
      `SELECT incidents.id, number, incidents.title, incidents.description, root_cause, resolution_note
      FROM incident_search JOIN incidents ON incidents.id = incident_id
      WHERE incident_search MATCH ?1 AND incidents.workspace_id = ?2 AND incidents.id <> ?3
        AND status = 'resolved' AND resolution_note <> ''
      ORDER BY bm25(incident_search) LIMIT 10`,
    )
    .bind(words.map((word) => `"${word}"`).join(" OR "), run.workspace_id, run.incident_id)
    .all<{
      id: string;
      number: number;
      title: string;
      description: string;
      root_cause: string;
      resolution_note: string;
    }>();
  return results
    .filter((past) => {
      const theirs = wordsOf(`${past.title} ${past.description} ${past.root_cause}`);
      return [...report].filter((word) => theirs.has(word)).length >= MIN_SHARED_WORDS;
    })
    .slice(0, MAX_PAST)
    .map((past) => ({
      source: "past_incident",
      source_ref: past.id,
      content: [
        `Past incident INC-${past.number}, already resolved: ${past.title}`,
        past.root_cause && `Suspected cause then: ${past.root_cause}`,
        `Confirmed resolution then: ${past.resolution_note}`,
      ]
        .filter(Boolean)
        .join("\n"),
    }));
}

function preferenceOf({ tech_stack, custom_context }: RunInput) {
  const stack = JSON.parse(tech_stack) as string[];
  const lines = [
    stack.length && `Technology the team uses: ${stack.join(", ")}`,
    custom_context && `Notes from the team: ${custom_context}`,
  ].filter(Boolean);
  return lines.length
    ? [{ source: "preference", source_ref: null, content: lines.join("\n") }]
    : [];
}

/** Adds one piece of evidence under the next free label. */
export const addEvidence = (
  db: D1Database,
  incidentId: string,
  item: { source: string; source_ref: string | null; content: string },
) =>
  db
    .prepare(
      `INSERT INTO evidence_items (id, incident_id, label, source, source_ref, content, created_at)
      SELECT ?1, ?2, 'E' || (COALESCE(MAX(CAST(substr(label, 2) AS INTEGER)), 0) + 1), ?3, ?4, ?5, ?6
      FROM evidence_items WHERE incident_id = ?2`,
    )
    .bind(crypto.randomUUID(), incidentId, item.source, item.source_ref, item.content, Date.now());

export type Prepared = { userId: string; incidentId: string; ask: boolean; evidence: Evidence[] };

/**
 * Collects the evidence for a run, or returns null if the run is no longer active. Safe to repeat:
 * remembered items that the incident already has are not added again.
 */
export async function prepareRun(db: D1Database, runId: string): Promise<Prepared | null> {
  const run = await db
    .prepare(
      `SELECT incidents.id AS incident_id, incidents.user_id, workspace_id, title, description,
        ask_clarifications, use_past_incidents, tech_stack, custom_context
      FROM investigations AS run JOIN incidents ON incidents.id = run.incident_id
        JOIN user_preferences ON user_preferences.user_id = incidents.user_id
      WHERE run.id = ? AND run.status IN ('queued','running','waiting_for_input')`,
    )
    .bind(runId)
    .first<RunInput>();
  if (!run) return null;
  const remembered = [
    ...(run.use_past_incidents ? await findPastIncidents(db, run) : []),
    ...preferenceOf(run),
  ];
  const isSame = (a: Omit<EvidenceRow, "label">, b: Omit<EvidenceRow, "label">) =>
    a.source === b.source && a.source_ref === b.source_ref && a.content === b.content;

  const existing = await readEvidence(db, run.incident_id);
  const added = remembered.filter((item) => !existing.some((row) => isSame(row, item)));
  if (added.length) await db.batch(added.map((item) => addEvidence(db, run.incident_id, item)));
  const all = added.length ? await readEvidence(db, run.incident_id) : existing;
  return {
    userId: run.user_id,
    incidentId: run.incident_id,
    ask: run.ask_clarifications === 1,
    evidence: all
      .filter((row) =>
        row.source === "past_incident" || row.source === "preference"
          ? remembered.some((item) => isSame(row, item))
          : true,
      )
      .map(({ label, content }) => ({ label, content })),
  };
}

/** Everything whose text still exists, in label order. */
async function readEvidence(db: D1Database, incidentId: string): Promise<EvidenceRow[]> {
  const { results } = await db
    .prepare(
      `SELECT label, source, source_ref, content FROM evidence_items
      WHERE incident_id = ? AND content <> '' ORDER BY CAST(substr(label, 2) AS INTEGER)`,
    )
    .bind(incidentId)
    .all<EvidenceRow>();
  return results;
}
