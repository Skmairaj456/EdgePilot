import { type Context, Hono } from "hono";
import type { ErrorCode, ErrorResponse, HealthResponse } from "../../shared/api.ts";
import type { VerifyIdentity } from "../auth/access.ts";
import { createDiagnostics } from "./diagnostics.ts";

type AppEnv = { Bindings: Env; Variables: { requestId: string } };

function errorResponse(
  c: Context<AppEnv>,
  status: 404 | 500,
  code: ErrorCode,
  message: string,
): Response {
  const body: ErrorResponse = { error: { code, message, requestId: c.get("requestId") } };
  return c.json(body, status);
}

export function createApp(verify: VerifyIdentity) {
  const app = new Hono<AppEnv>();

  app.use(async (c, next) => {
    c.set("requestId", crypto.randomUUID());
    await next();
    // The headers of a WebSocket upgrade response cannot be changed.
    if (c.res.status === 101) return;
    c.header("X-Request-Id", c.get("requestId"));
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Cache-Control", "no-store");
  });

  app.get("/api/v1/health", (c) => c.json({ status: "ok" } satisfies HealthResponse));
  app.route("/api/v1/diagnostics", createDiagnostics(verify));

  app.notFound((c) => errorResponse(c, 404, "not_found", "That resource does not exist."));

  app.onError((error, c) => {
    // The error name only: messages can contain user content.
    console.error({ event: "request_failed", requestId: c.get("requestId"), error: error.name });
    return errorResponse(c, 500, "internal_error", "Something went wrong. Please try again.");
  });

  return app;
}
