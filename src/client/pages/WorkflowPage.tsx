import { ArrowUpRight } from "lucide-react";
import { useParams } from "react-router";
import { useResource } from "../api/context.ts";
import { usePreferences } from "../app/preferences.tsx";
import { CancelRun, PendingQuestion } from "../components/investigation/RunControls.tsx";
import { StageTimeline } from "../components/investigation/StageTimeline.tsx";
import { Page } from "../components/layout/Page.tsx";
import { ButtonLink } from "../components/ui/Button.tsx";
import { RunStatusTag, SeverityTag } from "../components/ui/Indicators.tsx";
import { Panel } from "../components/ui/Panel.tsx";
import { Load } from "../components/ui/States.tsx";
import { ExecutionTimeline } from "../components/workflows/ExecutionTimeline.tsx";
import { dateTime } from "../lib/format.ts";
import { countSteps, currentStage, runDuration } from "../lib/runs.ts";

export default function WorkflowPage() {
  const { id = "" } = useParams();
  const { timezone } = usePreferences().preferences;
  const resource = useResource(`run:${id}`, async (api) => {
    const run = await api.getInvestigation(id);
    return { run, incident: await api.getIncident(run.incidentId) };
  });
  return (
    <Page
      title={
        resource.data?.incident.title ??
        (resource.error ? "Workflow run not found" : "Workflow run")
      }
      crumbs={[{ to: "/workflows", label: "Workflow Monitor" }]}
    >
      <Load resource={resource} back={{ to: "/workflows", label: "All runs" }}>
        {({ run, incident }) => {
          const facts = [
            ["Current stage", currentStage(run)],
            ["Started", dateTime(run.createdAt, timezone)],
            ["Duration", runDuration(run)],
            ["Completed stages", `${countSteps(run, "completed")} of ${run.steps.length}`],
            ["Failed stages", String(countSteps(run, "failed"))],
          ];
          return (
            <>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <RunStatusTag status={run.status} />
                <span className="font-mono text-sm text-fg-3">
                  {incident.ref}, run {run.runNumber}
                </span>
                <SeverityTag severity={incident.severity} hint />
                <ButtonLink
                  to={`/incidents/${incident.id}`}
                  icon={ArrowUpRight}
                  className="sm:ml-auto"
                >
                  Open {incident.ref}
                </ButtonLink>
                <CancelRun run={run} />
              </div>
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line max-sm:[&>:last-child]:col-span-2 sm:grid-cols-5">
                {facts.map(([label, value]) => (
                  <div key={label} className="bg-panel px-4 py-3">
                    <dt className="text-xs text-fg-3">{label}</dt>
                    <dd className="mt-0.5 font-medium">{value}</dd>
                  </div>
                ))}
              </dl>
              <PendingQuestion run={run} />
              {run.execution && (
                <p className="text-sm text-fg-3">
                  {run.execution.status === "unknown"
                    ? "Could not confirm with Cloudflare whether this run is still active."
                    : `Cloudflare Workflows reports this run as ${run.execution.status}.`}
                </p>
              )}
              {run.error && (
                <div className="rounded-lg border border-sev1/40 bg-sev1/5 p-4">
                  <p className="font-medium">The run stopped</p>
                  <p className="mt-1 text-fg-2">{run.error.message}</p>
                  <p className="mt-2 font-mono text-xs text-fg-3">{run.error.code}</p>
                </div>
              )}
              <Panel title="Execution timeline">
                <ExecutionTimeline run={run} />
              </Panel>
              <Panel title="Stage results">
                <StageTimeline run={run} evidence={incident.evidence} />
              </Panel>
            </>
          );
        }}
      </Load>
    </Page>
  );
}
