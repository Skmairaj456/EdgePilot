import type { Workspace } from "../../shared/api.ts";
import { ApiError } from "../http/errors.ts";

const MAX_WORKSPACES = 20;

// Who may use a workspace is decided by these two lines and nowhere else. Sharing would change them.
const OWNED = "workspaces.owner_id = ?";
/** Limits incidents or conversations to the user's workspaces. The user must be parameter 1. */
export const IN_OWN_WORKSPACE =
  "workspace_id IN (SELECT workspaces.id FROM workspaces WHERE workspaces.owner_id = ?1)";

const select = (filter = "") => `
  SELECT workspaces.id, workspaces.name, count(incidents.id) AS incidents,
    count(CASE WHEN incidents.status <> 'resolved' THEN 1 END) AS active
  FROM workspaces LEFT JOIN incidents ON incidents.workspace_id = workspaces.id
  WHERE ${OWNED} ${filter}
  GROUP BY workspaces.id ORDER BY workspaces.created_at, workspaces.id`;

const missing = () => new ApiError("not_found", "That workspace does not exist.");
const nameTaken = (error: unknown) =>
  error instanceof Error && error.message.includes("UNIQUE constraint failed: workspaces.owner_id")
    ? new ApiError("name_taken", "You already have a workspace with that name.")
    : error;

export async function listWorkspaces(db: D1Database, userId: string): Promise<Workspace[]> {
  return (await db.prepare(select()).bind(userId).all<Workspace>()).results;
}

/** Throws the same error whether the workspace is missing or belongs to someone else. */
export async function getWorkspace(db: D1Database, userId: string, id: string): Promise<Workspace> {
  const workspace = await db
    .prepare(select("AND workspaces.id = ?"))
    .bind(userId, id)
    .first<Workspace>();
  if (!workspace) throw missing();
  return workspace;
}

/** Call this before reading everything in a workspace. */
export async function requireWorkspace(db: D1Database, userId: string, id: string): Promise<void> {
  const found = await db
    .prepare(`SELECT 1 FROM workspaces WHERE ${OWNED} AND id = ?`)
    .bind(userId, id)
    .first();
  if (!found) throw missing();
}

export async function createWorkspace(
  db: D1Database,
  userId: string,
  name: string,
): Promise<Workspace> {
  const id = crypto.randomUUID();
  const { meta } = await db
    .prepare(
      "INSERT INTO workspaces (id, owner_id, name, created_at) SELECT ?, ?, ?, ? WHERE (SELECT count(*) FROM workspaces WHERE owner_id = ?) < ?",
    )
    .bind(id, userId, name, Date.now(), userId, MAX_WORKSPACES)
    .run()
    .catch((error: unknown) => {
      throw nameTaken(error);
    });
  if (!meta.changes) {
    throw new ApiError("workspace_limit_reached", `The limit is ${MAX_WORKSPACES} workspaces.`);
  }
  return { id, name, incidents: 0, active: 0 };
}

export async function renameWorkspace(
  db: D1Database,
  userId: string,
  id: string,
  name: string,
): Promise<Workspace> {
  await db
    .prepare(`UPDATE workspaces SET name = ? WHERE id = ? AND ${OWNED}`)
    .bind(name, id, userId)
    .run()
    .catch((error: unknown) => {
      throw nameTaken(error);
    });
  return getWorkspace(db, userId, id);
}
