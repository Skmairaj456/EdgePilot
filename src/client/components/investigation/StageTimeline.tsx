import type { StepKey } from "../../../shared/stages.ts";
import type { EvidenceItem, Investigation, Step } from "../../api/types.ts";
import { usePreferences } from "../../app/preferences.tsx";
import { cx } from "../../lib/cx.ts";
import { duration, stageLabel, stepStatusLabel } from "../../lib/format.ts";
import type { Preferences } from "../../lib/preferences.ts";
import { StepIcon } from "../ui/Indicators.tsx";
import { Disclosure } from "../ui/Panel.tsx";
import { StageContent } from "./StageContent.tsx";

const openByDetail: Record<Preferences["responseDetail"], StepKey[]> = {
  brief: ["root_cause"],
  standard: ["root_cause", "resolution"],
  detailed: ["classification", "context", "root_cause", "resolution", "report"],
};

function StageHeading({ step }: { step: Step }) {
  const took =
    step.startedAt && step.finishedAt ? duration(step.finishedAt - step.startedAt) : null;
  return (
    <span className="flex items-baseline justify-between gap-3">
      <span className={cx("font-medium", step.status === "pending" && "text-fg-3")}>
        {stageLabel[step.key]}
      </span>
      <span className="text-xs whitespace-nowrap text-fg-3">
        {step.status === "completed" ? took : stepStatusLabel[step.status]}
      </span>
    </span>
  );
}

/** The five stages of a run in order. Completed stages expand to show their result. */
export function StageTimeline({ run, evidence }: { run: Investigation; evidence: EvidenceItem[] }) {
  const { responseDetail } = usePreferences().preferences;
  return (
    <ol>
      {run.steps.map((step, i) => (
        <li key={step.key} className="relative flex gap-3.5 pb-5 last:pb-0">
          {i < run.steps.length - 1 && (
            <span
              aria-hidden="true"
              className={cx(
                "absolute top-6 bottom-1 left-[9.5px] w-px",
                step.status === "completed" ? "bg-accent/50" : "bg-line-strong",
              )}
            />
          )}
          <span className="mt-px shrink-0">
            <StepIcon status={step.status} />
          </span>
          <div className="min-w-0 flex-1">
            {step.output ? (
              <Disclosure
                // A different detail setting starts with different sections open.
                key={responseDetail}
                defaultOpen={openByDetail[responseDetail].includes(step.key)}
                summary={<StageHeading step={step} />}
              >
                <div className="mt-2.5 rounded-md border border-line bg-canvas/50 p-4">
                  <StageContent step={step} evidence={evidence} />
                </div>
              </Disclosure>
            ) : (
              <div className="pl-[22px]">
                <StageHeading step={step} />
                {step.status === "failed" && run.error && (
                  <p className="mt-1 text-sm text-sev1">{run.error.message}</p>
                )}
                {step.status === "running" && run.pendingQuestion && (
                  <p className="mt-1 text-sm text-fg-2">Paused to ask: {run.pendingQuestion}</p>
                )}
              </div>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
