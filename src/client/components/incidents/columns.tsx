import type { Incident } from "../../api/types.ts";
import { ago, statusLabel } from "../../lib/format.ts";
import type { Column } from "../ui/DataTable.tsx";
import { IncidentStatusTag, Service, SeverityTag } from "../ui/Indicators.tsx";

export const incidentColumns: Column<Incident>[] = [
  {
    header: "ID",
    from: "sm",
    cell: (i) => <span className="font-mono text-xs text-fg-3">{i.ref}</span>,
  },
  {
    header: "Incident",
    grow: true,
    cell: (i) => (
      <>
        <span className="block truncate font-medium">{i.title}</span>
        <span className="block truncate text-xs text-fg-3 md:hidden">
          {statusLabel[i.status]}
          <span className="sm:hidden">
            , {i.ref}, {ago(i.createdAt).toLowerCase()}
          </span>
        </span>
      </>
    ),
  },
  { header: "Severity", cell: (i) => <SeverityTag severity={i.severity} /> },
  { header: "Status", from: "md", cell: (i) => <IncidentStatusTag status={i.status} /> },
  {
    header: "Service",
    from: "lg",
    cell: (i) => (
      <span className="flex items-center gap-1.5">
        {i.affectedServices[0] ? (
          <Service name={i.affectedServices[0]} />
        ) : (
          <span className="text-fg-3">Unknown</span>
        )}
        {i.affectedServices.length > 1 && (
          <span className="text-xs text-fg-3">+{i.affectedServices.length - 1}</span>
        )}
      </span>
    ),
  },
  {
    header: "Created",
    from: "sm",
    align: "right",
    cell: (i) => <span className="text-fg-3">{ago(i.createdAt)}</span>,
  },
];
export const incidentLink = {
  rowKey: (i: Incident) => i.id,
  href: (i: Incident) => `/incidents/${i.id}`,
  linkText: (i: Incident) => `${i.ref}: ${i.title}`,
};
