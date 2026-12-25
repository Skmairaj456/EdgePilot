import { z } from "zod";
import {
  classificationSchema,
  contextSchema,
  reportSchema,
  resolutionSchema,
  rootCauseSchema,
  stepKeys,
} from "./stages.ts";

// Requests and responses for conversations, incidents, runs, the dashboard, and notifications.
// Times are Unix milliseconds.

export const severitySchema = classificationSchema.shape.severity;
export const categorySchema = classificationSchema.shape.category;
export const incidentStatusSchema = z.enum(["open", "investigating", "mitigated", "resolved"]);
export const runStatusSchema = z.enum([
  "queued",
  "running",
  "waiting_for_input",
  "completed",
  "failed",
  "cancelled",
]);
const time = z.number();

const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), total: z.number() });
export type Page<T> = { items: T[]; total: number };

// Query values arrive as text. A repeated key arrives as a list.
const listOf = <T extends z.ZodType<string>>(item: T) =>
  z.union([z.array(item).max(10), item.transform((value) => [value])]).default([]);
const paging = (size: number) => ({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(size),
});
const id = z.string().min(1).max(60);
const search = z.string().max(100).default("");

// Incidents

export const incidentSchema = z.object({
  id: z.string(),
  /** Shown as INC-1045. */
  number: z.number(),
  workspaceId: z.string(),
  /** Null once the conversation was deleted. */
  conversationId: z.string().nullable(),
  title: z.string(),
  description: z.string(),
  status: incidentStatusSchema,
  /** Null until the incident is classified. */
  severity: severitySchema.nullable(),
  category: categorySchema.nullable(),
  affectedServices: z.array(z.string()),
  resolutionNote: z.string().nullable(),
  createdAt: time,
  updatedAt: time,
  resolvedAt: time.nullable(),
});
export type Incident = z.infer<typeof incidentSchema>;

export const incidentQuerySchema = z.strictObject({
  workspaceId: id,
  q: search,
  severity: listOf(severitySchema),
  status: listOf(incidentStatusSchema),
  sort: z.enum(["newest", "oldest", "severity", "updated"]).default("newest"),
  ...paging(10),
});
export type IncidentQuery = z.output<typeof incidentQuerySchema>;
export const incidentPageSchema = pageOf(incidentSchema);

export const updateIncidentSchema = z
  .strictObject({
    status: incidentStatusSchema,
    severity: severitySchema,
    /** Only for a resolved incident. An empty note removes it. */
    resolutionNote: z.string().trim().max(2_000),
  })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, "Send at least one change");
export type UpdateIncident = z.infer<typeof updateIncidentSchema>;

export const evidenceSchema = z.object({
  label: z.string(),
  source: z.enum(["user_report", "log_excerpt", "clarification", "past_incident", "preference"]),
  /** Set for past incidents. */
  sourceIncidentId: z.string().nullable(),
  content: z.string(),
  /** The text was deleted together with the conversation it came from. */
  removed: z.boolean(),
});
export type EvidenceItem = z.infer<typeof evidenceSchema>;

// Runs

const stepSummary = {
  status: z.enum(["pending", "running", "completed", "failed"]),
  attempt: z.number(),
  summary: z.string().nullable(),
  startedAt: time.nullable(),
  finishedAt: time.nullable(),
};
const stepSummarySchema = z.object({ key: z.enum(stepKeys), ...stepSummary });
export type StepSummary = z.infer<typeof stepSummarySchema>;

export const runSummarySchema = z.object({
  id: z.string(),
  incidentId: z.string(),
  runNumber: z.number(),
  status: runStatusSchema,
  currentStep: z.enum(stepKeys).nullable(),
  /** Always all five stages, in order, without their outputs. */
  steps: z.array(stepSummarySchema).length(stepKeys.length),
  pendingQuestion: z.string().nullable(),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
  /** From the report, once there is one. */
  summary: z.string().nullable(),
  createdAt: time,
  finishedAt: time.nullable(),
});
export type RunSummary = z.infer<typeof runSummarySchema>;

const stepSchema = z.discriminatedUnion("key", [
  z.object({
    key: z.literal("classification"),
    ...stepSummary,
    output: classificationSchema.nullable(),
  }),
  z.object({ key: z.literal("context"), ...stepSummary, output: contextSchema.nullable() }),
  z.object({ key: z.literal("root_cause"), ...stepSummary, output: rootCauseSchema.nullable() }),
  z.object({ key: z.literal("resolution"), ...stepSummary, output: resolutionSchema.nullable() }),
  z.object({ key: z.literal("report"), ...stepSummary, output: reportSchema.nullable() }),
]);
export type Step = z.infer<typeof stepSchema>;

/** The validated result of each stage. */
export type StepOutputs = {
  classification: z.infer<typeof classificationSchema>;
  context: z.infer<typeof contextSchema>;
  root_cause: z.infer<typeof rootCauseSchema>;
  resolution: z.infer<typeof resolutionSchema>;
  report: z.infer<typeof reportSchema>;
};

export const runSchema = runSummarySchema.extend({
  steps: z.array(stepSchema).length(stepKeys.length),
  incident: incidentSchema,
  /** What Cloudflare reports. Set only when an active run has not changed for a minute. */
  execution: z.object({ status: z.string(), checkedAt: time }).nullable(),
});
export type Run = z.infer<typeof runSchema>;

export const runQuerySchema = z.strictObject({
  workspaceId: id,
  q: search,
  status: listOf(runStatusSchema),
  severity: listOf(severitySchema),
  since: z.coerce.number().int().min(0).default(0),
  ...paging(20),
});
export type RunQuery = z.output<typeof runQuerySchema>;
export const runWithIncidentSchema = runSummarySchema.extend({ incident: incidentSchema });
export type RunWithIncident = z.infer<typeof runWithIncidentSchema>;
export const runPageSchema = pageOf(runWithIncidentSchema);

export const incidentDetailSchema = incidentSchema.extend({
  evidence: z.array(evidenceSchema),
  investigations: z.array(runSummarySchema),
  related: z.array(incidentSchema),
});
export type IncidentDetail = z.infer<typeof incidentDetailSchema>;

// Conversations

export const messageSchema = z.object({
  id: z.string(),
  /** Position in the conversation. */
  seq: z.number(),
  role: z.enum(["user", "assistant"]),
  kind: z.enum(["text", "investigation", "clarification", "error"]),
  content: z.string(),
  incidentId: z.string().nullable(),
  investigationId: z.string().nullable(),
  createdAt: time,
});
export type Message = z.infer<typeof messageSchema>;
export const messagePageSchema = z.object({ items: z.array(messageSchema), hasMore: z.boolean() });
export type MessagePage = z.infer<typeof messagePageSchema>;
export const messageQuerySchema = z.strictObject({
  before: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const conversationSummarySchema = z.object({
  id: z.string(),
  workspaceId: z.string(),
  title: z.string(),
  updatedAt: time,
});
export type ConversationSummary = z.infer<typeof conversationSummarySchema>;
export const conversationPageSchema = pageOf(conversationSummarySchema);
export const conversationQuerySchema = z.strictObject({
  workspaceId: id.optional(),
  ...paging(50),
});
export const createConversationSchema = z.strictObject({
  workspaceId: id,
  title: z.string().trim().min(1).max(80),
});
/** The latest messages, oldest first. */
export const conversationSchema = conversationSummarySchema.extend({
  messages: z.array(messageSchema),
  hasMore: z.boolean(),
});
export type Conversation = z.infer<typeof conversationSchema>;

export const sendMessageSchema = z.strictObject({
  /** Chosen by the client. Sending it again returns the first result instead of a second message. */
  clientMessageId: z.uuid(),
  content: z.string().trim().min(1).max(20_000),
});
/** What a message did. Fixed rules decide this, from the state of the conversation. */
export const sendResultSchema = z.enum([
  /** The first report. A run has started. */
  "investigation_started",
  /** It answered the question that a run was waiting for. */
  "answer_accepted",
  /** It was added to the evidence, for the next run. */
  "evidence_added",
  /** Too short to investigate. The assistant asked for more. */
  "details_needed",
]);
export type SendResult = z.infer<typeof sendResultSchema>;
export const sentMessageSchema = z.object({
  message: messageSchema,
  result: sendResultSchema,
  investigationId: z.string().nullable(),
});
export type SentMessage = z.infer<typeof sentMessageSchema>;

export const answerSchema = z.strictObject({ answer: z.string().trim().min(1).max(5_000) });

// Dashboard

export const overviewQuerySchema = z.strictObject({
  workspaceId: id,
  range: z.enum(["14d", "8w"]).default("14d"),
});
const metric = z.object({ value: z.number().nullable(), previous: z.number().nullable() });
export const overviewSchema = z.object({
  activeIncidents: metric,
  resolvedIncidents: metric,
  averageResolutionMs: metric,
  successRate: metric,
  volume: z.array(z.object({ start: time, end: time, count: z.number() })),
  bySeverity: z.array(z.object({ severity: severitySchema, count: z.number() })),
  byCategory: z.array(z.object({ category: categorySchema, count: z.number() })),
  steps: z.object({ completed: z.number(), failed: z.number(), running: z.number() }),
});
export type Overview = z.infer<typeof overviewSchema>;

/** What EdgePilot observed in the last hour. This is not Cloudflare's own service status. */
export const statusSchema = z.object({
  items: z.array(
    z.object({
      id: z.enum(["database", "ai", "workflow"]),
      status: z.enum(["operational", "degraded", "down", "unknown"]),
      detail: z.string(),
    }),
  ),
  checkedAt: time,
});
export type Status = z.infer<typeof statusSchema>;

export const notificationSchema = z.object({
  id: z.string(),
  kind: z.enum(["severe", "needsInput", "failed", "reportReady"]),
  title: z.string(),
  detail: z.string(),
  href: z.string(),
  at: time,
  read: z.boolean(),
});
export type Notification = z.infer<typeof notificationSchema>;
export const notificationListSchema = z.object({ items: z.array(notificationSchema) });
/** The time of the newest item on screen, so that anything newer stays unread. */
export const readNotificationsSchema = z.strictObject({ before: z.number().int().min(0) });

// Live updates

/** Sent over the WebSocket. It says what changed, and the client then reloads it from the API. */
export const liveEventSchema = z.object({
  type: z.literal("changed"),
  runId: z.string(),
  incidentId: z.string(),
});
export type LiveEvent = z.infer<typeof liveEventSchema>;
/** The WebSocket close code when the sign-in has ended. */
export const SESSION_EXPIRED = 4401;
