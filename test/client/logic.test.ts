import { describe, expect, it } from "vitest";
import { buildRecords } from "../../src/client/demo/build.ts";
import { createDemoApi } from "../../src/client/api/demo.ts";
import { ago, duration } from "../../src/client/lib/format.ts";
import { loadPreferences } from "../../src/client/lib/preferences.ts";
import { bestRun, reportMarkdown } from "../../src/client/lib/report.ts";
import { ganttLayout, runSummary } from "../../src/client/lib/runs.ts";

const NOW = Date.UTC(2026, 11, 16, 12);
const api = createDemoApi(NOW, 0);
const workspaceId = "platform";

describe("overview metrics", () => {
  it("agree with the incidents they summarise", async () => {
    const overview = await api.getOverview(workspaceId, "14d");
    const { items } = await api.listIncidents({ workspaceId, pageSize: 200 });
    const recent = items.filter((i) => i.createdAt >= overview.volume[0]!.start);
    const sum = (values: { count: number }[]) => values.reduce((n, v) => n + v.count, 0);
    expect(overview.activeIncidents.value).toBe(
      items.filter((i) => i.status !== "resolved").length,
    );
    expect(sum(overview.volume)).toBe(recent.length);
    expect(sum(overview.bySeverity)).toBe(recent.length);
    expect(sum(overview.byCategory)).toBe(recent.length);
    expect(overview.successRate.value).toBeLessThanOrEqual(1);
  });

  it("show no value instead of zero when there is nothing to measure", async () => {
    const overview = await api.getOverview("empty", "14d");
    expect(overview.averageResolutionMs.value).toBeNull();
    expect(overview.successRate.value).toBeNull();
  });
});

describe("incident queries", () => {
  it("combine search, filters, sorting, and pages", async () => {
    const severe = await api.listIncidents({ workspaceId, severity: ["sev1"], pageSize: 200 });
    expect(severe.items.length).toBeGreaterThan(0);
    expect(severe.items.every((i) => i.severity === "sev1")).toBe(true);

    const byId = await api.listIncidents({ workspaceId, q: "inc-1045" });
    expect(byId.items.map((i) => i.id)).toEqual(["INC-1045"]);

    const all = await api.listIncidents({ workspaceId, pageSize: 200, sort: "oldest" });
    const second = await api.listIncidents({ workspaceId, pageSize: 5, page: 2, sort: "oldest" });
    expect(second.total).toBe(all.total);
    expect(second.items).toEqual(all.items.slice(5, 10));
  });
});

describe("execution timeline", () => {
  const runs = buildRecords(NOW).flatMap((r) => r.investigations);

  it.each(runs.map((run) => [run.id, run] as const))("keeps %s inside its axis", (_, run) => {
    const { bars, ticks } = ganttLayout(run);
    expect(ticks.length).toBeLessThanOrEqual(7);
    for (const bar of bars) {
      if (!bar) continue;
      expect(bar.from).toBeGreaterThanOrEqual(0);
      expect(bar.from + bar.width).toBeLessThanOrEqual(1.01);
    }
  });

  it("marks only unfinished stages as open", () => {
    const running = runs.find((r) => r.status === "running")!;
    expect(ganttLayout(running).bars.map((b) => b?.open ?? null)).toEqual([
      false,
      false,
      true,
      null,
      null,
    ]);
  });

  it("summarises a failed run with its error", () => {
    const failed = runs.find((r) => r.status === "failed")!;
    expect(runSummary(failed)).toBe(failed.error!.message);
  });
});

describe("report export", () => {
  it("says it is demo data, because the file leaves the application", async () => {
    const incident = await api.getIncident("INC-1045");
    const run = bestRun(incident)!;
    expect(reportMarkdown(incident, run, true)).toContain("> Demo data.");
    const real = reportMarkdown(incident, run, false);
    expect(real).not.toContain("Demo data");
    for (const heading of ["Summary", "Likely causes", "Resolution plan", "Evidence"]) {
      expect(real).toContain(`## ${heading}`);
    }
  });
});

describe("preferences", () => {
  it("fall back one field at a time when stored values are damaged", () => {
    localStorage.setItem(
      "edgepilot.preferences",
      JSON.stringify({ theme: "purple", timezone: "Mars/Base", displayName: "Asha" }),
    );
    expect(loadPreferences()).toMatchObject({
      theme: "dark",
      timezone: "UTC",
      displayName: "Asha",
    });
    localStorage.setItem("edgepilot.preferences", "{not json");
    expect(loadPreferences().theme).toBe("dark");
  });
});

describe("formatting", () => {
  it.each([
    [400, "0s"],
    [59_600, "1m"],
    [87_000, "1m 27s"],
    [11_340_000, "3h 9m"],
    [90_000_000, "1d 1h"],
  ])("formats %i ms as %s", (ms, text) => expect(duration(ms)).toBe(text));

  it("describes recent times", () => {
    expect(ago(NOW - 10_000, NOW)).toBe("Just now");
    expect(ago(NOW - 3 * 3_600_000, NOW)).toBe("3h ago");
  });
});
