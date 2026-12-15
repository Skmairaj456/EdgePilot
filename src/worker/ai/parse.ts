import type { z } from "zod";

export type ParseResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: "missing_response" | "invalid_json" | "schema_mismatch"; detail: string };

// The documentation shows `response` as an object in JSON Mode, while the published types say it
// is a string. Both are accepted.
export function parseStructured<T>(schema: z.ZodType<T>, result: unknown): ParseResult<T> {
  const response =
    typeof result === "object" && result !== null && "response" in result
      ? result.response
      : undefined;
  if (response === undefined || response === null) {
    return { ok: false, reason: "missing_response", detail: "The model returned no response." };
  }

  let candidate: unknown = response;
  if (typeof response === "string") {
    try {
      candidate = JSON.parse(response);
    } catch {
      return { ok: false, reason: "invalid_json", detail: "The response was not valid JSON." };
    }
  }

  const parsed = schema.safeParse(candidate);
  if (parsed.success) return { ok: true, value: parsed.data };
  const detail = parsed.error.issues
    .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("; ");
  return { ok: false, reason: "schema_mismatch", detail };
}
