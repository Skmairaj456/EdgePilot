import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { errorResponseSchema } from "../../src/shared/api.ts";

const get = (path: string) => exports.default.fetch(`https://edgepilot.test${path}`);

describe("API", () => {
  it("reports health", async () => {
    const response = await get("/api/v1/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("hides which routes exist from signed-out users, in the standard error format", async () => {
    const response = await get("/api/v1/nope");
    expect(response.status).toBe(401);
    const { error } = errorResponseSchema.parse(await response.json());
    expect(error.code).toBe("unauthenticated");
    expect(error.requestId).toBe(response.headers.get("x-request-id"));
  });
});
