import { useApi } from "../../api/context.ts";
import type { Investigation } from "../../api/types.ts";
import { cx } from "../../lib/cx.ts";
import { duration, stageLabel, stepStatusLabel } from "../../lib/format.ts";
import { ganttLayout } from "../../lib/runs.ts";
import { StepIcon } from "../ui/Indicators.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";

const fill = { completed: "bg-accent", failed: "bg-sev1", running: "", pending: "" };
const percent = (fraction: number) => `${fraction * 100}%`;

/** When each stage ran and for how long, on one shared axis. */
export function ExecutionTimeline({ run }: { run: Investigation }) {
  const { source } = useApi();
  const { bars, ticks } = ganttLayout(run);
  // On a phone, the bar moves below the name and the duration.
  const columns =
    "grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[11.5rem_minmax(0,1fr)_5.5rem] gap-x-4";
  return (
    <div>
      <div aria-hidden="true" className={cx(columns, "pb-2")}>
        <span className="relative block h-4 max-sm:col-span-2 sm:col-start-2 font-mono text-xs text-fg-3">
          {ticks.map((tick) => (
            <span
              key={tick.at}
              style={{ left: percent(tick.position) }}
              className={cx(
                "absolute",
                tick.position > 0.95 ? "-translate-x-full" : tick.at > 0 && "-translate-x-1/2",
              )}
            >
              {duration(tick.at)}
            </span>
          ))}
        </span>
      </div>
      <ol>
        {run.steps.map((step, i) => {
          const bar = bars[i];
          const took =
            step.startedAt !== null && step.finishedAt !== null
              ? duration(step.finishedAt - step.startedAt)
              : null;
          const text = `${stageLabel[step.key]}: ${stepStatusLabel[step.status].toLowerCase()}${
            took ? ` in ${took}` : ""
          }${step.attempt > 1 ? `, ${step.attempt} attempts` : ""}`;
          return (
            <li key={step.key} className={cx(columns, "items-center border-t border-line py-2.5")}>
              <span className="flex items-center gap-2.5 text-sm">
                <StepIcon status={step.status} />
                <span className={cx(step.status === "pending" && "text-fg-3")}>
                  {stageLabel[step.key]}
                </span>
              </span>
              <span
                className={cx(
                  "relative block h-7 max-sm:order-last max-sm:col-span-2",
                  !bar && "max-sm:hidden",
                )}
              >
                {ticks.map((tick) => (
                  <span
                    key={tick.at}
                    aria-hidden="true"
                    style={{ left: percent(tick.position) }}
                    className="absolute inset-y-0 w-px bg-line sm:-inset-y-2.5"
                  />
                ))}
                {bar && (
                  <Tooltip content={text}>
                    <span
                      role="img"
                      aria-label={text}
                      style={{ left: percent(bar.from), width: percent(bar.width) }}
                      className={cx(
                        "absolute top-1/2 h-3.5 -translate-y-1/2 rounded-sm",
                        bar.open
                          ? "border border-dashed border-accent bg-accent/15"
                          : fill[step.status],
                      )}
                    />
                  </Tooltip>
                )}
              </span>
              <span className="block text-right text-sm text-fg-2">
                {took ?? <span className="text-fg-3">{stepStatusLabel[step.status]}</span>}
                {step.attempt > 1 && (
                  <span className="block text-xs text-sev3">{step.attempt} attempts</span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      {bars.some((bar) => bar?.open) && (
        <p className="border-t border-line pt-3 text-xs text-fg-3">
          The dashed bar is a stage that has not finished, so its length is not measured.
          {source === "demo" && " This is a fixed sample and will not advance."}
        </p>
      )}
    </div>
  );
}
