import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { useApi } from "../../api/context.ts";
import type { IncidentDetail, IncidentPatch, IncidentStatus } from "../../api/types.ts";
import { usePreferences } from "../../app/preferences.tsx";
import { severities } from "../../lib/analytics.ts";
import {
  ago,
  categoryLabel,
  dateTime,
  duration,
  NOT_CLASSIFIED,
  severityHint,
  severityLabel,
  statusLabel,
} from "../../lib/format.ts";
import { IncidentStatusTag, Service, SeverityTag } from "../ui/Indicators.tsx";
import { Menu } from "../ui/Menu.tsx";
import { Panel } from "../ui/Panel.tsx";
import { useToast } from "../ui/Toasts.tsx";

const editClass =
  "-mx-1.5 flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-hover pointer-coarse:py-2";
const caret = <ChevronDown aria-hidden="true" className="size-3.5 text-fg-3" />;

function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-h-7 grid-cols-[5.5rem_1fr] items-center gap-3 text-sm">
      <dt className="text-fg-3">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

type Props = { incident: IncidentDetail; onResolve: () => void };
export function IncidentAside({ incident, onResolve }: Props) {
  const api = useApi();
  const toast = useToast();
  const { timezone } = usePreferences().preferences;
  const save = (patch: IncidentPatch, message: string) =>
    void api
      .updateIncident(incident.id, patch)
      .then(() => toast(message))
      .catch(() => toast("That could not be saved. Nothing was changed."));
  const end = incident.resolvedAt;

  return (
    <aside aria-label="Incident details" className="space-y-5">
      <Panel title="Details">
        <dl className="space-y-1.5">
          <Property label="Status">
            <Menu
              label={`Status: ${statusLabel[incident.status]}`}
              triggerClass={editClass}
              trigger={
                <>
                  <IncidentStatusTag status={incident.status} />
                  {caret}
                </>
              }
              items={(Object.keys(statusLabel) as IncidentStatus[]).map((status) => ({
                label: statusLabel[status],
                checked: status === incident.status,
                onSelect: () => {
                  if (status === incident.status) return;
                  if (status === "resolved") onResolve();
                  else save({ status }, `Status changed to ${statusLabel[status].toLowerCase()}`);
                },
              }))}
            />
          </Property>
          <Property label="Severity">
            <Menu
              label={`Severity: ${incident.severity ? severityLabel[incident.severity] : NOT_CLASSIFIED}`}
              triggerClass={editClass}
              trigger={
                <>
                  <SeverityTag severity={incident.severity} hint />
                  {caret}
                </>
              }
              items={severities.map((severity) => ({
                label: severityLabel[severity],
                hint: severityHint[severity],
                checked: severity === incident.severity,
                onSelect: () =>
                  save({ severity }, `Severity changed to ${severityLabel[severity]}`),
              }))}
            />
          </Property>
          <Property label="Category">
            {incident.category ? categoryLabel[incident.category] : NOT_CLASSIFIED}
          </Property>
          <Property label="Services">
            <span className="flex flex-wrap gap-1.5 py-1">
              {incident.affectedServices.length
                ? incident.affectedServices.map((name) => <Service key={name} name={name} />)
                : "Unknown"}
            </span>
          </Property>
          <Property label="Created">
            <time>{dateTime(incident.createdAt, timezone)}</time>
          </Property>
          <Property label={end ? "Resolved in" : "Open for"}>
            {end
              ? duration(end - incident.createdAt)
              : ago(incident.createdAt).replace(" ago", "").replace("Just now", "Under a minute")}
          </Property>
        </dl>
      </Panel>
      <Panel title="Related incidents">
        {incident.related.length ? (
          <ul className="-mx-2 -mb-1">
            {incident.related.map((other) => (
              <li key={other.id}>
                <Link
                  to={`/incidents/${other.id}`}
                  className="block rounded-md px-2 py-2 hover:bg-hover"
                >
                  <span className="block text-sm font-medium">{other.title}</span>
                  <span className="text-xs text-fg-3">
                    {other.ref}, {statusLabel[other.status].toLowerCase()}, {ago(other.createdAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-fg-3">No similar incident in this workspace.</p>
        )}
      </Panel>
    </aside>
  );
}
