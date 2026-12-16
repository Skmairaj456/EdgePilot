import type { Metric, Overview, Range } from "../../api/types.ts";
import { duration } from "../../lib/format.ts";

type Item = {
  label: string;
  metric: Metric;
  format: (value: number) => string;
  /** Used instead of a comparison, where no earlier value exists. */
  note?: string;
};

function comparison({ metric, format, note }: Item, range: Range): string {
  if (note) return note;
  if (metric.previous === null) return "No earlier data to compare";
  return `${format(metric.previous)} in the previous ${range === "14d" ? "14 days" : "8 weeks"}`;
}

/** One strip divided by hairlines, because these four numbers are read together. */
export function Metrics({ overview, range }: { overview: Overview; range: Range }) {
  const items: Item[] = [
    {
      label: "Active incidents",
      metric: overview.activeIncidents,
      format: String,
      note: "Open, investigating, or mitigated",
    },
    { label: "Resolved incidents", metric: overview.resolvedIncidents, format: String },
    { label: "Average resolution time", metric: overview.averageResolutionMs, format: duration },
    {
      label: "Investigation success rate",
      metric: overview.successRate,
      format: (v) => `${Math.round(v * 100)}%`,
    },
  ];
  return (
    <dl className="grid overflow-hidden rounded-lg border border-line bg-line gap-px grid-cols-2 xl:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="bg-panel px-4 py-3.5">
          <dt className="text-sm text-fg-2">{item.label}</dt>
          <dd className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">
            {item.metric.value === null ? "None yet" : item.format(item.metric.value)}
          </dd>
          <dd className="mt-1 text-xs text-fg-3">{comparison(item, range)}</dd>
        </div>
      ))}
    </dl>
  );
}
