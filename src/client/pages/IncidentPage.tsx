import { CheckCheck, Copy, Download } from "lucide-react";
import { useState } from "react";
import { useParams, useSearchParams } from "react-router";
import { useApi, useResource } from "../api/context.ts";
import type { IncidentDetail } from "../api/types.ts";
import { IncidentAside } from "../components/incidents/IncidentAside.tsx";
import {
  EvidenceTab,
  InvestigationTab,
  OverviewTab,
  TimelineTab,
} from "../components/incidents/IncidentTabs.tsx";
import { InvestigateAgain } from "../components/investigation/RunControls.tsx";
import { ResolveDialog } from "../components/incidents/ResolveDialog.tsx";
import { Page } from "../components/layout/Page.tsx";
import { Button } from "../components/ui/Button.tsx";
import { IncidentStatusTag, SeverityTag } from "../components/ui/Indicators.tsx";
import { Menu } from "../components/ui/Menu.tsx";
import { Load } from "../components/ui/States.tsx";
import { Tabs } from "../components/ui/Tabs.tsx";
import { useToast } from "../components/ui/Toasts.tsx";
import { copyText, downloadText } from "../lib/browser.ts";
import { bestRun, reportMarkdown } from "../lib/report.ts";

const tabs = ["overview", "investigation", "evidence", "timeline"] as const;
type Tab = (typeof tabs)[number];

function Detail({ incident }: { incident: IncidentDetail }) {
  const api = useApi();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [resolving, setResolving] = useState(false);
  const tab: Tab = tabs.find((t) => t === params.get("tab")) ?? "overview";
  const run = bestRun(incident);
  const markdown = () => reportMarkdown(incident, run!, api.source === "demo");

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <span className="font-mono text-sm text-fg-3">{incident.ref}</span>
        <SeverityTag severity={incident.severity} hint />
        <IncidentStatusTag status={incident.status} />
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          {run?.status === "completed" && (
            <Menu
              label="Export report"
              align="end"
              triggerClass="inline-flex h-8 items-center gap-1.5 rounded-md border border-line-strong bg-raised px-3 text-sm font-medium hover:bg-hover pointer-coarse:h-10"
              trigger={
                <>
                  <Download aria-hidden="true" className="size-3.5" />
                  Export report
                </>
              }
              items={[
                {
                  label: "Copy as Markdown",
                  icon: Copy,
                  onSelect: () =>
                    void copyText(markdown()).then((ok) =>
                      toast(ok ? "Report copied" : "The browser blocked copying"),
                    ),
                },
                {
                  label: "Download Markdown file",
                  icon: Download,
                  onSelect: () => downloadText(`${incident.ref}-report.md`, markdown()),
                },
              ]}
            />
          )}
          <InvestigateAgain
            incident={incident}
            onStarted={() => setParams({ tab: "investigation" }, { replace: true })}
          />
          {incident.status !== "resolved" && (
            <Button variant="primary" icon={CheckCheck} onClick={() => setResolving(true)}>
              Resolve
            </Button>
          )}
        </div>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <Tabs
          label="Incident sections"
          value={tab}
          onChange={(value) =>
            setParams(value === "overview" ? {} : { tab: value }, { replace: true })
          }
          tabs={[
            { value: "overview", label: "Overview" },
            { value: "investigation", label: "Investigation" },
            { value: "evidence", label: "Evidence", count: incident.evidence.length },
            { value: "timeline", label: "Timeline", count: incident.timeline.length },
          ]}
        >
          {tab === "overview" && <OverviewTab incident={incident} run={run} />}
          {tab === "investigation" && <InvestigationTab incident={incident} />}
          {tab === "evidence" && <EvidenceTab incident={incident} />}
          {tab === "timeline" && <TimelineTab incident={incident} />}
        </Tabs>
        <IncidentAside incident={incident} onResolve={() => setResolving(true)} />
      </div>
      {resolving && <ResolveDialog incident={incident} onClose={() => setResolving(false)} />}
    </>
  );
}

export default function IncidentPage() {
  const { id = "" } = useParams();
  const resource = useResource(`incident:${id}`, (api) => api.getIncident(id));
  return (
    <Page
      title={resource.data?.title ?? (resource.error ? "Incident not found" : "Incident")}
      crumbs={[{ to: "/incidents", label: "Incidents" }]}
    >
      <Load resource={resource} back={{ to: "/incidents", label: "All incidents" }}>
        {(incident) => <Detail key={incident.id} incident={incident} />}
      </Load>
    </Page>
  );
}
