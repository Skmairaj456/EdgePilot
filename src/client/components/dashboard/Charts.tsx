import { type ReactNode, useState } from "react";
import type { Overview, Range } from "../../api/types.ts";
import { cx } from "../../lib/cx.ts";
import { categoryLabel, plural, severityHint, severityLabel, shortDate } from "../../lib/format.ts";
import { severityFill } from "../ui/Indicators.tsx";

type Bucket = Overview["volume"][number];
const bucketLabel = (bucket: Bucket, range: Range) =>
  range === "14d"
    ? shortDate(bucket.start)
    : `${shortDate(bucket.start)} to ${shortDate(bucket.end - 1)}`;

/** Incidents per day or week. Every bar can be reached and read without a pointer. */
export function VolumeChart({ volume, range }: { volume: Bucket[]; range: Range }) {
  const [active, setActive] = useState<number | null>(null);
  const peak = Math.max(...volume.map((b) => b.count), 1);
  const step = Math.max(1, Math.ceil(peak / 4));
  const top = Math.ceil(peak / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step).reverse();
  const shown = active === null ? null : volume[active];
  const every = range === "14d" ? 3 : 1;

  return (
    <div className="flex h-full flex-col">
      <p aria-live="polite" className="h-5 text-sm text-fg-2">
        {shown ? (
          <>
            <span className="font-medium text-fg">{plural(shown.count, "incident")}</span>,{" "}
            {bucketLabel(shown, range)}
          </>
        ) : (
          <>
            <span className="font-medium text-fg">
              {plural(
                volume.reduce((sum, b) => sum + b.count, 0),
                "incident",
              )}
            </span>{" "}
            in {range === "14d" ? "14 days" : "8 weeks"}
          </>
        )}
      </p>
      <div className="mt-4 flex min-h-44 flex-1 gap-3">
        <div
          aria-hidden="true"
          className="mb-7 flex flex-col justify-between text-right font-mono text-xs leading-none text-fg-3"
        >
          {ticks.map((tick) => (
            <span key={tick} className="-my-1.5">
              {tick}
            </span>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="relative flex-1">
            <div aria-hidden="true" className="absolute inset-0 flex flex-col justify-between">
              {ticks.map((tick) => (
                <span key={tick} className="h-px bg-line" />
              ))}
            </div>
            <ul
              aria-label="Incidents over time"
              className="absolute inset-0 flex"
              onPointerLeave={() => setActive(null)}
            >
              {volume.map((bucket, i) => (
                <li key={bucket.start} className="h-full flex-1">
                  <button
                    type="button"
                    aria-label={`${bucketLabel(bucket, range)}: ${plural(bucket.count, "incident")}`}
                    onPointerEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                    onClick={() => setActive(i)}
                    className="flex h-full w-full cursor-default items-end justify-center rounded-sm hover:bg-hover/40"
                  >
                    <span
                      style={{ height: `${(bucket.count / top) * 100}%` }}
                      className={cx(
                        "w-[62%] max-w-7 rounded-t-sm bg-accent transition-opacity",
                        active !== null && active !== i && "opacity-45",
                      )}
                    />
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div aria-hidden="true" className="mt-2 flex h-5 text-xs text-fg-3">
            {volume.map((bucket, i) => (
              <span key={bucket.start} className="flex-1 text-center whitespace-nowrap">
                {(volume.length - 1 - i) % every === 0 && (
                  <span className={cx(range === "8w" && i % 2 === 0 && "max-sm:hidden", "-mx-4")}>
                    {shortDate(bucket.start)}
                  </span>
                )}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function BarRow({
  label,
  count,
  share,
  fill,
}: {
  label: ReactNode;
  count: number;
  share: number;
  fill: string;
}) {
  return (
    <li className="grid grid-cols-[7.5rem_1fr_1.5rem] items-center gap-3 text-sm">
      <span className="truncate">{label}</span>
      <span aria-hidden="true" className="h-2 rounded-r-sm bg-raised">
        <span
          style={{ width: `${share * 100}%` }}
          className={cx("block h-full rounded-r-sm transition-[width] duration-300", fill)}
        />
      </span>
      <span className="text-right font-mono text-xs text-fg-2">{count}</span>
    </li>
  );
}

export function SeverityBars({ data }: { data: Overview["bySeverity"] }) {
  const peak = Math.max(...data.map((d) => d.count), 1);
  return (
    <ul className="space-y-3">
      {data.map(({ severity, count }) => (
        <BarRow
          key={severity}
          label={
            <>
              {severityLabel[severity]} <span className="text-fg-3">{severityHint[severity]}</span>
            </>
          }
          count={count}
          share={count / peak}
          fill={severityFill[severity]}
        />
      ))}
    </ul>
  );
}

export function CategoryBars({ data }: { data: Overview["byCategory"] }) {
  const peak = Math.max(...data.map((d) => d.count), 1);
  return (
    <ul className="space-y-3">
      {data.map(({ category, count }) => (
        <BarRow
          key={category}
          label={categoryLabel[category]}
          count={count}
          share={count / peak}
          fill="bg-accent"
        />
      ))}
    </ul>
  );
}
