import { env } from "cloudflare:workers";
import { expect } from "vitest";
import type { z } from "zod";
import {
  type ErrorCode,
  errorResponseSchema,
  userSchema,
  workspaceSchema,
} from "../../src/shared/api.ts";
import { buildRecords } from "../../src/client/demo/build.ts";
import type { VerifyIdentity } from "../../src/worker/auth/access.ts";
import { createApp } from "../../src/worker/http/app.ts";
import type { EngineStatus, Platform } from "../../src/worker/platform.ts";

export const base = "https://edgepilot.test";
export const json = { "Content-Type": "application/json", Origin: base };
export const as =
  (email: string): VerifyIdentity =>
  () =>
    Promise.resolve({ email, expiresAt: Date.now() + 60_000 });
export const signedOut: VerifyIdentity = () => Promise.resolve(null);
export const ana = as("ana@example.com");
export const ben = as("ben@example.com");

// Limits have their own test. Elsewhere, one minute of real limiting would join tests together.
export const unlimited = {
  ...env,
  WRITE_LIMITER: { limit: () => Promise.resolve({ success: true }) },
};

/** Stands in for the Workflow and the Durable Object. It records what it was asked to do. */
export const engine = { calls: [] as string[], status: "running" as EngineStatus, fail: false };
const note = (action: string) => (id: string) => {
  engine.calls.push(`${action} ${id}`);
  return engine.fail ? Promise.reject(new Error("unavailable")) : Promise.resolve();
};
export const fakePlatform: Platform = {
  startRun: note("start"),
  wakeRun: note("wake"),
  stopRun: note("stop"),
  runStatus: () => Promise.resolve(engine.status),
  publish: () => Promise.resolve(),
  connect: () => Promise.resolve(new Response("connected")),
};

export const call = (
  verify: VerifyIdentity,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = json,
  bindings: typeof env = unlimited,
) =>
  createApp(verify, fakePlatform).request(
    `${base}/api/v1${path}`,
    { method, headers, ...(body !== undefined && { body: JSON.stringify(body) }) },
    bindings,
  );

/** Sends a request and checks the reply against its contract. Unknown fields are an error. */
export async function read<T extends z.ZodType>(
  verify: VerifyIdentity,
  schema: T,
  path: string,
  method = "GET",
  body?: unknown,
): Promise<z.output<T>> {
  const response = await call(verify, method, path, body);
  const data: unknown = await response.json();
  expect(response.status, JSON.stringify(data)).toBeLessThan(300);
  const parsed = schema.parse(data);
  // Schemas drop fields they do not know, so a difference means the route sent something extra.
  expect(data).toEqual(parsed);
  return parsed;
}

export async function expectError(response: Response, status: number, code: ErrorCode) {
  expect(response.status).toBe(status);
  const { error } = errorResponseSchema.parse(await response.json());
  expect(error.code).toBe(code);
  return error;
}

/** Every route in the router, so that tests cannot leave out a new one. */
export const allRoutes = createApp(signedOut, fakePlatform)
  .routes.filter(({ method }) => method !== "ALL")
  .map(({ method, path }) => `${method} ${path.replace("/api/v1", "")}`);

export const me = (verify: VerifyIdentity) => read(verify, userSchema, "/me");
export const workspaces = async (verify: VerifyIdentity) => {
  const body: { items: unknown[] } = await (await call(verify, "GET", "/workspaces")).json();
  return workspaceSchema.array().parse(body.items);
};

export async function signUp(verify: VerifyIdentity) {
  const { email } = await me(verify);
  const [workspace] = await workspaces(verify);
  const id = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first("id");
  return { userId: id as string, workspaceId: workspace!.id };
}

export const sql = (text: string, ...values: unknown[]) =>
  env.DB.prepare(text)
    .bind(...values)
    .run();

/** Stores the demo incidents of one demo workspace, so that the server and the demo can be compared. */
export async function seed(
  { userId, workspaceId }: { userId: string; workspaceId: string },
  now: number,
  prefix = "",
) {
  const records = buildRecords(now).filter((r) => r.incident.workspaceId === "platform");
  const statements: D1PreparedStatement[] = [];
  const add = (table: string, row: Record<string, unknown>) => {
    const keys = Object.keys(row);
    statements.push(
      env.DB.prepare(
        `INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`,
      ).bind(...Object.values(row)),
    );
  };
  for (const { incident, evidence, investigations } of records) {
    const incident_id = prefix + incident.id;
    add("incidents", {
      id: incident_id,
      number: Number(incident.id.slice(4)),
      user_id: userId,
      workspace_id: workspaceId,
      title: incident.title,
      description: incident.description,
      status: incident.status,
      severity: incident.severity,
      category: incident.category,
      affected_services: JSON.stringify(incident.affectedServices),
      resolution_note: incident.resolutionNote,
      created_at: incident.createdAt,
      updated_at: incident.updatedAt,
      resolved_at: incident.resolvedAt,
    });
    for (const item of evidence) {
      const { label, source, content } = item;
      const id = crypto.randomUUID();
      add("evidence_items", { id, incident_id, label, source, content, created_at: 1 });
    }
    for (const run of investigations) {
      const investigation_id = prefix + run.id;
      add("investigations", {
        id: investigation_id,
        incident_id,
        run_number: run.runNumber,
        status: run.status,
        current_step: run.currentStep,
        pending_question: run.pendingQuestion,
        error_code: run.error?.code ?? null,
        error_message: run.error?.message ?? null,
        created_at: run.createdAt,
        finished_at: run.finishedAt,
      });
      for (const step of run.steps.filter((s) => s.status !== "pending")) {
        add("investigation_steps", {
          investigation_id,
          step_key: step.key,
          status: step.status,
          attempt: step.attempt,
          summary: step.summary,
          output: step.output && JSON.stringify(step.output),
          started_at: step.startedAt,
          finished_at: step.finishedAt,
        });
      }
      if (run.status === "completed") {
        const id = crypto.randomUUID();
        const summary = `Report of ${incident.title}`;
        add("reports", { id, investigation_id, incident_id, summary, body: "{}", created_at: 1 });
      }
    }
  }
  await env.DB.batch(statements);
  return records;
}
