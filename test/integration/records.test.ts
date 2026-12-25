import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, inject, it } from "vitest";
import type { IncidentQuery } from "../../src/client/api/types.ts";
import { queryIncidents } from "../../src/client/lib/analytics.ts";
import {
  conversationPageSchema,
  conversationSchema,
  conversationSummarySchema,
  incidentDetailSchema,
  incidentPageSchema,
  incidentSchema,
  messagePageSchema,
  runPageSchema,
  runSchema,
  sentMessageSchema,
} from "../../src/shared/records.ts";
import { allRoutes, ana, ben, call, expectError, read, seed, signUp, sql } from "./helpers.ts";

const now = Date.now();
let user: { userId: string; workspaceId: string };

beforeAll(() => applyD1Migrations(env.DB, inject("migrations")));
beforeEach(async () => {
  await env.DB.exec("DELETE FROM users");
  await env.DB.exec("DELETE FROM incident_search");
  user = await signUp(ana);
});

const start = (title = "Checkout", verify = ana, workspaceId = user.workspaceId) =>
  read(verify, conversationSummarySchema, "/conversations", "POST", { workspaceId, title });
const say = (id: string, content: string, clientMessageId: string = crypto.randomUUID()) =>
  read(ana, sentMessageSchema, `/conversations/${id}/messages`, "POST", {
    clientMessageId,
    content,
  });
const query = (values: Record<string, unknown>) =>
  new URLSearchParams(
    Object.entries(values).flatMap(([key, value]) =>
      (Array.isArray(value) ? value : [value]).map((v) => [key, String(v)]),
    ),
  ).toString();

describe("conversations", () => {
  it("saves messages in order and pages back through them", async () => {
    const { id } = await start();
    for (let i = 1; i <= 5; i++) await say(id, i < 5 ? `message ${i}` : "m");
    // The assistant answers each one, because none describes an incident.
    const page = (search: string) =>
      read(ana, messagePageSchema, `/conversations/${id}/messages?${search}`);
    const latest = await page("limit=2");
    expect(latest.items.map((m) => m.seq)).toEqual([9, 10]);
    expect(latest.hasMore).toBe(true);
    const first = await page("limit=3&before=4");
    expect(first.items.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(first.items[2]!.content).toBe("message 2");
    expect(first.hasMore).toBe(false);
    expect((await read(ana, conversationSchema, `/conversations/${id}`)).messages).toHaveLength(10);
  });

  it("numbers simultaneous messages without a gap or a duplicate", async () => {
    const { id } = await start();
    await Promise.all(Array.from({ length: 4 }, () => say(id, "m")));
    const { messages } = await read(ana, conversationSchema, `/conversations/${id}`);
    expect(messages.map((m) => m.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("stores a resent message once, and returns the first result", async () => {
    const { id } = await start();
    const key = crypto.randomUUID();
    const first = await say(id, "original", key);
    const again = await say(id, "changed", key);
    expect(again).toEqual(first);
    expect(first.result).toBe("details_needed");
    const { messages, updatedAt } = await read(ana, conversationSchema, `/conversations/${id}`);
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(messages[0]!.content).toBe("original");
    expect(updatedAt).toBe(first.message.createdAt);
  });

  it("hides secrets in titles and messages", async () => {
    const { id, title } = await start("password=hunter2 fails");
    expect(title).toBe("password=[redacted] fails");
    expect((await say(id, "DB_PASSWORD=hunter2")).message.content).not.toContain("hunter2");
    const stored = env.DB.prepare("SELECT title || content AS t FROM messages, conversations");
    expect(await stored.first("t")).not.toContain("hunter2");
  });

  it("lists the most recently used first, by workspace", async () => {
    const a = await start("A");
    await start("B");
    // Times have millisecond precision, and these requests can share one.
    await sql("UPDATE conversations SET updated_at = 1");
    await say(a.id, "hello");
    const all = await read(ana, conversationPageSchema, "/conversations");
    expect(all.items.map((c) => c.title)).toEqual(["A", "B"]);
    const other = await call(ana, "POST", "/workspaces", { name: "Other" });
    const { id } = await other.json<{ id: string }>();
    const empty = await read(ana, conversationPageSchema, `/conversations?workspaceId=${id}`);
    expect(empty).toEqual({ items: [], total: 0 });
  });

  it("rejects an empty message and a made-up message ID", async () => {
    const { id } = await start();
    const path = `/conversations/${id}/messages`;
    const send = (body: unknown) => call(ana, "POST", path, body);
    const clientMessageId = crypto.randomUUID();
    await expectError(await send({ clientMessageId, content: " " }), 400, "validation_failed");
    await expectError(await send({ clientMessageId: "1", content: "x" }), 400, "validation_failed");
  });
});

describe("deleting a conversation", () => {
  it("keeps the incident, erases the copied text, and keeps the labels", async () => {
    await seed(user, now);
    const { id } = await start();
    const other = await start("Other");
    const { message } = await say(id, "Checkout");
    const { message: kept } = await say(other.id, "Something else");
    const incident = "INC-1048";
    await sql("UPDATE incidents SET conversation_id = ? WHERE id = ?", id, incident);
    const evidence = "UPDATE evidence_items SET source_ref = ? WHERE incident_id = ? AND label = ?";
    await sql(evidence, message.id, incident, "E1");
    await sql(evidence, kept.id, incident, "E2");
    const detail = () => read(ana, incidentDetailSchema, `/incidents/${incident}`);
    const before = await detail();
    await sql(
      "UPDATE investigations SET status = 'running', current_step = 'report', finished_at = NULL WHERE incident_id = ?",
      incident,
    );
    const run = before.investigations[0]!.id;
    await sql(
      "DELETE FROM investigation_steps WHERE step_key = 'report' AND investigation_id = ?",
      run,
    );
    await sql(
      "INSERT INTO investigation_steps (investigation_id, step_key, status, started_at) VALUES (?, 'report', 'running', 1)",
      run,
    );

    expect((await call(ana, "DELETE", `/conversations/${id}`)).status).toBe(204);

    const after = await detail();
    expect(after).toMatchObject({ title: before.title, conversationId: null });
    expect(after.investigations).toHaveLength(before.investigations.length);
    expect(after.investigations[0]).toMatchObject({ status: "cancelled", currentStep: null });
    expect(after.investigations[0]!.steps.map((s) => s.status)).not.toContain("running");
    expect(after.evidence.map((e) => e.label)).toEqual(before.evidence.map((e) => e.label));
    expect(after.evidence[0]).toMatchObject({ content: "", removed: true });
    expect(after.evidence[1]).toEqual(before.evidence[1]);
    await expectError(await call(ana, "GET", `/conversations/${id}`), 404, "not_found");
    const left = env.DB.prepare("SELECT count(*) AS n FROM messages WHERE conversation_id = ?");
    expect(await left.bind(id).first("n")).toBe(0);
    expect((await read(ana, conversationPageSchema, "/conversations")).total).toBe(1);
  });

  it("is refused from another site", async () => {
    const { id } = await start();
    const headers = { Origin: "https://attacker.example" };
    const response = await call(ana, "DELETE", `/conversations/${id}`, undefined, headers);
    await expectError(response, 403, "origin_not_allowed");
  });
});

describe("incidents", () => {
  const list = (values: Record<string, unknown>) =>
    read(
      ana,
      incidentPageSchema,
      `/incidents?${query({ workspaceId: user.workspaceId, ...values })}`,
    );
  const change = (id: string, body: unknown) =>
    read(ana, incidentSchema, `/incidents/${id}`, "PATCH", body);

  it.each<Omit<IncidentQuery, "workspaceId">>([
    {},
    { sort: "oldest", pageSize: 3, page: 2 },
    { sort: "severity" },
    { sort: "updated" },
    { severity: ["sev1"] },
    { severity: ["sev1", "sev2"], status: ["resolved"] },
    { q: "Checkout" },
    { q: "INC-1048" },
    { q: "payment fail" },
    { q: "no-such-word" },
    { q: "100%_" },
  ])("gives the same list as the demo for %j", async (filter) => {
    const records = await seed(user, now);
    const expected = queryIncidents(
      records.map((r) => r.incident),
      { workspaceId: "platform", ...filter },
    );
    const actual = await list(filter);
    expect(actual.items.map((i) => i.id)).toEqual(expected.items.map((i) => i.id));
    expect(actual.total).toBe(expected.total);
  });

  it("lists incidents that are not classified yet, after the others", async () => {
    await seed(user, now);
    await sql("UPDATE incidents SET severity = NULL, category = NULL WHERE id = 'INC-1048'");
    const { items } = await list({ sort: "severity", pageSize: 100 });
    expect(items.at(-1)).toMatchObject({ id: "INC-1048", severity: null, category: null });
  });

  it("resolves with a note, reopens without it, and keeps the search entry current", async () => {
    await seed(user, now);
    const note = () =>
      env.DB.prepare("SELECT group_concat(resolution, '|') AS r FROM incident_search").first("r");
    const resolved = await change("INC-1048", {
      status: "resolved",
      resolutionNote: "Rolled back. password=hunter2",
    });
    expect(resolved.resolutionNote).toBe("Rolled back. password=[redacted]");
    expect(resolved.resolvedAt).toBe(resolved.updatedAt);
    expect(await note()).toBe("Rolled back. password=[redacted]");

    const edited = await change("INC-1048", { resolutionNote: "Rolled back" });
    expect(edited).toMatchObject({ status: "resolved", resolvedAt: resolved.resolvedAt });
    const reopened = await change("INC-1048", { status: "open" });
    expect(reopened).toMatchObject({ resolutionNote: null, resolvedAt: null });
    expect(await note()).toBe("");
    expect((await change("INC-1048", { severity: "sev4" })).status).toBe("open");
  });

  it("refuses a note on an open incident, and an empty change", async () => {
    await seed(user, now);
    const send = (body: unknown) => call(ana, "PATCH", "/incidents/INC-1048", body);
    const error = await expectError(
      await send({ severity: "sev4", resolutionNote: "Fixed" }),
      400,
      "validation_failed",
    );
    expect(Object.keys(error.fields ?? {})).toEqual(["resolutionNote"]);
    await expectError(await send({}), 400, "validation_failed");
    expect((await change("INC-1048", { status: "open" })).severity).toBe("sev1");
  });

  it("finds related incidents in the same workspace only", async () => {
    await seed(user, now);
    const others = await signUp(ben);
    await seed(others, now, "ben-");
    for (const row of (await env.DB.prepare("SELECT id, user_id FROM incidents").all()).results) {
      await sql(
        "INSERT INTO incident_search SELECT id, user_id, title, description, '', '' FROM incidents WHERE id = ?",
        row.id,
      );
    }
    await sql("UPDATE incidents SET title = 'Checkout AND (\"NOT' WHERE id = 'INC-1048'");
    const { related } = await read(ana, incidentDetailSchema, "/incidents/INC-1048");
    expect(related.length).toBeGreaterThan(0);
    expect(related.every((i) => i.workspaceId === user.workspaceId && i.id !== "INC-1048")).toBe(
      true,
    );
  });
});

describe("investigations", () => {
  const list = (values: Record<string, unknown> = {}) =>
    read(
      ana,
      runPageSchema,
      `/investigations?${query({ workspaceId: user.workspaceId, ...values })}`,
    );

  it("lists runs newest first, with five stages and no outputs", async () => {
    const records = await seed(user, now);
    const runs = records.flatMap((r) => r.investigations);
    const { items, total } = await list({ pageSize: 100 });
    expect(total).toBe(runs.length);
    expect(items.map((r) => r.createdAt)).toEqual(
      runs.map((r) => r.createdAt).sort((a, b) => b - a),
    );
    const [item] = (await list({ status: "failed", pageSize: 1 })).items;
    expect(item!.error?.message).toBeTruthy();
    expect(JSON.stringify(items)).not.toContain('"output"');
  });

  it("filters by status, severity, time, and words in stage summaries", async () => {
    const records = await seed(user, now);
    const runs = records.flatMap((r) =>
      r.investigations.map((run) => ({ run, incident: r.incident })),
    );
    const since = now - 7 * 86_400_000;
    const expected = runs.filter(
      ({ run, incident }) =>
        run.status === "completed" && incident.severity === "sev2" && run.createdAt >= since,
    );
    const filtered = await list({ status: "completed", severity: "sev2", since, pageSize: 100 });
    expect(filtered.items.map((r) => r.id).sort()).toEqual(
      expected.map(({ run }) => run.id).sort(),
    );
    expect((await list({ q: "pieces evidence reviewed" })).total).toBeGreaterThan(0);
    expect((await list({ q: "no-such-word" })).total).toBe(0);
  });

  it("returns every output of one run", async () => {
    const records = await seed(user, now);
    const expected = records
      .flatMap((r) => r.investigations)
      .find((r) => r.status === "completed")!;
    const run = await read(ana, runSchema, `/investigations/${expected.id}`);
    expect(run.steps.map(({ output }) => output)).toEqual(expected.steps.map((s) => s.output));
    expect(run.summary).toMatch(/^Report of/);
    expect(run.incident.id).toBe(expected.incidentId);
  });
});

describe("access to another user's records", () => {
  const message = { clientMessageId: crypto.randomUUID(), content: "x" };
  // The body each route needs to get past validation.
  const cases: Record<string, unknown> = {
    "GET /conversations/:id": undefined,
    "DELETE /conversations/:id": undefined,
    "GET /conversations/:id/messages": undefined,
    "POST /conversations/:id/messages": message,
    "GET /incidents/:id": undefined,
    "PATCH /incidents/:id": { status: "resolved", resolutionNote: "x" },
    "GET /investigations/:id": undefined,
    "POST /incidents/:id/investigations": {},
    "POST /investigations/:id/cancel": {},
    "POST /investigations/:id/clarification": { answer: "x" },
    "PATCH /workspaces/:id": { name: "Taken" },
  };
  const lists = ["/overview", "/incidents", "/investigations", "/conversations"];

  const snapshot = async () => {
    const names = ["workspaces", "conversations", "messages", "incidents", "evidence_items"];
    const rows = [...names, "investigations", "incident_search"].map((name) =>
      env.DB.prepare(`SELECT * FROM ${name}`),
    );
    return (await env.DB.batch(rows)).map(({ results }) => results);
  };

  it("is tested for every route with an ID", () => {
    const withId = allRoutes.filter((route) => route.includes(":id"));
    expect(withId.sort()).toEqual(Object.keys(cases).sort());
  });

  it("looks the same as a record that does not exist, and changes nothing", async () => {
    await seed(user, now);
    const conversation = await start();
    await say(conversation.id, "private");
    await read(ana, incidentSchema, "/incidents/INC-1048", "PATCH", { status: "mitigated" });
    await signUp(ben);
    const ids: Record<string, string> = {
      conversations: conversation.id,
      incidents: "INC-1048",
      investigations: "run-1048-1",
      workspaces: user.workspaceId,
    };
    const before = await snapshot();
    for (const [route, body] of Object.entries(cases)) {
      const [method, path] = route.split(" ") as [string, string];
      const id = ids[path.split("/")[1]!]!;
      const foreign = await call(ben, method, path.replace(":id", id), body);
      const missing = await call(ben, method, path.replace(":id", "none"), body);
      const a = await expectError(foreign, 404, "not_found");
      const b = await expectError(missing, 404, "not_found");
      expect(a.message, route).toBe(b.message);
    }
    expect(await snapshot()).toEqual(before);
    // Proves that the IDs above are real.
    expect((await call(ana, "GET", "/investigations/run-1048-1")).status).toBe(200);
  });

  it.each(lists)("GET %s refuses another user's workspace", async (path) => {
    await signUp(ben);
    const response = await call(ben, "GET", `${path}?workspaceId=${user.workspaceId}`);
    await expectError(response, 404, "not_found");
  });

  it("cannot put a conversation in another user's workspace", async () => {
    await signUp(ben);
    const body = { workspaceId: user.workspaceId, title: "x" };
    await expectError(await call(ben, "POST", "/conversations", body), 404, "not_found");
    expect((await read(ben, conversationPageSchema, "/conversations")).total).toBe(0);
  });
});

describe("query strings", () => {
  it.each(["pageSize=101", "page=0", "status=broken", "sort=random", "extra=1", "q=a&q=b"])(
    "rejects %s",
    async (bad) => {
      const path = `/incidents?workspaceId=${user.workspaceId}&${bad}`;
      await expectError(await call(ana, "GET", path), 400, "validation_failed");
    },
  );
});
