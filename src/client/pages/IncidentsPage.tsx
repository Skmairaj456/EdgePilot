import { ChevronLeft, ChevronRight, Plus, SearchX } from "lucide-react";
import { useResource } from "../api/context.ts";
import type { IncidentSort, IncidentStatus } from "../api/types.ts";
import { usePreferences } from "../app/preferences.tsx";
import { incidentColumns, incidentLink } from "../components/incidents/columns.tsx";
import { Page } from "../components/layout/Page.tsx";
import { Button, ButtonLink } from "../components/ui/Button.tsx";
import { DataTable } from "../components/ui/DataTable.tsx";
import { ChoiceMenu, FilterBar, FilterMenu } from "../components/ui/FilterBar.tsx";
import { EmptyState, Load } from "../components/ui/States.tsx";
import { severities } from "../lib/analytics.ts";
import { severityLabel, statusLabel } from "../lib/format.ts";
import { useFilters } from "../lib/useFilters.ts";

const statuses: IncidentStatus[] = ["open", "investigating", "mitigated", "resolved"];
const sorts: { value: IncidentSort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "severity", label: "Most severe" },
  { value: "updated", label: "Last updated" },
];
const PAGE_SIZE = 10;

export default function IncidentsPage() {
  const { workspaceId } = usePreferences().preferences;
  const filters = useFilters();
  const sort = sorts.find((s) => s.value === filters.get("sort"))?.value ?? "newest";
  const page = Math.max(1, Math.floor(Number(filters.get("page"))) || 1);
  const resource = useResource(
    `incidents:${workspaceId}:${filters.key}`,
    (api) =>
      api.listIncidents({
        workspaceId,
        q: filters.q,
        severity: filters.list("severity", severities),
        status: filters.list("status", statuses),
        sort,
        page,
        pageSize: PAGE_SIZE,
      }),
    { keep: true },
  );

  return (
    <Page title="Incidents">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar filters={filters} searchLabel="Search incidents">
          <FilterMenu
            filters={filters}
            name="severity"
            label="Severity"
            options={severities}
            labels={severityLabel}
          />
          <FilterMenu
            filters={filters}
            name="status"
            label="Status"
            options={statuses}
            labels={statusLabel}
          />
          <ChoiceMenu
            label="Sort"
            value={sort}
            options={sorts}
            onChange={(value) => filters.set("sort", value === "newest" ? null : value)}
          />
        </FilterBar>
        <ButtonLink to="/assistant" variant="primary" icon={Plus}>
          Report an incident
        </ButtonLink>
      </div>
      <Load resource={resource}>
        {({ items, total }) => {
          const first = (page - 1) * PAGE_SIZE + 1;
          return items.length ? (
            <>
              <div className="rounded-lg border border-line bg-panel">
                <DataTable
                  label="Incidents"
                  rows={items}
                  columns={incidentColumns}
                  {...incidentLink}
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <p role="status" className="text-sm text-fg-3">
                  {first} to {first + items.length - 1} of {total}
                </p>
                <nav aria-label="Pages" className="flex gap-2">
                  <Button
                    icon={ChevronLeft}
                    disabled={page === 1}
                    onClick={() => filters.set("page", page === 2 ? null : String(page - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    disabled={first + items.length > total}
                    onClick={() => filters.set("page", String(page + 1))}
                  >
                    Next
                    <ChevronRight aria-hidden="true" className="size-3.5" />
                  </Button>
                </nav>
              </div>
            </>
          ) : (
            <div className="rounded-lg border border-line bg-panel">
              {!filters.key ? (
                <EmptyState icon={SearchX} title="No incidents yet">
                  Report one, and EdgePilot will investigate it.
                </EmptyState>
              ) : (
                <EmptyState
                  icon={SearchX}
                  title="No incidents match"
                  action={<Button onClick={filters.clear}>Clear filters</Button>}
                >
                  Try a different search, or remove a filter.
                </EmptyState>
              )}
            </div>
          );
        }}
      </Load>
    </Page>
  );
}
