import { ArrowUpRight, Copy } from "lucide-react";
import { Link } from "react-router";
import { useApi, useResource } from "../../api/context.ts";
import { copyText } from "../../lib/browser.ts";
import { bestRun, reportMarkdown, stepOutput } from "../../lib/report.ts";
import { InvestigateAgain } from "../investigation/RunControls.tsx";
import { StageTimeline } from "../investigation/StageTimeline.tsx";
import { Button, ButtonLink } from "../ui/Button.tsx";
import { Confidence, DemoTag, RunStatusTag, SeverityTag, StageTrack } from "../ui/Indicators.tsx";
import { Disclosure } from "../ui/Panel.tsx";
import { Load, Skeleton } from "../ui/States.tsx";
import { useToast } from "../ui/Toasts.tsx";

/** An incident and its investigation, inside a conversation. */
export function InvestigationCard({
  incidentId,
  runId,
}: {
  incidentId: string;
  /** The run to show. Without it, the best one is shown. */
  runId?: string | null;
}) {
  const api = useApi();
  const toast = useToast();
  const resource = useResource(`incident:${incidentId}`, (a) => a.getIncident(incidentId));
  return (
    <div className="rounded-lg border border-line bg-panel">
      <Load resource={resource} skeleton={<Skeleton className="h-52 rounded-lg" />}>
        {(incident) => {
          const run = incident.investigations.find((r) => r.id === runId) ?? bestRun(incident);
          const cause = run && stepOutput(run, "root_cause")?.hypotheses[0];
          return (
            <>
              <div className="space-y-3 p-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <SeverityTag severity={incident.severity} hint />
                  <span className="font-mono text-xs text-fg-3">{incident.ref}</span>
                  {api.source === "demo" && <DemoTag>Sample result</DemoTag>}
                </div>
                <h2 className="text-lg font-semibold">
                  <Link to={`/incidents/${incident.id}`} className="rounded-sm hover:underline">
                    {incident.title}
                  </Link>
                </h2>
                {cause && (
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <p className="text-fg-2">
                      <span className="text-fg-3">Likely cause:</span> {cause.cause}
                    </p>
                    <Confidence level={cause.confidence} />
                  </div>
                )}
              </div>
              {run && (
                <Disclosure
                  defaultOpen
                  className="border-t border-line p-4"
                  summary={
                    <span className="flex flex-wrap items-center gap-x-4">
                      <span className="text-sm font-medium">Investigation</span>
                      <StageTrack steps={run.steps} />
                      <span className="ml-auto">
                        <RunStatusTag status={run.status} />
                      </span>
                    </span>
                  }
                >
                  <div className="pt-4">
                    <StageTimeline run={run} evidence={incident.evidence} />
                  </div>
                </Disclosure>
              )}
              <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3">
                <ButtonLink to={`/incidents/${incident.id}`} icon={ArrowUpRight}>
                  Open incident
                </ButtonLink>
                {run === incident.investigations[0] && <InvestigateAgain incident={incident} />}
                {run?.status === "completed" && (
                  <Button
                    variant="ghost"
                    icon={Copy}
                    onClick={() =>
                      void copyText(reportMarkdown(incident, run, api.source === "demo")).then(
                        (ok) => toast(ok ? "Report copied" : "The browser blocked copying"),
                      )
                    }
                  >
                    Copy report
                  </Button>
                )}
              </div>
            </>
          );
        }}
      </Load>
    </div>
  );
}
