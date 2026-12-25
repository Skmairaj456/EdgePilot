import type {
  Classification,
  IncidentContext,
  Report,
  Resolution,
  RootCause,
  StepKey,
} from "../../shared/stages.ts";

// What the screens work with. The live client builds these from the contracts in src/shared, and the
// demo client from its sample records.

export type Severity = Classification["severity"];
export type Category = Classification["category"];
export type Level = RootCause["hypotheses"][number]["confidence"];
export type IncidentStatus = "open" | "investigating" | "mitigated" | "resolved";

export type Incident = {
  id: string;
  /** What people see, such as INC-1048. The demo also uses it as the ID. */
  ref: string;
  workspaceId: string;
  title: string;
  description: string;
  status: IncidentStatus;
  /** Null until the incident is classified. */
  severity: Severity | null;
  category: Category | null;
  affectedServices: string[];
  resolutionNote: string | null;
  createdAt: number;
  updatedAt: number;
  resolvedAt: number | null;
};

export type EvidenceItem = {
  label: string;
  source: "user_report" | "log_excerpt" | "clarification" | "past_incident" | "preference";
  content: string;
  /** The text was deleted together with its conversation. */
  removed?: boolean;
  /** Set for earlier incidents. */
  sourceIncidentId?: string | null;
};

export type StepOutputs = {
  classification: Classification;
  context: IncidentContext;
  root_cause: RootCause;
  resolution: Resolution;
  report: Report;
};
export type StepStatus = "pending" | "running" | "completed" | "failed";
export type Step<K extends StepKey = StepKey> = {
  [P in K]: {
    key: P;
    status: StepStatus;
    attempt: number;
    summary: string | null;
    output: StepOutputs[P] | null;
    startedAt: number | null;
    finishedAt: number | null;
  };
}[K];

export type InvestigationStatus =
  "queued" | "running" | "waiting_for_input" | "completed" | "failed" | "cancelled";

export type Investigation = {
  id: string;
  incidentId: string;
  runNumber: number;
  status: InvestigationStatus;
  currentStep: StepKey | null;
  steps: Step[];
  pendingQuestion: string | null;
  error: { code: string; message: string } | null;
  createdAt: number;
  finishedAt: number | null;
  /** What Cloudflare said about a run that has been quiet for a while. */
  execution?: { status: string; checkedAt: number } | null;
};
export type InvestigationWithIncident = Investigation & { incident: Incident };

export type TimelineEvent = { at: number; title: string; detail?: string; tone?: "bad" | "ok" };
export type IncidentDetail = Incident & {
  evidence: EvidenceItem[];
  investigations: Investigation[];
  timeline: TimelineEvent[];
  related: Incident[];
};

export type Message = {
  id: string;
  role: "user" | "assistant";
  kind: "text" | "investigation" | "clarification" | "error";
  content: string;
  /** Shows the incident below the message. */
  incidentId: string | null;
  /** The run that the message announced. */
  investigationId?: string | null;
  createdAt: number;
};
export type ConversationSummary = {
  id: string;
  title: string;
  updatedAt: number;
  /** Set on prepared demo conversations. The real API never sends it. */
  sample?: boolean;
};
export type Conversation = ConversationSummary & { messages: Message[] };

export type Page<T> = { items: T[]; total: number };
export type IncidentSort = "newest" | "oldest" | "severity" | "updated";
export type IncidentQuery = {
  workspaceId: string;
  q?: string;
  severity?: Severity[];
  status?: IncidentStatus[];
  sort?: IncidentSort;
  page?: number;
  pageSize?: number;
};
export type InvestigationQuery = {
  workspaceId: string;
  q?: string;
  status?: InvestigationStatus[];
  severity?: Severity[];
  since?: number;
  pageSize?: number;
};
export type IncidentPatch = {
  status?: IncidentStatus;
  severity?: Severity;
  resolutionNote?: string;
};

export type Workspace = { id: string; name: string; detail: string };
export type Range = "14d" | "8w";
export type Metric = { value: number | null; previous: number | null };
export type Overview = {
  activeIncidents: Metric;
  resolvedIncidents: Metric;
  averageResolutionMs: Metric;
  successRate: Metric;
  volume: { start: number; end: number; count: number }[];
  bySeverity: { severity: Severity; count: number }[];
  byCategory: { category: Category; count: number }[];
  steps: { completed: number; failed: number; running: number };
};
export type Article = {
  slug: string;
  title: string;
  category: "playbook" | "troubleshooting" | "service";
  summary: string;
  services: string[];
  body: string;
  updatedAt: number;
};
export type Notification = {
  id: string;
  kind: "severe" | "needsInput" | "failed" | "reportReady";
  title: string;
  detail: string;
  href: string;
  at: number;
  read: boolean;
};
export type ServiceHealth = {
  id: "ai" | "database" | "workflow";
  name: string;
  detail: string;
  status: "operational" | "degraded" | "down" | "unknown";
};
