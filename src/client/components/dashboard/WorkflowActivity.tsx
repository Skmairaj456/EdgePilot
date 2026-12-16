import { Link } from "react-router";
import type { InvestigationWithIncident, Overview } from "../../api/types.ts";
import { ago, stageShort } from "../../lib/format.ts";
import { RunStatusTag, StageTrack } from "../ui/Indicators.tsx";
import { Panel } from "../ui/Panel.tsx";

type Props = { runs: InvestigationWithIncident[]; steps: Overview["steps"] };

export function WorkflowActivity({ runs, steps }: Props) {
  const totals = [
    ["Completed tasks", steps.completed],
    ["In progress", steps.running],
    ["Failed tasks", steps.failed],
  ] as const;
  return (
    <Panel
      title="Workflow activity"
      action={
        <Link to="/workflows" className="rounded-sm text-sm text-fg-3 hover:text-fg">
          View all
        </Link>
      }
    >
      <dl className="flex gap-6 pb-3">
        {totals.map(([label, count]) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-xs text-fg-3">{label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{count}</dd>
          </div>
        ))}
      </dl>
      <ul className="-mx-4 -mb-4">
        {runs.slice(0, 5).map((run) => (
          <li
            key={run.id}
            className="relative grid gap-x-4 border-t border-line px-4 py-2.5 hover:bg-raised sm:grid-cols-[1fr_auto] compact:py-1.5"
          >
            <Link
              to={`/workflows/${run.id}`}
              className="truncate text-sm font-medium outline-offset-[-2px] after:absolute after:inset-0"
            >
              {run.incident.title}
            </Link>
            <span className="sm:text-right">
              <RunStatusTag status={run.status} />
            </span>
            <span className="relative w-fit">
              <StageTrack steps={run.steps} />
            </span>
            <span className="self-center text-xs text-fg-3 sm:text-right">
              {run.currentStep ? `At ${stageShort[run.currentStep].toLowerCase()}, ` : ""}
              {ago(run.createdAt)}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
