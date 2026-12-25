import type { StepKey } from "../../shared/stages.ts";
import type {
  Category,
  IncidentStatus,
  InvestigationStatus,
  Level,
  Severity,
  StepStatus,
} from "../api/types.ts";

export const severityLabel: Record<Severity, string> = {
  sev1: "Sev 1",
  sev2: "Sev 2",
  sev3: "Sev 3",
  sev4: "Sev 4",
};
export const severityHint: Record<Severity, string> = {
  sev1: "Critical",
  sev2: "Major",
  sev3: "Minor",
  sev4: "Low",
};
export const statusLabel: Record<IncidentStatus, string> = {
  open: "Open",
  investigating: "Investigating",
  mitigated: "Mitigated",
  resolved: "Resolved",
};
export const runStatusLabel: Record<InvestigationStatus, string> = {
  queued: "Queued",
  running: "Running",
  waiting_for_input: "Waiting for input",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};
export const stepStatusLabel: Record<StepStatus, string> = {
  pending: "Not started",
  running: "In progress",
  completed: "Completed",
  failed: "Failed",
};
export const stageLabel: Record<StepKey, string> = {
  classification: "Incident classification",
  context: "Context findings",
  root_cause: "Root cause analysis",
  resolution: "Resolution plan",
  report: "Final report",
};
export const stageShort: Record<StepKey, string> = {
  classification: "Classification",
  context: "Context",
  root_cause: "Root cause",
  resolution: "Resolution",
  report: "Report",
};
export const categoryLabel: Record<Category, string> = {
  availability: "Availability",
  performance: "Performance",
  data: "Data",
  security: "Security",
  deployment: "Deployment",
  dependency: "Dependency",
  other: "Other",
};
export const NOT_CLASSIFIED = "Not classified";
export const levelLabel: Record<Level, string> = { low: "Low", medium: "Medium", high: "High" };
export const phaseLabel = {
  immediate: "Immediate",
  short_term: "Short term",
  preventive: "Preventive",
} as const;

export function duration(ms: number): string {
  const seconds = Math.round(ms / 1_000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return seconds % 60 ? `${minutes}m ${seconds % 60}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  return hours % 24 ? `${days}d ${hours % 24}h` : `${days}d`;
}

export function ago(time: number, now = Date.now()): string {
  const minutes = Math.floor((now - time) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / (60 * 24))}d ago`;
}

export const dateTime = (time: number, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
    timeZoneName: "short",
  }).format(time);

export const shortDate = (time: number) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(time);

export const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
