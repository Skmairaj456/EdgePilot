import type {
  Conversation,
  ConversationSummary,
  Message,
  MessagePage,
  Page,
} from "../../shared/records.ts";
import { ApiError } from "../http/errors.ts";
import { redactSecrets } from "../security/redact.ts";
import { IN_OWN_WORKSPACE, requireWorkspace } from "./workspaces.ts";

const SUMMARY = "id, workspace_id AS workspaceId, title, updated_at AS updatedAt";
export const MESSAGE =
  "id, seq, role, kind, content, incident_id AS incidentId, json_extract(payload, '$.investigationId') AS investigationId, created_at AS createdAt";
const OWN_CONVERSATION = `SELECT id FROM conversations WHERE ${IN_OWN_WORKSPACE} AND id = ?2`;
const FIRST_PAGE = 50;
const MAX_TITLE = 80;
const missing = () => new ApiError("not_found", "That conversation does not exist.");

export async function listConversations(
  db: D1Database,
  userId: string,
  { workspaceId, page, pageSize }: { workspaceId?: string; page: number; pageSize: number },
): Promise<Page<ConversationSummary>> {
  if (workspaceId) await requireWorkspace(db, userId, workspaceId);
  const where = `WHERE ${IN_OWN_WORKSPACE} AND (?2 IS NULL OR workspace_id = ?2)`;
  const filter = [userId, workspaceId ?? null];
  const [rows, count] = await db.batch([
    db
      .prepare(
        `SELECT ${SUMMARY} FROM conversations ${where} ORDER BY updated_at DESC, id LIMIT ?3 OFFSET ?4`,
      )
      .bind(...filter, pageSize, (page - 1) * pageSize),
    db.prepare(`SELECT count(*) AS total FROM conversations ${where}`).bind(...filter),
  ]);
  return {
    items: rows!.results as ConversationSummary[],
    total: (count!.results as { total: number }[])[0]!.total,
  };
}

export async function requireConversation(
  db: D1Database,
  userId: string,
  id: string,
): Promise<ConversationSummary> {
  const row = await db
    .prepare(`SELECT ${SUMMARY} FROM conversations WHERE ${IN_OWN_WORKSPACE} AND id = ?2`)
    .bind(userId, id)
    .first<ConversationSummary>();
  if (!row) throw missing();
  return row;
}

export async function createConversation(
  db: D1Database,
  userId: string,
  { workspaceId, title }: { workspaceId: string; title: string },
): Promise<ConversationSummary> {
  await requireWorkspace(db, userId, workspaceId);
  const now = Date.now();
  // Titles come from the first message, so they can contain a secret too.
  const created = {
    id: crypto.randomUUID(),
    workspaceId,
    title: redactSecrets(title).slice(0, MAX_TITLE),
  };
  await db
    .prepare(
      "INSERT INTO conversations (id, user_id, workspace_id, title, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
    )
    .bind(created.id, userId, workspaceId, created.title, now)
    .run();
  return { ...created, updatedAt: now };
}

/** The messages before a position, oldest first. One extra row shows whether there are more. */
async function readMessages(
  db: D1Database,
  conversationId: string,
  limit: number,
  before = Number.MAX_SAFE_INTEGER,
): Promise<MessagePage> {
  const { results } = await db
    .prepare(
      `SELECT ${MESSAGE} FROM messages WHERE conversation_id = ? AND seq < ? AND role <> 'system' ORDER BY seq DESC LIMIT ?`,
    )
    .bind(conversationId, before, limit + 1)
    .all<Message>();
  return { items: results.slice(0, limit).reverse(), hasMore: results.length > limit };
}

export async function getConversation(
  db: D1Database,
  userId: string,
  id: string,
): Promise<Conversation> {
  const conversation = await requireConversation(db, userId, id);
  const { items, hasMore } = await readMessages(db, id, FIRST_PAGE);
  return { ...conversation, messages: items, hasMore };
}

export async function listMessages(
  db: D1Database,
  userId: string,
  id: string,
  { before, limit }: { before?: number; limit: number },
): Promise<MessagePage> {
  await requireConversation(db, userId, id);
  return readMessages(db, id, limit, before);
}

/**
 * Deletes a conversation and its messages. Its incident stays, with its runs and reports.
 * Returns the runs that were cancelled.
 *
 * Evidence copied from the messages loses its text but keeps its label. Reports cite labels such as
 * E1, so a label that became free again could later point at different evidence.
 */
export async function deleteConversation(
  db: D1Database,
  userId: string,
  id: string,
): Promise<string[]> {
  const active = `status IN ('queued','running','waiting_for_input')
    AND incident_id IN (SELECT id FROM incidents WHERE conversation_id IN (${OWN_CONVERSATION}))`;
  const results = await db.batch([
    // A run in progress would continue without its evidence, so it is cancelled. Its unfinished
    // stage has no result, and would otherwise look as if it were still running.
    db
      .prepare(
        `DELETE FROM investigation_steps WHERE status = 'running'
          AND investigation_id IN (SELECT id FROM investigations WHERE ${active})`,
      )
      .bind(userId, id),
    db
      .prepare(
        `UPDATE investigations SET status = 'cancelled', current_step = NULL, pending_question = NULL, finished_at = ?3
        WHERE ${active} RETURNING id`,
      )
      .bind(userId, id, Date.now()),
    db
      .prepare(
        `UPDATE evidence_items SET content = ''
        WHERE source IN ('user_report','log_excerpt','clarification')
          AND source_ref IN (SELECT id FROM messages WHERE conversation_id IN (${OWN_CONVERSATION}))`,
      )
      .bind(userId, id),
    db
      .prepare(`DELETE FROM conversations WHERE id IN (${OWN_CONVERSATION}) RETURNING id`)
      .bind(userId, id),
  ]);
  if (!results.at(-1)!.results.length) throw missing();
  return (results[1]!.results as { id: string }[]).map((run) => run.id);
}
