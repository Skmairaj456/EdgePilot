import type { Preferences, UpdatePreferences, UpdateUser } from "../../shared/api.ts";
import { redactSecrets } from "../security/redact.ts";

/** The signed-in user. `id` comes only from a verified identity, never from a request. */
export type Account = {
  id: string;
  email: string;
  displayName: string;
  jobTitle: string;
  preferences: Preferences;
};

type Row = {
  id: string;
  email: string;
  display_name: string | null;
  job_title: string | null;
  last_seen_at: number;
  response_detail: Preferences["responseDetail"];
  timezone: string;
  tech_stack: string;
  custom_context: string;
  ask_clarifications: number;
  use_past_incidents: number;
};

const HOUR = 3_600_000;
// Redaction can make text longer, so stored values are cut to the limits in the shared schema.
const MAX_CONTEXT = 2_000;
const MAX_TECHNOLOGY = 40;

const toAccount = (row: Row): Account => ({
  id: row.id,
  email: row.email,
  displayName: row.display_name ?? row.email.split("@")[0]!,
  jobTitle: row.job_title ?? "",
  preferences: {
    responseDetail: row.response_detail,
    timezone: row.timezone,
    techStack: JSON.parse(row.tech_stack) as string[],
    customContext: row.custom_context,
    askClarifications: row.ask_clarifications === 1,
    usePastIncidents: row.use_past_incidents === 1,
  },
});

const findByEmail = (db: D1Database, email: string) =>
  db
    .prepare("SELECT * FROM users JOIN user_preferences ON user_id = id WHERE email = ?")
    .bind(email);

/**
 * Finds the user, or creates one with default preferences and a first workspace. The statements
 * skip what exists, so several first requests at the same time still create one user.
 */
export async function signIn(db: D1Database, verifiedEmail: string): Promise<Account> {
  const email = verifiedEmail.trim().toLowerCase();
  const now = Date.now();
  const existing = await findByEmail(db, email).first<Row>();
  if (existing) {
    if (existing.last_seen_at < now - HOUR) {
      await db
        .prepare("UPDATE users SET last_seen_at = ? WHERE id = ?")
        .bind(now, existing.id)
        .run();
    }
    return toAccount(existing);
  }
  const results = await db.batch<Row>([
    db
      .prepare(
        "INSERT INTO users (id, email, created_at, last_seen_at) VALUES (?, ?, ?, ?) ON CONFLICT (email) DO NOTHING",
      )
      .bind(crypto.randomUUID(), email, now, now),
    db
      .prepare(
        "INSERT INTO user_preferences (user_id, updated_at) SELECT id, ? FROM users WHERE email = ? ON CONFLICT (user_id) DO NOTHING",
      )
      .bind(now, email),
    db
      .prepare(
        "INSERT INTO workspaces (id, owner_id, name, created_at) SELECT ?, id, 'My workspace', ? FROM users WHERE email = ? AND NOT EXISTS (SELECT 1 FROM workspaces WHERE owner_id = users.id)",
      )
      .bind(crypto.randomUUID(), now, email),
    findByEmail(db, email),
  ]);
  return toAccount(results[3]!.results[0]!);
}

// A field that was not sent is bound as NULL, and COALESCE then keeps the stored value.

export async function updateProfile(
  db: D1Database,
  { id, email }: Account,
  changes: UpdateUser,
): Promise<Account> {
  const results = await db.batch<Row>([
    db
      .prepare(
        "UPDATE users SET display_name = COALESCE(?, display_name), job_title = COALESCE(?, job_title) WHERE id = ?",
      )
      .bind(changes.displayName ?? null, changes.jobTitle ?? null, id),
    findByEmail(db, email),
  ]);
  return toAccount(results[1]!.results[0]!);
}

export async function updatePreferences(
  db: D1Database,
  { id, email }: Account,
  changes: UpdatePreferences,
): Promise<Account> {
  const flag = (value: boolean | undefined) => (value === undefined ? null : Number(value));
  const { techStack, customContext } = changes;
  const results = await db.batch<Row>([
    db
      .prepare(
        `UPDATE user_preferences SET
          response_detail = COALESCE(?, response_detail),
          timezone = COALESCE(?, timezone),
          tech_stack = COALESCE(?, tech_stack),
          custom_context = COALESCE(?, custom_context),
          ask_clarifications = COALESCE(?, ask_clarifications),
          use_past_incidents = COALESCE(?, use_past_incidents),
          updated_at = ?
        WHERE user_id = ?`,
      )
      .bind(
        changes.responseDetail ?? null,
        changes.timezone ?? null,
        techStack
          ? JSON.stringify(techStack.map((item) => redactSecrets(item).slice(0, MAX_TECHNOLOGY)))
          : null,
        customContext === undefined ? null : redactSecrets(customContext).slice(0, MAX_CONTEXT),
        flag(changes.askClarifications),
        flag(changes.usePastIncidents),
        Date.now(),
        id,
      ),
    findByEmail(db, email),
  ]);
  return toAccount(results[1]!.results[0]!);
}
