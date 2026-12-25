import type {
  Page,
  Run,
  RunQuery,
  RunSummary,
  RunWithIncident,
  Step,
  StepSummary,
} from "../../shared/records.ts";
import { type StepKey, stepKeys } from "../../shared/stages.ts";
import { ApiError } from "../http/errors.ts";
import { type IncidentRow, searchWords, toIncident, toListedIncident } from "./incident-rows.ts";
import { IN_OWN_WORKSPACE, requireWorkspace } from "./workspaces.ts";

type RunRow = {
  id: string;
  incident_id: string;
  run_number: number;
  status: RunSummary["status"];
  current_step: StepKey | null;
  pending_question: string | null;
  error_code: string | null;
  error_message: string | null;
  created_at: number;
  finished_at: number | null;
  report_summary: string | null;
};
type StepRow = {
  investigation_id: string;
  step_key: StepKey;
  status: "running" | "completed" | "failed";
  attempt: number;
  summary: string | null;
  started_at: number;
  finished_at: number | null;
  output?: string | null;
};

const RUN =
  "SELECT investigations.*, (SELECT summary FROM reports WHERE investigation_id = investigations.id) AS report_summary";
// Outputs can be large, so lists leave them out.
const STEP = "investigation_id, step_key, status, attempt, summary, started_at, finished_at";

function toStep(key: StepKey, row: StepRow | undefined): StepSummary {
  return {
    key,
    status: row?.status ?? "pending",
    attempt: row?.attempt ?? 0,
    summary: row?.summary ?? null,
    startedAt: row?.started_at ?? null,
    finishedAt: row?.finished_at ?? null,
  };
}

function toRun(row: RunRow, allSteps: StepRow[]): RunSummary {
  const steps = new Map(
    allSteps.filter((s) => s.investigation_id === row.id).map((s) => [s.step_key, s]),
  );
  return {
    id: row.id,
    incidentId: row.incident_id,
    runNumber: row.run_number,
    status: row.status,
    currentStep: row.current_step,
    steps: stepKeys.map((key) => toStep(key, steps.get(key))),
    pendingQuestion: row.pending_question,
    error: row.error_code
      ? { code: row.error_code, message: row.error_message ?? "The investigation failed." }
      : null,
    summary: row.report_summary,
    createdAt: row.created_at,
    finishedAt: row.finished_at,
  };
}

async function readSteps(db: D1Database, runs: RunRow[]): Promise<StepRow[]> {
  const { results } = await db
    .prepare(
      `SELECT ${STEP} FROM investigation_steps WHERE investigation_id IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify(runs.map((run) => run.id)))
    .all<StepRow>();
  return results;
}

/** Newest first. The caller has already checked access to the incident. */
export async function listRunsOfIncident(
  db: D1Database,
  incidentId: string,
): Promise<RunSummary[]> {
  const { results } = await db
    .prepare(`${RUN} FROM investigations WHERE incident_id = ? ORDER BY run_number DESC`)
    .bind(incidentId)
    .all<RunRow>();
  const steps = await readSteps(db, results);
  return results.map((row) => toRun(row, steps));
}

export async function listRuns(
  db: D1Database,
  userId: string,
  { workspaceId, q, status, severity, since, page, pageSize }: RunQuery,
): Promise<Page<RunWithIncident>> {
  await requireWorkspace(db, userId, workspaceId);
  const from = `FROM investigations JOIN incidents ON incidents.id = incident_id
    WHERE workspace_id = ?1
    AND (?2 = '[]' OR investigations.status IN (SELECT value FROM json_each(?2)))
    AND (?3 = '[]' OR severity IN (SELECT value FROM json_each(?3)))
    AND investigations.created_at >= ?4
    AND NOT EXISTS (SELECT 1 FROM json_each(?5) AS word WHERE instr(
      lower('inc-' || number || ' ' || title || ' ' || affected_services || ' ' || COALESCE(
        (SELECT group_concat(summary, ' ') FROM investigation_steps WHERE investigation_id = investigations.id), '')),
      word.value) = 0)`;
  const filter = [
    workspaceId,
    JSON.stringify(status),
    JSON.stringify(severity),
    since,
    JSON.stringify(searchWords(q)),
  ];
  const [rows, count] = await db.batch([
    db
      .prepare(
        `${RUN} ${from} ORDER BY investigations.created_at DESC, investigations.id LIMIT ?6 OFFSET ?7`,
      )
      .bind(...filter, pageSize, (page - 1) * pageSize),
    db.prepare(`SELECT count(*) AS total ${from}`).bind(...filter),
  ]);
  const runs = rows!.results as RunRow[];
  const [steps, incidents] = await Promise.all([
    readSteps(db, runs),
    db
      .prepare("SELECT * FROM incidents WHERE id IN (SELECT value FROM json_each(?))")
      .bind(JSON.stringify(runs.map((run) => run.incident_id)))
      .all<IncidentRow>(),
  ]);
  const byId = new Map(incidents.results.map((row) => [row.id, toListedIncident(row)]));
  return {
    // Skips a run whose incident was deleted between the two reads.
    items: runs.flatMap((run) => {
      const incident = byId.get(run.incident_id);
      return incident ? [{ ...toRun(run, steps), incident }] : [];
    }),
    total: (count!.results as { total: number }[])[0]!.total,
  };
}

/** One run with the output of every stage. */
export async function getRun(db: D1Database, userId: string, id: string): Promise<Run> {
  // One batch reads one state, so a run never appears finished without its last stage.
  const [incidents, runs, steps] = await db.batch([
    db
      .prepare(
        `SELECT * FROM incidents WHERE ${IN_OWN_WORKSPACE} AND id = (SELECT incident_id FROM investigations WHERE id = ?2)`,
      )
      .bind(userId, id),
    db.prepare(`${RUN} FROM investigations WHERE id = ?`).bind(id),
    db
      .prepare(`SELECT ${STEP}, output FROM investigation_steps WHERE investigation_id = ?`)
      .bind(id),
  ]);
  // Only the incident is limited to its owner, so nothing is returned without it.
  const incident = (incidents!.results as IncidentRow[])[0];
  if (!incident) throw new ApiError("not_found", "That workflow run does not exist.");
  const stepRows = steps!.results as StepRow[];
  const outputs = new Map(stepRows.map((row) => [row.step_key, row.output]));
  const run = toRun((runs!.results as RunRow[])[0]!, stepRows);
  return {
    ...run,
    // Each output is validated against its stage's schema before it is stored.
    steps: run.steps.map(
      (step) =>
        ({ ...step, output: JSON.parse(outputs.get(step.key) ?? "null") as unknown }) as Step,
    ),
    incident: toIncident(incident),
    execution: null,
  };
}
