import type { Context, MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { z } from "zod";
import type { VerifyIdentity } from "../auth/access.ts";
import { type Account, signIn } from "../db/users.ts";
import type { Platform } from "../platform.ts";
import { ApiError, validationError } from "./errors.ts";

export type AppEnv = { Bindings: Env; Variables: { requestId: string } };
export type SessionEnv = {
  Bindings: Env;
  Variables: AppEnv["Variables"] & { account: Account; expiresAt: number; platform: Platform };
};

const MAX_BODY = 64 * 1024;
const isRead = (method: string) => method === "GET" || method === "HEAD";

export function authenticate(verify: VerifyIdentity): MiddlewareHandler<SessionEnv> {
  return async (c, next) => {
    const identity = await verify(c.req.raw);
    if (!identity) throw new ApiError("unauthenticated", "Sign in to continue.");
    c.set("expiresAt", identity.expiresAt);
    c.set("account", await signIn(c.env.DB, identity.email));
    await next();
  };
}

/** Browsers attach the Access cookie to cross-site requests, so the origin must match. */
export function requireSameOrigin(c: Context<SessionEnv>): void {
  if (c.req.header("Origin") !== new URL(c.req.url).origin) {
    throw new ApiError("origin_not_allowed", "This request came from another site.");
  }
}

/** Checks on requests that change data. */
export const protectWrites: MiddlewareHandler<SessionEnv> = async (c, next) => {
  if (isRead(c.req.method)) return next();
  requireSameOrigin(c);
  const type = c.req.header("Content-Type")?.split(";")[0]?.trim().toLowerCase();
  // A DELETE has no body, so it has no type either.
  if (c.req.raw.body && type !== "application/json") {
    throw new ApiError("unsupported_media_type", "Send JSON.");
  }
  // Approximate, and counted separately in each Cloudflare location. It stops bursts, not cost.
  const { success } = await c.env.WRITE_LIMITER.limit({ key: c.get("account").id });
  if (!success) throw new ApiError("rate_limited", "Too many changes at once. Wait a minute.");
  return next();
};

export const limitBody = bodyLimit({
  maxSize: MAX_BODY,
  onError: () => {
    throw new ApiError("payload_too_large", "That is too much data for one request.");
  },
});

export async function readBody<T>(c: Context<SessionEnv>, schema: z.ZodType<T>): Promise<T> {
  const body: unknown = await c.req.json().catch(() => {
    throw new ApiError("validation_failed", "The request is not valid JSON.");
  });
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw validationError(parsed.error);
  return parsed.data;
}

/** Reads the query string. A repeated key becomes a list. */
export function readQuery<T>(c: Context<SessionEnv>, schema: z.ZodType<T>): T {
  const query = Object.entries(c.req.queries()).map(([key, values]) => [
    key,
    values?.length === 1 ? values[0] : values,
  ]);
  const parsed = schema.safeParse(Object.fromEntries(query));
  if (!parsed.success) throw validationError(parsed.error);
  return parsed.data;
}
