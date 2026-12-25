import { Plus } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { useResource } from "../api/context.ts";
import type { Range } from "../api/types.ts";
import { usePreferences } from "../app/preferences.tsx";
import { CategoryBars, SeverityBars, VolumeChart } from "../components/dashboard/Charts.tsx";
import { Metrics } from "../components/dashboard/Metrics.tsx";
import { SystemHealth } from "../components/dashboard/SystemHealth.tsx";
import { WorkflowActivity } from "../components/dashboard/WorkflowActivity.tsx";
import { incidentColumns, incidentLink } from "../components/incidents/columns.tsx";
import { Page } from "../components/layout/Page.tsx";
import { ButtonLink } from "../components/ui/Button.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { Segmented } from "../components/ui/Fields.tsx";
import { Panel } from "../components/ui/Panel.tsx";
import { Load } from "../components/ui/States.tsx";

export function OverviewPage() {
  const { workspaceId } = usePreferences().preferences;
  const [params, setParams] = useSearchParams();
  const range: Range = params.get("range") === "8w" ? "8w" : "14d";
  const resource = useResource(
    `overview:${workspaceId}:${range}`,
    async (api) => {
      const [overview, recent, runs] = await Promise.all([
        api.getOverview(workspaceId, range),
        api.listIncidents({ workspaceId, pageSize: 7 }),
        api.listInvestigations({ workspaceId, pageSize: 5 }),
      ]);
      return { overview, recent: recent.items, runs };
    },
    { keep: true },
  );

  return (
    <Page
      title="Overview"
      actions={
        <>
          <Segmented
            label="Period"
            value={range}
            options={[
              { value: "14d", label: "14 days" },
              { value: "8w", label: "8 weeks" },
            ]}
            onChange={(value) => setParams(value === "14d" ? {} : { range: value })}
          />
          <ButtonLink to="/assistant" variant="primary" icon={Plus} className="ml-auto">
            Report an incident
          </ButtonLink>
        </>
      }
    >
      <Load resource={resource}>
        {({ overview, recent, runs }) => (
          <>
            <Metrics overview={overview} range={range} />
            <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <Panel title="Incident volume">
                <VolumeChart volume={overview.volume} range={range} />
              </Panel>
              <Panel title="By severity and category">
                <div className="space-y-5 pt-1">
                  <SeverityBars data={overview.bySeverity} />
                  <div className="border-t border-line pt-5">
                    <CategoryBars data={overview.byCategory} />
                  </div>
                </div>
              </Panel>
            </div>
            <Panel
              title="Recent incidents"
              padded={false}
              action={
                <Link to="/incidents" className="rounded-sm text-sm text-fg-3 hover:text-fg">
                  View all
                </Link>
              }
            >
              {recent.length ? (
                <DataTable
                  label="Recent incidents"
                  rows={recent}
                  columns={incidentColumns}
                  {...incidentLink}
                />
              ) : (
                <p className="px-4 pb-4 text-sm text-fg-3">
                  No incidents yet. Report one, and EdgePilot will investigate it.
                </p>
              )}
            </Panel>
            <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <WorkflowActivity runs={runs} steps={overview.steps} />
              <SystemHealth />
            </div>
          </>
        )}
      </Load>
    </Page>
  );
}
