import { z } from "zod";

export const errorCodes = [
  "validation_failed",
  "unauthenticated",
  "origin_not_allowed",
  "not_found",
  "name_taken",
  "workspace_limit_reached",
  "investigation_active",
  "investigation_finished",
  "not_waiting_for_input",
  "daily_limit_reached",
  "upgrade_required",
  "payload_too_large",
  "unsupported_media_type",
  "rate_limited",
  "internal_error",
] as const;

export const errorResponseSchema = z.object({
  error: z.object({
    code: z.enum(errorCodes),
    message: z.string(),
    requestId: z.string(),
    fields: z.record(z.string(), z.string()).optional(),
  }),
});
export type ErrorCode = (typeof errorCodes)[number];
export type ErrorResponse = z.infer<typeof errorResponseSchema>;

export const healthResponseSchema = z.object({ status: z.literal("ok") });
export type HealthResponse = z.infer<typeof healthResponseSchema>;

function isTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Settings that affect investigations. Appearance settings stay in the browser. */
export const preferencesSchema = z.strictObject({
  responseDetail: z.enum(["brief", "standard", "detailed"]),
  timezone: z.string().max(60).refine(isTimeZone, "Unknown time zone"),
  techStack: z.array(z.string().trim().min(1).max(40)).max(30),
  customContext: z.string().trim().max(2_000),
  askClarifications: z.boolean(),
  usePastIncidents: z.boolean(),
});
export type Preferences = z.infer<typeof preferencesSchema>;
export const updatePreferencesSchema = preferencesSchema.partial();
export type UpdatePreferences = z.infer<typeof updatePreferencesSchema>;

export const userSchema = z.object({
  email: z.string(),
  displayName: z.string(),
  jobTitle: z.string(),
  preferences: preferencesSchema,
});
export type User = z.infer<typeof userSchema>;
export const updateUserSchema = z
  .strictObject({
    displayName: z.string().trim().min(1).max(60),
    jobTitle: z.string().trim().max(60),
  })
  .partial();
export type UpdateUser = z.infer<typeof updateUserSchema>;

export const workspaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  incidents: z.number(),
  /** Incidents that are not resolved. */
  active: z.number(),
});
export type Workspace = z.infer<typeof workspaceSchema>;
export const workspaceListSchema = z.object({ items: z.array(workspaceSchema) });
export const createWorkspaceSchema = z.strictObject({ name: z.string().trim().min(1).max(60) });
