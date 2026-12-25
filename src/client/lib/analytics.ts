import type {
  Category,
  Incident,
  IncidentQuery,
  Investigation,
  Overview,
  Page,
  Range,
  Severity,
} from "../api/types.ts";

export const severities: Severity[] = ["sev1", "sev2", "sev3", "sev4"];
const DAY = 86_400_000;
const ranges: Record<Range, { buckets: number; size: number }> = {
  "14d": { buckets: 14, size: DAY },
  "8w": { buckets: 8, size: 7 * DAY },
};

const average = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const isActive = (incident: Incident) => incident.status !== "resolved";

export function buildOverview(
  incidents: Incident[],
  investigations: Investigation[],
  range: Range,
  now: number,
): Overview {
  const { buckets, size } = ranges[range];
  const endOfToday = new Date(now).setHours(24, 0, 0, 0);
  const start = endOfToday - buckets * size;
  const inPeriod = (time: number | null, offset: 0 | 1) =>
    time !== null &&
    time >= start - offset * buckets * size &&
    time < endOfToday - offset * buckets * size;

  const resolved = (offset: 0 | 1) => incidents.filter((i) => inPeriod(i.resolvedAt, offset));
  const resolutionTime = (offset: 0 | 1) =>
    average(resolved(offset).map((i) => i.resolvedAt! - i.createdAt));
  // Cancelled runs were stopped by a person, so they count neither way.
  const successRate = (offset: 0 | 1) =>
    average(
      investigations
        .filter((r) => inPeriod(r.createdAt, offset))
        .filter((r) => r.status === "completed" || r.status === "failed")
        .map((r) => (r.status === "completed" ? 1 : 0)),
    );

  const current = incidents.filter((i) => inPeriod(i.createdAt, 0));
  const categories = new Map<Category, number>();
  for (const { category } of current) {
    if (category) categories.set(category, (categories.get(category) ?? 0) + 1);
  }
  const steps = investigations
    .filter((r) => inPeriod(r.createdAt, 0))
    .flatMap((r) => r.steps.map((step) => step.status));

  return {
    activeIncidents: {
      value: incidents.filter(isActive).length,
      previous: null,
    },
    resolvedIncidents: { value: resolved(0).length, previous: resolved(1).length },
    averageResolutionMs: { value: resolutionTime(0), previous: resolutionTime(1) },
    successRate: { value: successRate(0), previous: successRate(1) },
    volume: Array.from({ length: buckets }, (_, i) => {
      const from = start + i * size;
      return {
        start: from,
        end: from + size,
        count: current.filter((x) => x.createdAt >= from && x.createdAt < from + size).length,
      };
    }),
    bySeverity: severities.map((severity) => ({
      severity,
      count: current.filter((i) => i.severity === severity).length,
    })),
    byCategory: [...categories]
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category)),
    steps: {
      completed: steps.filter((s) => s === "completed").length,
      failed: steps.filter((s) => s === "failed").length,
      running: steps.filter((s) => s === "running").length,
    },
  };
}

export function matches(query: string | undefined, ...fields: string[]): boolean {
  const words = (query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const text = fields.join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
}

const sorters: Record<NonNullable<IncidentQuery["sort"]>, (a: Incident, b: Incident) => number> = {
  newest: (a, b) => b.createdAt - a.createdAt,
  oldest: (a, b) => a.createdAt - b.createdAt,
  // Unclassified incidents come last.
  severity: (a, b) =>
    (a.severity ?? "z").localeCompare(b.severity ?? "z") || b.createdAt - a.createdAt,
  updated: (a, b) => b.updatedAt - a.updatedAt,
};

export function queryIncidents(all: Incident[], query: IncidentQuery): Page<Incident> {
  const { severity = [], status = [], page = 1, pageSize = 10 } = query;
  const found = all
    .filter((i) => i.workspaceId === query.workspaceId)
    .filter((i) => !severity.length || (i.severity !== null && severity.includes(i.severity)))
    .filter((i) => !status.length || status.includes(i.status))
    .filter((i) =>
      matches(query.q, i.id, i.title, i.description, i.category ?? "", ...i.affectedServices),
    )
    .sort(sorters[query.sort ?? "newest"]);
  return { items: found.slice((page - 1) * pageSize, page * pageSize), total: found.length };
}
