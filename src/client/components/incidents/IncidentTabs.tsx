import { Microscope } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import type { IncidentDetail, Investigation } from "../../api/types.ts";
import { usePreferences } from "../../app/preferences.tsx";
import { cx } from "../../lib/cx.ts";
import { dateTime, runStatusLabel } from "../../lib/format.ts";
import { stepOutput } from "../../lib/report.ts";
import {
  EvidenceBody,
  evidenceSource,
  Hypotheses,
  ResolutionPlan,
} from "../investigation/StageContent.tsx";
import { PendingQuestion } from "../investigation/RunControls.tsx";
import { StageTimeline } from "../investigation/StageTimeline.tsx";
import { ChoiceMenu } from "../ui/FilterBar.tsx";
import { RunStatusTag, StageTrack } from "../ui/Indicators.tsx";
import { Panel } from "../ui/Panel.tsx";
import { EmptyState } from "../ui/States.tsx";

type Props = { incident: IncidentDetail; run: Investigation | undefined };

const notReady = (run: Investigation | undefined, what: string) =>
  run ? `${what} appears here once that stage completes.` : "Nothing has been investigated yet.";

export function OverviewTab({ incident, run }: Props) {
  const cause = run && stepOutput(run, "root_cause");
  const plan = run && stepOutput(run, "resolution");
  const report = run && stepOutput(run, "report");
  return (
    <div className="space-y-5">
      <Panel title="Description">
        <p className="max-w-prose whitespace-pre-line text-fg-2 [overflow-wrap:anywhere]">
          {incident.description}
        </p>
        {report && (
          <p className="mt-3 max-w-prose text-fg-2">
            <span className="font-medium text-fg">Impact:</span> {report.impact}
          </p>
        )}
      </Panel>
      {incident.resolutionNote && (
        <Panel title="What fixed it">
          <p className="max-w-prose text-fg-2">{incident.resolutionNote}</p>
        </Panel>
      )}
      <Panel title="Root cause">
        {cause ? (
          <Hypotheses output={cause} evidence={incident.evidence} />
        ) : (
          <p className="text-fg-3">{notReady(run, "The likely cause")}</p>
        )}
      </Panel>
      <Panel title="Resolution plan">
        {plan ? (
          <ResolutionPlan output={plan} />
        ) : (
          <p className="text-fg-3">{notReady(run, "The plan")}</p>
        )}
      </Panel>
    </div>
  );
}

export function InvestigationTab({ incident }: { incident: IncidentDetail }) {
  const runs = incident.investigations;
  const [chosen, setChosen] = useState("");
  // Until someone chooses, this follows the newest run.
  const run = runs.find((r) => r.id === chosen) ?? runs[0];
  if (!run) return <EmptyState icon={Microscope} title="Nothing has been investigated yet" />;
  return (
    <Panel>
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line pb-4">
        <RunStatusTag status={run.status} />
        <StageTrack steps={run.steps} />
        <span className="ml-auto flex items-center gap-3">
          {runs.length > 1 && (
            <ChoiceMenu
              label="Run"
              value={run.id}
              options={runs.map((r) => ({
                value: r.id,
                label: `${r.runNumber}, ${runStatusLabel[r.status].toLowerCase()}`,
              }))}
              onChange={setChosen}
            />
          )}
          <Link
            to={`/workflows/${run.id}`}
            className="rounded-sm text-sm text-accent hover:underline"
          >
            Open in Workflow Monitor
          </Link>
        </span>
      </div>
      {run.pendingQuestion && (
        <div className="mb-5">
          <PendingQuestion run={run} />
        </div>
      )}
      <StageTimeline key={run.id} run={run} evidence={incident.evidence} />
    </Panel>
  );
}

export function EvidenceTab({ incident }: { incident: IncidentDetail }) {
  return (
    <ul className="space-y-3">
      {incident.evidence.map((item) => (
        <li key={item.label} className="rounded-lg border border-line bg-panel p-4">
          <p className="mb-2 flex items-center gap-2.5 text-sm">
            <span className="rounded-sm border border-line-strong px-1.5 font-mono text-xs">
              {item.label}
            </span>
            <span className="text-fg-3">{evidenceSource[item.source]}</span>
          </p>
          <EvidenceBody item={item} />
        </li>
      ))}
    </ul>
  );
}

export function TimelineTab({ incident }: { incident: IncidentDetail }) {
  const { timezone } = usePreferences().preferences;
  return (
    <Panel>
      <ol>
        {incident.timeline.map((event, i) => (
          <li key={`${event.at}-${event.title}`} className="relative flex gap-4 pb-5 last:pb-0">
            {i < incident.timeline.length - 1 && (
              <span
                aria-hidden="true"
                className="absolute top-4 -bottom-1 left-1 w-px bg-line-strong"
              />
            )}
            <span
              aria-hidden="true"
              className={cx(
                "mt-1.5 size-[9px] shrink-0 rounded-full",
                event.tone === "bad" ? "bg-sev1" : event.tone === "ok" ? "bg-ok" : "bg-fg-3",
              )}
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <p className="font-medium">{event.title}</p>
                <time className="text-xs text-fg-3">{dateTime(event.at, timezone)}</time>
              </div>
              {event.detail && <p className="mt-0.5 text-sm text-fg-2">{event.detail}</p>}
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
