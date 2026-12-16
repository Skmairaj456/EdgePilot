import { type Context, Hono } from "hono";
import type { VerifyIdentity } from "../auth/access.ts";
import { parseStructured } from "../ai/parse.ts";
import { buildMessages, tasks } from "../ai/tasks.ts";

// Temporary Phase 1 routes that answer two questions on the deployed site: do WebSockets connect
// through Cloudflare Access, and how much CPU does a stage use? Remove them when Phase 1 closes.
// They store nothing, never call the model, and require a signed-in user.

const MAX_MESSAGE = 1_000;
const LOG_LINE = "2026-12-15T14:06:11Z ERROR checkout-api timed out acquiring a connection\n";

const workloads: Record<string, () => unknown> = {
  baseline: () => null,
  // The largest prompt a stage may send: about 12,000 tokens of evidence.
  prompt: () =>
    buildMessages(tasks.rootCause, [{ label: "E1", content: LOG_LINE.repeat(650) }]).length,
  validate: () =>
    parseStructured(tasks.report.schema, {
      response: JSON.stringify({
        executiveSummary: "Checkout failed. ".repeat(60),
        impact: "About 30% of payments failed. ".repeat(20),
        openQuestions: Array.from({ length: 10 }, () => "What changed in the release?"),
      }),
    }).ok,
};

type DiagnosticsEnv = { Variables: { expiresAt: number } };

function upgrade(c: Context<DiagnosticsEnv>): Response {
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  const expiresAt = c.get("expiresAt");
  server.send(JSON.stringify({ type: "ready", expiresAt }));
  server.addEventListener("message", ({ data }) => {
    if (Date.now() >= expiresAt) return server.close(4401, "session expired");
    if (typeof data !== "string" || data.length > MAX_MESSAGE) {
      return server.close(1009, "message too large");
    }
    server.send(JSON.stringify({ type: "echo", data }));
  });
  return new Response(null, { status: 101, webSocket: client });
}

export function createDiagnostics(verify: VerifyIdentity) {
  const routes = new Hono<DiagnosticsEnv>();

  routes.use(async (c, next) => {
    const identity = await verify(c.req.raw);
    if (!identity) return c.json({ error: "unauthenticated" }, 401);
    c.set("expiresAt", identity.expiresAt);
    await next();
  });

  routes.get("/live", (c) => {
    // Browsers attach cookies to cross-site WebSocket requests, so the origin must match.
    if (c.req.header("Origin") !== new URL(c.req.url).origin) {
      return c.json({ error: "origin_not_allowed" }, 403);
    }
    if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
      return c.json({ error: "upgrade_required" }, 426);
    }
    return upgrade(c);
  });

  // CPU time is read from Workers Logs, because timers do not advance during computation.
  routes.get("/cpu/:workload", (c) => {
    const name = c.req.param("workload");
    const run = Object.hasOwn(workloads, name) ? workloads[name] : undefined;
    if (!run) return c.json({ error: "not_found" }, 404);
    const repeat = Math.min(Math.max(Number(c.req.query("repeat")) || 1, 1), 20);
    let result: unknown;
    for (let i = 0; i < repeat; i++) result = run();
    console.log({ event: "cpu_probe", workload: name, repeat });
    return c.json({ workload: name, repeat, result });
  });

  return routes;
}
