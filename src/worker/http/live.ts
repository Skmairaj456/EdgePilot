import { Hono } from "hono";
import { ApiError } from "./errors.ts";
import { requireSameOrigin, type SessionEnv } from "./session.ts";

/** A WebSocket to the user's own room. The room is chosen from the sign-in, never from the request. */
export const liveRoutes = new Hono<SessionEnv>().get("/live", (c) => {
  if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
    throw new ApiError("upgrade_required", "This address only accepts WebSocket connections.");
  }
  requireSameOrigin(c);
  return c.get("platform").connect(c.get("account").id, c.get("expiresAt"));
});
