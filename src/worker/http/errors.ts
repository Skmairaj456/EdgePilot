import type { z } from "zod";
import type { ErrorCode } from "../../shared/api.ts";

const statuses = {
  validation_failed: 400,
  unauthenticated: 401,
  origin_not_allowed: 403,
  not_found: 404,
  name_taken: 409,
  workspace_limit_reached: 409,
  investigation_active: 409,
  investigation_finished: 409,
  not_waiting_for_input: 409,
  daily_limit_reached: 429,
  upgrade_required: 426,
  payload_too_large: 413,
  unsupported_media_type: 415,
  rate_limited: 429,
  internal_error: 500,
} as const satisfies Record<ErrorCode, number>;

/** An expected failure. Its message is shown to the user, so it must not repeat their input. */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly fields: Record<string, string> | undefined;
  constructor(code: ErrorCode, message: string, fields?: Record<string, string>) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.fields = fields;
  }
  get status() {
    return statuses[this.code];
  }
}

export function validationError(error: z.ZodError): ApiError {
  const fields = Object.fromEntries(
    error.issues.map(({ code, path, message }) => [
      path.join(".") || "body",
      // Zod's own message repeats the name that was sent.
      code === "unrecognized_keys" ? "Contains an unknown field" : message,
    ]),
  );
  return new ApiError("validation_failed", "Some of the values sent are not valid.", fields);
}
