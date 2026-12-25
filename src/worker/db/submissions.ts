import type { SendResult, SentMessage } from "../../shared/records.ts";
import { type EvidencePart, splitMessage } from "../ai/evidence.ts";
import { ApiError } from "../http/errors.ts";
import { decide, replies } from "../rules.ts";
import { redactSecrets } from "../security/redact.ts";
import { MESSAGE, requireConversation } from "./conversations.ts";
import { addEvidence } from "./memory.ts";
import { IN_OWN_WORKSPACE } from "./workspaces.ts";

const DAY = 86_400_000;
const MAX_TITLE = 80;

// The free allocation is 10,000 neurons a day for the whole account, and a run uses about 300.
// These stop new runs early enough for running ones to finish.
const DAILY_NEURONS = 9_000;
const DAILY_RUNS_PER_USER = 15;
// Neurons per token of the model in src/worker/ai/tasks.ts. They match the usage that the live model
// reported in test/fixtures/workers-ai.
const NEURONS = "COALESCE(prompt_tokens, 0) * 0.026668 + COALESCE(completion_tokens, 0) * 0.204805";

export async function requireBudget(db: D1Database, userId: string, now = Date.now()) {
  // The allocation resets at midnight UTC.
  const today = now - (now % DAY);
  const used = (await db
    .prepare(
      `SELECT (SELECT COALESCE(sum(${NEURONS}), 0) FROM ai_calls WHERE created_at >= ?1) AS neurons,
        (SELECT count(*) FROM investigations AS run JOIN incidents ON incidents.id = incident_id
          WHERE run.created_at >= ?1 AND user_id = ?2) AS runs`,
    )
    .bind(today, userId)
    .first<{ neurons: number; runs: number }>())!;
  if (used.neurons >= DAILY_NEURONS || used.runs >= DAILY_RUNS_PER_USER) {
    throw new ApiError(
      "daily_limit_reached",
      "The daily limit for investigations is reached. It resets at midnight UTC.",
    );
  }
}

type State = { incidentId: string | null; runId: string | null; runStatus: string | null };
const ACTIVE = "status IN ('queued','running','waiting_for_input')";

type NewMessage = {
  id: string;
  role: "user" | "assistant";
  kind?: "text" | "investigation";
  content: string;
  clientId?: string | null;
  incidentId?: string | null;
  payload?: Record<string, unknown>;
};
/** The database picks the position, so two messages at the same time cannot share one. */
const addMessage = (db: D1Database, conversationId: string, message: NewMessage, now: number) =>
  db
    .prepare(
      `INSERT INTO messages (id, conversation_id, seq, client_message_id, role, kind, content, incident_id, payload, created_at)
      SELECT ?1, ?2, COALESCE(MAX(seq), 0) + 1, ?3, ?4, ?5, ?6, ?7, ?8, ?9 FROM messages WHERE conversation_id = ?2`,
    )
    .bind(
      message.id,
      conversationId,
      message.clientId ?? null,
      message.role,
      message.kind ?? "text",
      message.content,
      message.incidentId ?? null,
      JSON.stringify(message.payload ?? {}),
      now,
    );

const addRun = (db: D1Database, runId: string, incidentId: string, now: number) => [
  db
    .prepare(
      `INSERT INTO investigations (id, incident_id, run_number, created_at)
      SELECT ?1, ?2, COALESCE(MAX(run_number), 0) + 1, ?3 FROM investigations WHERE incident_id = ?2`,
    )
    .bind(runId, incidentId, now),
  db
    .prepare(
      "UPDATE incidents SET status = 'investigating', updated_at = ?2 WHERE id = ?1 AND status = 'open'",
    )
    .bind(incidentId, now),
];

const isConflict = (error: unknown) =>
  error instanceof Error && /constraint failed/i.test(error.message);

/**
 * Saves a message and does what the rules in ../rules.ts say, in one transaction. The same
 * `clientMessageId` always gives the first result. The caller starts or wakes the Workflow.
 */
export async function submitMessage(
  db: D1Database,
  userId: string,
  conversationId: string,
  input: { clientMessageId: string; content: string },
): Promise<SentMessage> {
  const content = redactSecrets(input.content);
  // A constraint fails when another request changed the conversation at the same moment. Nothing was
  // saved then, so reading the new state and deciding again is safe.
  for (let attempt = 1; ; attempt++) {
    try {
      const sent = await trySubmit(db, userId, conversationId, input.clientMessageId, content);
      if (sent) return sent;
    } catch (error) {
      if (!isConflict(error)) throw error;
    }
    if (attempt === 3)
      throw new ApiError("internal_error", "Could not save that. Please try again.");
  }
}

async function trySubmit(
  db: D1Database,
  userId: string,
  conversationId: string,
  clientId: string,
  content: string,
): Promise<SentMessage | null> {
  const conversation = await requireConversation(db, userId, conversationId);
  const saved = await readSent(db, conversationId, clientId);
  if (saved) return saved;

  const [states, earlier] = await db.batch([
    db
      .prepare(
        `SELECT incidents.id AS incidentId, run.id AS runId, run.status AS runStatus
        FROM incidents LEFT JOIN investigations AS run ON run.incident_id = incidents.id AND run.${ACTIVE}
        WHERE conversation_id = ?`,
      )
      .bind(conversationId),
    db
      .prepare(
        "SELECT id, content FROM messages WHERE conversation_id = ? AND role = 'user' ORDER BY seq",
      )
      .bind(conversationId),
  ]);
  const state = (states!.results as State[])[0] ?? {
    incidentId: null,
    runId: null,
    runStatus: null,
  };
  const now = Date.now();
  const id = crypto.randomUUID();
  // A first message that was too short still belongs to the report.
  const reports = [...(earlier!.results as { id: string; content: string }[]), { id, content }];
  const report = reports.map((message) => message.content).join("\n\n");
  const run = !state.runId
    ? "none"
    : state.runStatus === "waiting_for_input"
      ? "waiting"
      : "active";
  const result = decide({ hasIncident: state.incidentId !== null, run }, report);

  let incidentId = state.incidentId;
  let runId = state.runId;
  const before: D1PreparedStatement[] = [];
  const after: D1PreparedStatement[] = [];
  const evidence = (messageId: string, parts: EvidencePart[]) =>
    parts.map((part) => addEvidence(db, incidentId!, { ...part, source_ref: messageId }));

  if (result === "investigation_started") {
    await requireBudget(db, userId, now);
    incidentId = crypto.randomUUID();
    runId = crypto.randomUUID();
    before.push(
      db
        .prepare("UPDATE users SET last_incident_number = last_incident_number + 1 WHERE id = ?1")
        .bind(userId),
      // Does nothing if another request has just created one. The evidence then has no incident to
      // belong to, which fails the whole batch.
      db
        .prepare(
          `INSERT INTO incidents (id, user_id, workspace_id, conversation_id, number, title, description, created_at, updated_at)
          SELECT ?1, id, ?3, ?4, last_incident_number, ?5, ?6, ?7, ?7 FROM users
          WHERE id = ?2 AND NOT EXISTS (SELECT 1 FROM incidents WHERE conversation_id = ?4)`,
        )
        .bind(
          incidentId,
          userId,
          conversation.workspaceId,
          conversationId,
          titleOf(report),
          report,
          now,
        ),
    );
    after.push(
      ...reports.flatMap((message) => evidence(message.id, splitMessage(message.content))),
      ...addRun(db, runId, incidentId, now),
    );
  } else if (result === "answer_accepted") {
    // Fails the batch if the question has just timed out, so the message is then judged again.
    before.push(acceptAnswer(db, runId!));
    after.push(addEvidence(db, incidentId!, { source: "clarification", source_ref: id, content }));
  } else if (result === "evidence_added") {
    after.push(...evidence(id, splitMessage(content)));
  }

  const reply: Pick<NewMessage, "kind" | "content" | "payload"> =
    result === "investigation_started" || result === "answer_accepted"
      ? { kind: "investigation", content: replies[result], payload: { investigationId: runId } }
      : result === "evidence_added" && run === "active"
        ? { content: replies.evidence_during_run }
        : { content: replies[result] };
  after.push(
    addMessage(
      db,
      conversationId,
      { ...reply, id: crypto.randomUUID(), role: "assistant", incidentId },
      now,
    ),
  );
  const user = addMessage(
    db,
    conversationId,
    { id, role: "user", content, clientId, incidentId, payload: { result, runId } },
    now,
  );
  const touch = db
    .prepare("UPDATE conversations SET updated_at = ?2 WHERE id = ?1")
    .bind(conversationId, now);
  await db.batch([...before, user, ...after, touch]);
  return (await readSent(db, conversationId, clientId))!;
}

/**
 * Only one answer, or the timeout, can win. If the run no longer waits, the status becomes NULL,
 * which the column does not allow, and the whole batch is undone.
 */
const acceptAnswer = (db: D1Database, runId: string) =>
  db
    .prepare(
      "UPDATE investigations SET status = CASE status WHEN 'waiting_for_input' THEN 'running' END, pending_question = NULL WHERE id = ?",
    )
    .bind(runId);

async function readSent(
  db: D1Database,
  conversationId: string,
  clientId: string,
): Promise<SentMessage | null> {
  const row = await db
    .prepare(
      `SELECT ${MESSAGE}, json_extract(payload, '$.result') AS result, json_extract(payload, '$.runId') AS runId
      FROM messages WHERE conversation_id = ? AND client_message_id = ?`,
    )
    .bind(conversationId, clientId)
    .first<SentMessage["message"] & { result: SendResult; runId: string | null }>();
  if (!row) return null;
  const { result, runId, ...message } = row;
  return { message, result, investigationId: runId };
}

/** The first line that says something, without log formatting. */
function titleOf(report: string): string {
  const parts = splitMessage(report);
  const text = (parts.find((part) => part.source === "user_report") ?? parts[0])?.content ?? report;
  const line = text.split("\n")[0]!.trim();
  return line.length > MAX_TITLE ? `${line.slice(0, MAX_TITLE - 1).trimEnd()}…` : line;
}

/** "Investigate again": a new run with everything known so far. Returns its ID. */
export async function startAnotherRun(
  db: D1Database,
  userId: string,
  incidentId: string,
): Promise<string> {
  const incident = await db
    .prepare(`SELECT id, conversation_id FROM incidents WHERE ${IN_OWN_WORKSPACE} AND id = ?2`)
    .bind(userId, incidentId)
    .first<{ id: string; conversation_id: string | null }>();
  if (!incident) throw new ApiError("not_found", "That incident does not exist.");
  const text = await db
    .prepare("SELECT 1 FROM evidence_items WHERE incident_id = ? AND content <> '' LIMIT 1")
    .bind(incidentId)
    .first();
  if (!text) {
    throw new ApiError("validation_failed", "The evidence was deleted with the conversation.");
  }
  await requireBudget(db, userId);
  const runId = crypto.randomUUID();
  const now = Date.now();
  try {
    await db.batch([
      ...addRun(db, runId, incidentId, now),
      ...(incident.conversation_id
        ? [
            addMessage(
              db,
              incident.conversation_id,
              {
                id: crypto.randomUUID(),
                role: "assistant",
                kind: "investigation",
                content: replies.investigation_again,
                incidentId,
                payload: { investigationId: runId },
              },
              now,
            ),
          ]
        : []),
    ]);
  } catch (error) {
    if (!isConflict(error)) throw error;
    throw new ApiError("investigation_active", "An investigation is already running.");
  }
  return runId;
}

type OwnRun = { id: string; status: string; conversation_id: string | null; checked_from: number };

/** `checked_from` is when the run last changed. */
export async function findOwnRun(db: D1Database, userId: string, runId: string): Promise<OwnRun> {
  const run = await db
    .prepare(
      `SELECT run.id, run.status, conversation_id, MAX(run.created_at, COALESCE(
        (SELECT MAX(MAX(started_at, COALESCE(finished_at, 0))) FROM investigation_steps WHERE investigation_id = run.id), 0)) AS checked_from
      FROM investigations AS run JOIN incidents ON incidents.id = incident_id
      WHERE ${IN_OWN_WORKSPACE} AND run.id = ?2`,
    )
    .bind(userId, runId)
    .first<OwnRun>();
  if (!run) throw new ApiError("not_found", "That workflow run does not exist.");
  return run;
}

/** Later saves check the status, so a result that is still on its way changes nothing. */
export async function cancelRun(db: D1Database, userId: string, runId: string): Promise<void> {
  await findOwnRun(db, userId, runId);
  const [, update] = await db.batch([
    db
      .prepare(
        `DELETE FROM investigation_steps WHERE investigation_id = ?1 AND status = 'running'
          AND EXISTS (SELECT 1 FROM investigations WHERE id = ?1 AND ${ACTIVE})`,
      )
      .bind(runId),
    db
      .prepare(
        `UPDATE investigations SET status = 'cancelled', current_step = NULL, pending_question = NULL, finished_at = ?2 WHERE id = ?1 AND ${ACTIVE}`,
      )
      .bind(runId, Date.now()),
  ]);
  if (!update!.meta.changes) {
    throw new ApiError("investigation_finished", "That investigation has already finished.");
  }
}
