import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, inject, it } from "vitest";

const run = (sql: string, ...values: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...values)
    .run();

beforeAll(async () => {
  await applyD1Migrations(env.DB, inject("migrations"));
  await run(
    "INSERT INTO users (id, email, display_name, created_at, last_seen_at) VALUES ('u1', 'engineer@example.com', NULL, 1, 1)",
  );
  await run(
    "INSERT INTO conversations (id, user_id, title, created_at, updated_at) VALUES ('c1', 'u1', 'Checkout', 1, 1)",
  );
  await run(
    "INSERT INTO incidents (id, user_id, conversation_id, title, description, created_at, updated_at) VALUES ('i1', 'u1', 'c1', 't', 'd', 1, 1)",
  );
});

const addInvestigation = (id: string, runNumber: number) =>
  run(
    "INSERT INTO investigations (id, incident_id, run_number, created_at) VALUES (?, 'i1', ?, 1)",
    id,
    runNumber,
  );
const addMessage = (id: string, seq: number, clientId: string | null) =>
  run(
    "INSERT INTO messages (id, conversation_id, seq, client_message_id, role, content, created_at) VALUES (?, 'c1', ?, ?, 'user', 'x', 1)",
    id,
    seq,
    clientId,
  );

describe("database schema", () => {
  it("allows one active investigation per incident", async () => {
    await addInvestigation("v1", 1);
    await expect(addInvestigation("v2", 2)).rejects.toThrow(/UNIQUE/);
    await run("UPDATE investigations SET status = 'failed' WHERE id = 'v1'");
    await addInvestigation("v2", 2);
  });

  it("stores a resent message once", async () => {
    await addMessage("m1", 1, null);
    await addMessage("m2", 2, null);
    await addMessage("m3", 3, "client-1");
    await expect(addMessage("m4", 4, "client-1")).rejects.toThrow(/UNIQUE/);
  });

  it("rejects values outside the allowed set", async () => {
    await expect(run("UPDATE incidents SET severity = 'sev9'")).rejects.toThrow(/CHECK/);
    await expect(run("UPDATE incidents SET affected_services = '{'")).rejects.toThrow(/CHECK/);
  });

  it("ranks similar incidents with full-text search", async () => {
    await run("INSERT INTO incident_search VALUES ('i1', 'u1', 'latency', 'redis pool', 'x', 'y')");
    const match = env.DB.prepare(
      "SELECT incident_id FROM incident_search WHERE incident_search MATCH ? AND user_id = 'u1' ORDER BY bm25(incident_search)",
    ).bind('"redis" OR "kafka"');
    expect(await match.first("incident_id")).toBe("i1");
  });

  const count = () =>
    env.DB.prepare(
      "SELECT (SELECT count(*) FROM incidents) AS incidents, (SELECT count(*) FROM investigations) AS runs, (SELECT count(*) FROM messages) AS messages, (SELECT conversation_id FROM incidents) AS link",
    ).first();

  it("keeps the incident and its runs when the conversation is deleted", async () => {
    await run("DELETE FROM conversations WHERE id = 'c1'");
    expect(await count()).toEqual({ incidents: 1, runs: 2, messages: 0, link: null });
  });

  it("deletes everything that belongs to a user", async () => {
    await run("DELETE FROM users WHERE id = 'u1'");
    expect(await count()).toEqual({ incidents: 0, runs: 0, messages: 0, link: null });
  });
});
