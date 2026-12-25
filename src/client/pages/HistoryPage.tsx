import { SearchX } from "lucide-react";
import { Link } from "react-router";
import { useResource } from "../api/context.ts";
import type { InvestigationStatus, InvestigationWithIncident } from "../api/types.ts";
import { usePreferences } from "../app/preferences.tsx";
import { Page } from "../components/layout/Page.tsx";
import { Button } from "../components/ui/Button.tsx";
import { ChoiceMenu, FilterBar, FilterMenu } from "../components/ui/FilterBar.tsx";
import { IncidentStatusTag, RunStatusTag, SeverityTag } from "../components/ui/Indicators.tsx";
import { EmptyState, Load } from "../components/ui/States.tsx";
import { severities } from "../lib/analytics.ts";
import { plural, runStatusLabel, severityLabel } from "../lib/format.ts";
import { isFinished, runDuration, runSummary } from "../lib/runs.ts";
import { useFilters } from "../lib/useFilters.ts";

const DAY = 86_400_000;
const MAX_SHOWN = 100;
const outcomes: InvestigationStatus[] = ["completed", "failed", "cancelled"];
const periods = [
  { value: "any", label: "Any time", days: 0 },
  { value: "7d", label: "Last 7 days", days: 7 },
  { value: "30d", label: "Last 30 days", days: 30 },
];

function groupByDay(runs: InvestigationWithIncident[], timeZone: string) {
  const day = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone,
  });
  const groups: { label: string; runs: InvestigationWithIncident[] }[] = [];
  for (const run of runs) {
    const label = day.format(run.createdAt);
    const last = groups.at(-1);
    if (last?.label === label) last.runs.push(run);
    else groups.push({ label, runs: [run] });
  }
  return groups;
}

function HistoryRow({ run }: { run: InvestigationWithIncident }) {
  const { incident } = run;
  return (
    <li className="relative gap-6 border-b border-line px-4 py-4 last:border-0 hover:bg-raised md:grid md:grid-cols-[minmax(0,1fr)_9.5rem_9.5rem] compact:py-2.5">
      <div className="min-w-0">
        <p className="font-medium">
          <Link
            to={`/incidents/${incident.id}?tab=investigation`}
            className="outline-offset-[-2px] after:absolute after:inset-0"
          >
            {incident.title}
          </Link>
        </p>
        <p className="mt-0.5 line-clamp-2 max-w-prose text-sm text-fg-2">
          {runSummary(run) ?? "Stopped before any stage finished."}
        </p>
        <p className="mt-1.5 text-xs text-fg-3">
          {incident.ref}, run {run.runNumber}, {runDuration(run)}
        </p>
      </div>
      <dl className="contents text-sm">
        <div className="max-md:mt-3 max-md:flex max-md:gap-3">
          <dt className="text-xs text-fg-3 max-md:w-24">Investigation</dt>
          <dd className="md:mt-1">
            <RunStatusTag status={run.status} />
          </dd>
        </div>
        <div className="max-md:mt-1.5 max-md:flex max-md:gap-3">
          <dt className="text-xs text-fg-3 max-md:w-24">Incident</dt>
          <dd className="space-y-1 max-md:flex max-md:gap-4 md:mt-1">
            <IncidentStatusTag status={incident.status} />
            <span className="block">
              <SeverityTag severity={incident.severity} />
            </span>
          </dd>
        </div>
      </dl>
    </li>
  );
}

export default function HistoryPage() {
  const { workspaceId, timezone } = usePreferences().preferences;
  const filters = useFilters();
  const period = periods.find((p) => p.value === filters.get("period")) ?? periods[0]!;
  const resource = useResource(
    `history:${workspaceId}:${filters.key}`,
    async (api) => {
      const chosen = filters.list("outcome", outcomes);
      const runs = await api.listInvestigations({
        workspaceId,
        q: filters.q,
        status: chosen.length ? chosen : outcomes,
        severity: filters.list("severity", severities),
        since: period.days ? Date.now() - period.days * DAY : 0,
        pageSize: MAX_SHOWN,
      });
      return runs.filter(isFinished);
    },
    { keep: true },
  );
  return (
    <Page title="Investigation History">
      <FilterBar filters={filters} searchLabel="Search titles and findings">
        <FilterMenu
          filters={filters}
          name="severity"
          label="Severity"
          options={severities}
          labels={severityLabel}
        />
        <FilterMenu
          filters={filters}
          name="outcome"
          label="Outcome"
          options={outcomes}
          labels={runStatusLabel}
        />
        <ChoiceMenu
          label="Started"
          value={period.value}
          options={periods}
          onChange={(value) => filters.set("period", value === "any" ? null : value)}
        />
      </FilterBar>
      <Load resource={resource}>
        {(runs) =>
          runs.length ? (
            <>
              <p role="status" className="text-sm text-fg-3">
                {runs.length === MAX_SHOWN
                  ? `The ${MAX_SHOWN} most recent. Search or filter to find older ones.`
                  : plural(runs.length, "finished investigation")}
              </p>
              {groupByDay(runs, timezone).map((group) => (
                <section key={group.label}>
                  <h2 className="mb-2 text-sm font-medium text-fg-2">{group.label}</h2>
                  <ul className="rounded-lg border border-line bg-panel">
                    {group.runs.map((run) => (
                      <HistoryRow key={run.id} run={run} />
                    ))}
                  </ul>
                </section>
              ))}
            </>
          ) : (
            <div className="rounded-lg border border-line bg-panel">
              {!filters.key ? (
                <EmptyState icon={SearchX} title="No finished investigations yet">
                  They appear here once they complete, fail, or are cancelled.
                </EmptyState>
              ) : (
                <EmptyState
                  icon={SearchX}
                  title="No investigations match"
                  action={<Button onClick={filters.clear}>Clear filters</Button>}
                >
                  Try a different search, or remove a filter.
                </EmptyState>
              )}
            </div>
          )
        }
      </Load>
    </Page>
  );
}
