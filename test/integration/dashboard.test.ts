import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, inject, it } from "vitest";
import { buildOverview } from "../../src/client/lib/analytics.ts";
import { notificationListSchema, overviewSchema, statusSchema } from "../../src/shared/records.ts";
import { dayStarts } from "../../src/worker/days.ts";
import { getOverview } from "../../src/worker/db/dashboard.ts";
import { ana, ben, call, read, seed, signUp, sql } from "./helpers.ts";

const now = Date.now();
let user: { userId: string; workspaceId: string };

beforeAll(() => applyD1Migrations(env.DB, inject("migrations")));
beforeEach(async () => {
  await env.DB.exec("DELETE FROM users");
  user = await signUp(ana);
});

describe("overview", () => {
  it.each(["14d", "8w"] as const)("matches the demo's numbers for %s", async (range) => {
    // The demo uses this computer's time zone and 24-hour days, so avoid the clock changes.
    const summer = Date.parse("2026-08-15T12:00Z");
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const records = await seed(user, summer);
    const expected = buildOverview(
      records.map((r) => r.incident),
      records.flatMap((r) => r.investigations),
      range,
      summer,
    );
    const query = { workspaceId: user.workspaceId, range };
    const actual = await getOverview(env.DB, user.userId, query, zone, summer);
    expect(actual).toEqual(expected);
    expect(actual.volume.some((bucket) => bucket.count > 0)).toBe(true);
  });

  it("shows no average or rate without data, and leaves out other users", async () => {
    await seed(await signUp(ben), now);
    const path = `/overview?workspaceId=${user.workspaceId}`;
    const empty = await read(ana, overviewSchema, path);
    expect(empty).toMatchObject({
      activeIncidents: { value: 0 },
      averageResolutionMs: { value: null, previous: null },
      successRate: { value: null, previous: null },
      byCategory: [],
    });
    expect(empty.volume).toHaveLength(14);
  });

  it("starts days at midnight in the user's time zone", async () => {
    await call(ana, "PATCH", "/me/preferences", { timezone: "Asia/Kolkata" });
    const path = `/overview?workspaceId=${user.workspaceId}`;
    const { volume } = await read(ana, overviewSchema, path);
    const time = new Date(volume[0]!.start).toISOString().slice(11, 16);
    expect(time).toBe("18:30");
  });
});

describe("dayStarts", () => {
  const iso = (now: string, zone: string, count: number) =>
    dayStarts(Date.parse(now), zone, count).map((time) =>
      new Date(time).toISOString().slice(0, 16),
    );

  it.each([
    // New York: 23 hours on 8 March 2026, 25 hours on 1 November.
    [
      "America/New_York",
      "2026-03-08T16:00Z",
      ["2026-03-07T05:00", "2026-03-08T05:00", "2026-03-09T04:00"],
    ],
    [
      "America/New_York",
      "2026-11-01T16:00Z",
      ["2026-10-31T04:00", "2026-11-01T04:00", "2026-11-02T05:00"],
    ],
    // Santiago: clocks go forward at midnight on 6 September 2026, so that day starts at 01:00.
    [
      "America/Santiago",
      "2026-09-06T16:00Z",
      ["2026-09-05T04:00", "2026-09-06T04:00", "2026-09-07T03:00"],
    ],
    // Already tomorrow in Kiritimati.
    [
      "Pacific/Kiritimati",
      "2026-01-01T11:00Z",
      ["2025-12-31T10:00", "2026-01-01T10:00", "2026-01-02T10:00"],
    ],
  ])("handles %s at %s", (zone, time, expected) => {
    expect(iso(time, zone, 2)).toEqual(expected);
  });
});

describe("status", () => {
  const status = async () => {
    const { items } = await read(ana, statusSchema, "/status");
    return Object.fromEntries(items.map((item) => [item.id, item.status]));
  };
  const aiCall = (outcome: string, at = Date.now()) =>
    sql(
      "INSERT INTO ai_calls (id, user_id, task, model, prompt_version, outcome, latency_ms, created_at) VALUES (?, ?, 't', 'm', '1', ?, 1, ?)",
      crypto.randomUUID(),
      user.userId,
      outcome,
      at,
    );

  it("says unknown when a service was not used, and judges it by recent results", async () => {
    await aiCall("failed", now - 2 * 3_600_000);
    expect(await status()).toEqual({ ai: "unknown", database: "operational", workflow: "unknown" });
    await aiCall("failed");
    expect((await status()).ai).toBe("down");
    await aiCall("ok");
    expect((await status()).ai).toBe("degraded");
  });

  it("does not blame Workflows for a failed model call", async () => {
    await seed(user, now);
    const finish =
      "UPDATE investigations SET finished_at = ?, error_code = ? WHERE status = 'failed'";
    await sql("UPDATE investigations SET finished_at = 1");
    await sql(finish, now, "ai_unavailable");
    expect((await status()).workflow).toBe("operational");
    await sql(finish, now, "execution_stopped");
    expect((await status()).workflow).toBe("down");
  });
});

describe("notifications", () => {
  const list = async () => (await read(ana, notificationListSchema, "/notifications")).items;
  const markRead = (before: number) => call(ana, "POST", "/notifications/read", { before });

  it("lists recent events of every kind, newest first, for this user only", async () => {
    await seed(user, now);
    await seed(await signUp(ben), now, "ben-");
    const items = await list();
    expect(new Set(items.map((n) => n.kind))).toEqual(
      new Set(["severe", "needsInput", "failed", "reportReady"]),
    );
    expect(items.map((n) => n.at)).toEqual(items.map((n) => n.at).sort((a, b) => b - a));
    expect(items.every((n) => n.at > now - 14 * 86_400_000)).toBe(true);
    expect(JSON.stringify(items)).not.toContain("ben-");
    expect(items.find((n) => n.id === "severe:INC-1048")).toMatchObject({
      detail: expect.stringMatching(/^INC-1048: /) as string,
      href: "/incidents/INC-1048",
      read: false,
    });
  });

  it("marks what was shown as read, and nothing newer", async () => {
    await seed(user, now);
    const [first, second] = await list();
    expect((await markRead(second!.at)).status).toBe(204);
    expect((await list()).map((n) => n.read).slice(0, 2)).toEqual([false, true]);
    await markRead(1);
    expect((await list())[1]!.read).toBe(true);
    // A time in the future must not hide events that have not happened yet.
    await markRead(now + 86_400_000);
    const stored = env.DB.prepare("SELECT notifications_read_at AS t FROM users WHERE id = ?");
    expect(await stored.bind(user.userId).first<number>("t")).toBeLessThanOrEqual(Date.now());
    expect((await list()).find((n) => n.id === first!.id)!.read).toBe(true);
  });
});
