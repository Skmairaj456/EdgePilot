import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, inject, it } from "vitest";

const tables = [
  "users",
  "user_preferences",
  "conversations",
  "incidents",
  "evidence_items",
  "investigations",
  "investigation_steps",
  "reports",
  "messages",
  "ai_calls",
];
const counts = async () => {
  const sql = tables.map((name) => `(SELECT count(*) FROM ${name}) AS ${name}`).join(", ");
  return env.DB.prepare(`SELECT ${sql}`).first();
};
const one = Object.fromEntries(tables.map((name) => [name, 1]));

it("upgrades a database that already holds data, without losing a row", async () => {
  const migrations = inject("migrations");
  await applyD1Migrations(env.DB, migrations.slice(0, 1));
  await env.DB.batch(
    [
      "INSERT INTO users VALUES ('u', 'a@example.com', NULL, 1, 1)",
      "INSERT INTO user_preferences (user_id, updated_at) VALUES ('u', 1)",
      "INSERT INTO conversations VALUES ('c', 'u', 't', 1, 1)",
      "INSERT INTO incidents (id, user_id, conversation_id, title, description, created_at, updated_at) VALUES ('i', 'u', 'c', 't', 'd', 1, 1)",
      "INSERT INTO evidence_items VALUES ('e', 'i', 'E1', 'user_report', 'm', 'x', 1)",
      "INSERT INTO investigations (id, incident_id, run_number, created_at) VALUES ('v', 'i', 1, 1)",
      "INSERT INTO investigation_steps (investigation_id, step_key, status, started_at) VALUES ('v', 'context', 'running', 1)",
      "INSERT INTO reports (id, investigation_id, incident_id, summary, body, created_at) VALUES ('r', 'v', 'i', 's', '{}', 1)",
      "INSERT INTO messages (id, conversation_id, incident_id, seq, role, content, created_at) VALUES ('m', 'c', 'i', 1, 'user', 'x', 1)",
      "INSERT INTO ai_calls (id, user_id, investigation_id, task, model, prompt_version, outcome, latency_ms, created_at) VALUES ('a', 'u', 'v', 't', 'm', '1', 'ok', 1, 1)",
    ].map((sql) => env.DB.prepare(sql)),
  );
  expect(await counts()).toEqual(one);

  await applyD1Migrations(env.DB, migrations);
  expect(await counts()).toEqual(one);
  expect(
    await env.DB.prepare("SELECT conversation_id, workspace_id, number FROM incidents").first(),
  ).toEqual({ conversation_id: "c", workspace_id: null, number: null });
  expect(
    await env.DB.prepare(
      "SELECT last_incident_number, notifications_read_at, use_past_incidents FROM users JOIN user_preferences ON user_id = id",
    ).first(),
  ).toEqual({ last_incident_number: 1000, notifications_read_at: 0, use_past_incidents: 1 });
  expect((await env.DB.prepare("PRAGMA foreign_key_check").all()).results).toEqual([]);
});
