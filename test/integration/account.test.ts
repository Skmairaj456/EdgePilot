import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, inject, it } from "vitest";
import { userSchema, workspaceSchema } from "../../src/shared/api.ts";
import { createApp } from "../../src/worker/http/app.ts";
import {
  allRoutes,
  fakePlatform,
  ana,
  as,
  base,
  ben,
  call,
  expectError,
  json,
  me,
  signedOut,
  unlimited,
  workspaces,
} from "./helpers.ts";

beforeAll(() => applyD1Migrations(env.DB, inject("migrations")));
beforeEach(() => env.DB.exec("DELETE FROM users"));

describe("authentication", () => {
  const routes = allRoutes
    .filter((route) => route !== "GET /health")
    .map((route) => route.split(" ") as [string, string]);

  it("covers the routes it should", () => {
    expect(routes.length).toBeGreaterThan(20);
  });

  it.each(routes)("%s %s is refused when signed out", async (method, path) => {
    const body = method === "GET" ? undefined : {};
    expect((await call(signedOut, method, path, body)).status).toBe(401);
  });

  it("creates nothing for a refused request", async () => {
    await call(signedOut, "GET", "/me");
    expect(await env.DB.prepare("SELECT count(*) AS n FROM users").first("n")).toBe(0);
  });

  it("creates one user and one workspace from simultaneous first requests", async () => {
    await Promise.all(Array.from({ length: 5 }, () => me(ana)));
    expect(await env.DB.prepare("SELECT count(*) AS n FROM users").first("n")).toBe(1);
    expect(await workspaces(ana)).toMatchObject([{ name: "My workspace", incidents: 0 }]);
  });

  it("treats differently written forms of one email as the same user", async () => {
    await call(ana, "PATCH", "/me", { jobTitle: "SRE" });
    expect((await me(as("Ana@Example.com"))).jobTitle).toBe("SRE");
  });
});

describe("requests that change data", () => {
  it("refuses other sites, missing origins, and other content types", async () => {
    const send = (headers: Record<string, string>) =>
      call(ana, "PATCH", "/me", { jobTitle: "x" }, headers);
    const type = { "Content-Type": "application/json" };
    await expectError(await send(type), 403, "origin_not_allowed");
    await expectError(
      await send({ ...type, Origin: "https://attacker.example" }),
      403,
      "origin_not_allowed",
    );
    await expectError(
      await send({ Origin: base, "Content-Type": "text/plain" }),
      415,
      "unsupported_media_type",
    );
    expect((await me(ana)).jobTitle).toBe("");
  });

  it("refuses large, malformed, and unknown input without repeating it", async () => {
    await expectError(
      await call(ana, "PATCH", "/me", { jobTitle: "x".repeat(70_000) }),
      413,
      "payload_too_large",
    );
    const malformed = await createApp(ana, fakePlatform).request(
      `${base}/api/v1/me`,
      { method: "PATCH", headers: json, body: "{" },
      unlimited,
    );
    await expectError(malformed, 400, "validation_failed");
    const error = await expectError(
      await call(ana, "PATCH", "/me", { displayName: " ", "someone-else": 1 }),
      400,
      "validation_failed",
    );
    expect(Object.keys(error.fields ?? {})).toContain("displayName");
    expect(JSON.stringify(error)).not.toContain("someone-else");
  });

  it("limits how often one user can change data", async () => {
    const real = { ...env } as typeof env;
    const statuses = [];
    for (let i = 0; i < 61; i++) {
      statuses.push((await call(ana, "PATCH", "/me", {}, json, real)).status);
    }
    expect(statuses.filter((status) => status === 429).length).toBeGreaterThan(0);
    expect((await call(ana, "GET", "/me", undefined, json, real)).status).toBe(200);
    expect((await call(ben, "PATCH", "/me", {}, json, real)).status).toBe(200);
  });
});

describe("profile and preferences", () => {
  it("starts with defaults and keeps fields that were not sent", async () => {
    expect(await me(ana)).toEqual({
      email: "ana@example.com",
      displayName: "ana",
      jobTitle: "",
      preferences: {
        responseDetail: "standard",
        timezone: "UTC",
        techStack: [],
        customContext: "",
        askClarifications: true,
        usePastIncidents: true,
      },
    });
    await call(ana, "PATCH", "/me", { displayName: "Ana" });
    await call(ana, "PATCH", "/me", { jobTitle: "SRE" });
    await call(ana, "PATCH", "/me/preferences", { timezone: "Asia/Kolkata", techStack: ["D1"] });
    await call(ana, "PATCH", "/me/preferences", { usePastIncidents: false });
    expect(await me(ana)).toMatchObject({
      displayName: "Ana",
      jobTitle: "SRE",
      preferences: { timezone: "Asia/Kolkata", techStack: ["D1"], usePastIncidents: false },
    });
    expect((await me(ben)).displayName).toBe("ben");
  });

  it("rejects an unknown time zone", async () => {
    const response = await call(ana, "PATCH", "/me/preferences", { timezone: "Mars/Base" });
    await expectError(response, 400, "validation_failed");
  });

  it("hides secrets before saving, and stays within the limits", async () => {
    const customContext = `password=hunter2 ${"x ".repeat(990)}`;
    const techStack = [`${"y".repeat(28)} token=abc12`];
    const response = await call(ana, "PATCH", "/me/preferences", { customContext, techStack });
    expect(response.status).toBe(200);
    const row = await env.DB.prepare("SELECT * FROM user_preferences").first();
    expect(JSON.stringify(row)).not.toMatch(/hunter2|abc12/);
    userSchema.parse(await response.json());
  });
});

describe("workspaces", () => {
  it("creates and renames, and refuses a name that is taken", async () => {
    const response = await call(ana, "POST", "/workspaces", { name: " Payments " });
    expect(response.status).toBe(201);
    const { id, name } = workspaceSchema.parse(await response.json());
    expect(name).toBe("Payments");
    const renamed = await call(ana, "PATCH", `/workspaces/${id}`, { name: "Billing" });
    expect(await renamed.json()).toMatchObject({ id, name: "Billing" });
    const again = { name: "My workspace" };
    await expectError(await call(ana, "POST", "/workspaces", again), 409, "name_taken");
    await expectError(await call(ana, "PATCH", `/workspaces/${id}`, again), 409, "name_taken");
    expect((await call(ben, "POST", "/workspaces", { name: "Billing" })).status).toBe(201);
  });

  it("gives the same answer for another user's workspace as for a missing one", async () => {
    const [target] = await workspaces(ana);
    const others = await call(ben, "PATCH", `/workspaces/${target!.id}`, { name: "Taken" });
    const missing = await call(ben, "PATCH", "/workspaces/none", { name: "Taken" });
    const first = await expectError(others, 404, "not_found");
    const second = await expectError(missing, 404, "not_found");
    expect(first.message).toBe(second.message);
    expect((await workspaces(ana))[0]!.name).toBe("My workspace");
    expect((await workspaces(ben)).map(({ id }) => id)).not.toContain(target!.id);
  });

  it("counts incidents", async () => {
    const [{ id } = { id: "" }] = await workspaces(ana);
    const add = (key: string, status: string) =>
      env.DB.prepare(
        "INSERT INTO incidents (id, user_id, workspace_id, title, description, status, created_at, updated_at) SELECT ?, owner_id, id, 't', 'd', ?, 1, 1 FROM workspaces WHERE id = ?",
      ).bind(key, status, id);
    await env.DB.batch([add("i1", "open"), add("i2", "resolved")]);
    expect(await workspaces(ana)).toMatchObject([{ incidents: 2, active: 1 }]);
  });

  it("stops at the limit", async () => {
    for (let i = 1; i < 20; i++) await call(ana, "POST", "/workspaces", { name: `W${i}` });
    const response = await call(ana, "POST", "/workspaces", { name: "One more" });
    await expectError(response, 409, "workspace_limit_reached");
    expect(await workspaces(ana)).toHaveLength(20);
  });
});
