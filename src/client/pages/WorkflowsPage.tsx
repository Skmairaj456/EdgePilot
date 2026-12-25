import { SearchX } from "lucide-react";
import { useResource } from "../api/context.ts";
import type { InvestigationWithIncident } from "../api/types.ts";
import { usePreferences } from "../app/preferences.tsx";
import { Page } from "../components/layout/Page.tsx";
import { Button } from "../components/ui/Button.tsx";
import { type Column, DataTable } from "../components/ui/DataTable.tsx";
import { FilterBar, FilterMenu } from "../components/ui/FilterBar.tsx";
import { RunStatusTag, StageTrack } from "../components/ui/Indicators.tsx";
import { EmptyState, Load } from "../components/ui/States.tsx";
import { cx } from "../lib/cx.ts";
import { ago, plural, runStatusLabel } from "../lib/format.ts";
import { countSteps, currentStage, runDuration, runStatuses } from "../lib/runs.ts";
import { useFilters } from "../lib/useFilters.ts";

type Run = InvestigationWithIncident;
const MAX_SHOWN = 100;
const columns: Column<Run>[] = [
  {
    header: "Incident",
    grow: true,
    cell: (run) => (
      <>
        <span className="block truncate font-medium">{run.incident.title}</span>
        <span className="block truncate text-xs text-fg-3">
          {run.incident.ref}, run {run.runNumber}
        </span>
      </>
    ),
  },
  { header: "Status", cell: (run) => <RunStatusTag status={run.status} /> },
  {
    header: "Stages",
    from: "md",
    cell: (run) => (
      <span className="relative">
        <StageTrack steps={run.steps} />
      </span>
    ),
  },
  { header: "Stage", from: "lg", cell: (run) => currentStage(run) },
  {
    header: "Completed",
    from: "xl",
    align: "right",
    cell: (run) => <span className="tabular-nums">{countSteps(run, "completed")}</span>,
  },
  {
    header: "Failed",
    from: "xl",
    align: "right",
    cell: (run) => {
      const failed = countSteps(run, "failed");
      return <span className={cx("tabular-nums", failed > 0 && "text-sev1")}>{failed}</span>;
    },
  },
  {
    header: "Duration",
    from: "lg",
    align: "right",
    cell: (run) => <span className={cx(!run.finishedAt && "text-fg-3")}>{runDuration(run)}</span>,
  },
  {
    header: "Started",
    from: "sm",
    align: "right",
    cell: (run) => <span className="text-fg-3">{ago(run.createdAt)}</span>,
  },
];

export default function WorkflowsPage() {
  const { workspaceId } = usePreferences().preferences;
  const filters = useFilters();
  const resource = useResource(
    `runs:${workspaceId}:${filters.key}`,
    (api) =>
      api.listInvestigations({
        workspaceId,
        q: filters.q,
        status: filters.list("status", runStatuses),
        pageSize: MAX_SHOWN,
      }),
    { keep: true },
  );
  return (
    <Page title="Workflow Monitor">
      <FilterBar filters={filters} searchLabel="Search runs">
        <FilterMenu
          filters={filters}
          name="status"
          label="Status"
          options={runStatuses}
          labels={runStatusLabel}
        />
      </FilterBar>
      <Load resource={resource}>
        {(runs) => (
          <>
            <div className="rounded-lg border border-line bg-panel">
              {runs.length ? (
                <DataTable
                  label="Workflow runs"
                  rows={runs}
                  columns={columns}
                  rowKey={(run) => run.id}
                  href={(run) => `/workflows/${run.id}`}
                  linkText={(run) =>
                    `Run ${run.runNumber} of ${run.incident.ref}: ${run.incident.title}`
                  }
                />
              ) : !filters.key ? (
                <EmptyState icon={SearchX} title="No runs yet">
                  Every investigation runs as a workflow and appears here.
                </EmptyState>
              ) : (
                <EmptyState
                  icon={SearchX}
                  title="No runs match"
                  action={<Button onClick={filters.clear}>Clear filters</Button>}
                >
                  Try a different search, or remove a filter.
                </EmptyState>
              )}
            </div>
            <p role="status" className="text-sm text-fg-3">
              {runs.length === MAX_SHOWN
                ? `The ${MAX_SHOWN} most recent. Search or filter to find older ones.`
                : plural(runs.length, "run")}
            </p>
          </>
        )}
      </Load>
    </Page>
  );
}
