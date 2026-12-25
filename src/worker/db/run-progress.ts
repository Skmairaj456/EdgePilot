import type { StepOutputs } from "../../shared/records.ts";
import type { AiCall } from "../ai/run-task.ts";
import type { Evidence } from "../ai/tasks.ts";
import type { StepKey } from "../../shared/stages.ts";
import { reindexIncident } from "./incidents.ts";

// Everything the Workflow writes. Each write applies only while the run is active, so a result that
// arrives after the user cancelled changes nothing. Each can also be repeated safely.

const ACTIVE = "status IN ('queued','running','waiting_for_input')";
const IF_ACTIVE = `EXISTS (SELECT 1 FROM investigations WHERE id = ?1 AND ${ACTIVE})`;

/** Returns false if the run is no longer active. */
export async function beginStage(db: D1Database, runId: string, key: StepKey): Promise<boolean> {
  const now = Date.now();
  const [run] = await db.batch([
    db
      .prepare(
        `UPDATE investigations SET status = 'running', current_step = ?2, started_at = COALESCE(started_at, ?3)
        WHERE id = ?1 AND ${ACTIVE}`,
      )
      .bind(runId, key, now),
    db
      .prepare(
        `INSERT INTO investigation_steps (investigation_id, step_key, status, started_at)
        SELECT ?1, ?2, 'running', ?3 WHERE ${IF_ACTIVE}
        ON CONFLICT (investigation_id, step_key) DO UPDATE SET attempt = attempt + 1, status = 'running'`,
      )
      .bind(runId, key, now),
  ]);
  return run!.meta.changes > 0;
}

export async function recordAiCall(
  db: D1Database,
  userId: string,
  runId: string,
  call: AiCall,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO ai_calls (id, user_id, investigation_id, task, model, prompt_version, outcome,
        error_code, prompt_tokens, completion_tokens, latency_ms, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      crypto.randomUUID(),
      userId,
      runId,
      call.task,
      call.model,
      call.promptVersion,
      call.outcome,
      call.errorCode,
      call.promptTokens,
      call.completionTokens,
      call.latencyMs,
      Date.now(),
    )
    .run();
}

const summaries: { [K in StepKey]: (output: StepOutputs[K]) => string } = {
  classification: (output) => output.rationale,
  context: (output) => output.summary,
  root_cause: (output) => output.summary,
  resolution: (output) => output.summary,
  report: (output) => output.executiveSummary,
};

export async function saveStage<K extends StepKey>(
  db: D1Database,
  ids: { runId: string; incidentId: string; userId: string },
  key: K,
  output: StepOutputs[K],
): Promise<void> {
  const { runId, incidentId, userId } = ids;
  const statements = [
    db
      .prepare(
        `UPDATE investigation_steps SET status = 'completed', summary = ?3, output = ?4, finished_at = ?5
        WHERE investigation_id = ?1 AND step_key = ?2 AND ${IF_ACTIVE}`,
      )
      .bind(runId, key, summaries[key](output), JSON.stringify(output), Date.now()),
  ];
  if (key === "classification") {
    const { title, severity, category, affectedServices } = output as StepOutputs["classification"];
    statements.push(
      // Only the first classification fills these in. Later runs must not undo a person's changes.
      db
        .prepare(
          `UPDATE incidents SET title = ?3, category = ?4, affected_services = ?5,
            severity = COALESCE(severity, ?6), updated_at = ?7
          WHERE id = ?2 AND category IS NULL AND ${IF_ACTIVE}`,
        )
        .bind(
          runId,
          incidentId,
          title.slice(0, 200),
          category,
          JSON.stringify(affectedServices),
          severity,
          Date.now(),
        ),
    );
  }
  if (key === "classification" || key === "root_cause") {
    statements.push(...reindexIncident(db, userId, incidentId));
  }
  await db.batch(statements);
}

/** Pauses the run and puts the question in the conversation. Repeating it asks only once. */
export async function askQuestion(db: D1Database, runId: string, question: string): Promise<void> {
  await db.batch([
    db
      .prepare(
        `INSERT INTO messages (id, conversation_id, seq, role, kind, content, incident_id, payload, created_at)
        SELECT ?2, conversation_id,
          (SELECT COALESCE(MAX(seq), 0) + 1 FROM messages WHERE conversation_id = incidents.conversation_id),
          'assistant', 'clarification', ?3, incidents.id, json_object('investigationId', ?1), ?4
        FROM incidents JOIN investigations AS run ON run.incident_id = incidents.id
        WHERE run.id = ?1 AND run.status = 'running' AND conversation_id IS NOT NULL`,
      )
      .bind(runId, crypto.randomUUID(), question, Date.now()),
    db
      .prepare(
        "UPDATE investigations SET status = 'waiting_for_input', pending_question = ?2 WHERE id = ?1 AND status = 'running'",
      )
      .bind(runId, question),
  ]);
}

/** After an answer or the timeout. Returns the answers given during this run. */
export async function resumeRun(
  db: D1Database,
  runId: string,
  incidentId: string,
  known: readonly string[],
): Promise<Evidence[]> {
  const [, answers] = await db.batch([
    db
      .prepare(
        "UPDATE investigations SET status = 'running', pending_question = NULL WHERE id = ? AND status = 'waiting_for_input'",
      )
      .bind(runId),
    db
      .prepare(
        "SELECT label, content FROM evidence_items WHERE incident_id = ? AND source = 'clarification' AND content <> ''",
      )
      .bind(incidentId),
  ]);
  return (answers!.results as Evidence[]).filter((item) => !known.includes(item.label));
}

export async function finishRun(
  db: D1Database,
  { runId, incidentId }: { runId: string; incidentId: string },
  report: StepOutputs["report"],
): Promise<void> {
  const now = Date.now();
  await db.batch([
    db
      .prepare(
        `INSERT INTO reports (id, investigation_id, incident_id, summary, body, created_at)
        SELECT ?2, ?1, ?3, ?4, ?5, ?6 WHERE ${IF_ACTIVE}
        ON CONFLICT (investigation_id) DO NOTHING`,
      )
      .bind(
        runId,
        crypto.randomUUID(),
        incidentId,
        report.executiveSummary,
        JSON.stringify(report),
        now,
      ),
    db
      .prepare(
        `UPDATE investigations SET status = 'completed', current_step = NULL, finished_at = ?2
        WHERE id = ?1 AND ${ACTIVE}`,
      )
      .bind(runId, now),
  ]);
}

const failures = {
  ai_limit_reached:
    "The daily Workers AI allocation is used up. It resets at midnight UTC. Investigate again after that.",
  ai_invalid_output: "The model gave an unusable reply twice. Investigate again.",
  ai_unavailable: "The model did not respond after several attempts. Try again later.",
  execution_stopped: "The workflow stopped before it finished. Investigate again.",
  internal_error: "Something went wrong while investigating. Investigate again.",
};
export type FailureCode = keyof typeof failures;

/** Completed stages keep their results. */
export async function failRun(db: D1Database, runId: string, code: FailureCode): Promise<void> {
  const now = Date.now();
  await db.batch([
    db
      .prepare(
        `UPDATE investigation_steps SET status = 'failed', error_code = ?2, finished_at = ?3
        WHERE investigation_id = ?1 AND status = 'running' AND ${IF_ACTIVE}`,
      )
      .bind(runId, code, now),
    db
      .prepare(
        `UPDATE investigations SET status = 'failed', pending_question = NULL, error_code = ?2, error_message = ?3, finished_at = ?4
        WHERE id = ?1 AND ${ACTIVE}`,
      )
      .bind(runId, code, failures[code], now),
  ]);
}
