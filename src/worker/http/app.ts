import { type Context, Hono } from "hono";
import type { ErrorResponse, HealthResponse } from "../../shared/api.ts";
import type { VerifyIdentity } from "../auth/access.ts";
import type { Platform } from "../platform.ts";
import { accountRoutes } from "./account.ts";
import { conversationRoutes } from "./conversations.ts";
import { dashboardRoutes } from "./dashboard.ts";
import { ApiError } from "./errors.ts";
import { incidentRoutes } from "./incidents.ts";
import { liveRoutes } from "./live.ts";
import { type AppEnv, authenticate, limitBody, protectWrites, type SessionEnv } from "./session.ts";

function errorResponse(c: Context<AppEnv>, { status, code, message, fields }: ApiError): Response {
  const body: ErrorResponse = {
    error: { code, message, requestId: c.get("requestId"), ...(fields && { fields }) },
  };
  return c.json(body, status);
}

export function createApp(verify: VerifyIdentity, platform: Platform) {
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

  // Everything below needs a signed-in user. The middleware covers the whole path, so a route
  // added here is protected without doing anything, and an unknown one returns 401 when signed out.
  const signedIn = new Hono<SessionEnv>();
  signedIn.use(
    (c, next) => {
      c.set("platform", platform);
      return next();
    },
    authenticate(verify),
    protectWrites,
    limitBody,
  );
  for (const routes of [
    accountRoutes,
    conversationRoutes,
    incidentRoutes,
    dashboardRoutes,
    liveRoutes,
  ]) {
    signedIn.route("/", routes);
  }
  app.route("/api/v1", signedIn);

  app.notFound((c) => errorResponse(c, new ApiError("not_found", "That resource does not exist.")));

  app.onError((error, c) => {
    if (error instanceof ApiError) return errorResponse(c, error);
    // The error name only: messages can contain user content.
    console.error({ event: "request_failed", requestId: c.get("requestId"), error: error.name });
    return errorResponse(
      c,
      new ApiError("internal_error", "Something went wrong. Please try again."),
    );
  });

  return app;
}
