import { parseStructured } from "./parse.ts";
import {
  buildMessages,
  type Evidence,
  MODEL,
  type StructuredTask,
  toResponseFormat,
} from "./tasks.ts";

/** What happened in one request to the model. It never holds the prompt or the reply. */
export type AiCall = {
  task: string;
  model: string;
  promptVersion: string;
  outcome: "ok" | "repaired" | "failed";
  errorCode: string | null;
  promptTokens: number | null;
  completionTokens: number | null;
  latencyMs: number;
};
export type AiErrorCode = "ai_limit_reached" | "ai_invalid_output" | "internal_error";
export type TaskResult<T> = { ok: true; value: T } | { ok: false; code: AiErrorCode };

/** Worth trying again later. Everything that will fail the same way is returned, not thrown. */
export class AiUnavailableError extends Error {
  override name = "AiUnavailableError";
}

// Workers AI puts its code at the start of the message, as in "4006: you have used up…".
// See test/fixtures/workers-ai/errors.json.
const codeOf = (error: unknown) =>
  /^(\d{4}):/.exec(error instanceof Error ? error.message : String(error))?.[1] ?? null;
const LIMIT_REACHED = new Set(["4006", "3036"]);
// Mistakes in the request itself. An unknown code is retried instead.
const BAD_REQUEST = new Set(["5004", "5006", "5007", "5021", "5023", "5024", "5025", "8007"]);

const property = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined;
const count = (value: unknown) => (typeof value === "number" ? value : null);

/** JSON Mode returns the parsed object, or the text when the reply was cut off. */
function wasCutOff(result: unknown): boolean {
  const choices = property(result, "choices");
  return Array.isArray(choices) && property(choices[0], "finish_reason") === "length";
}

/** The one method used from the Workers AI binding. */
export type ModelRunner = { run(model: typeof MODEL, input: ModelInput): Promise<unknown> };
type ModelInput = {
  messages: ReturnType<typeof buildMessages>;
  response_format: ReturnType<typeof toResponseFormat>;
  max_tokens: number;
  temperature: number;
};

/**
 * Asks the model for one stage. An unusable reply is asked for once more with the same request,
 * as in the Phase 1 evaluation. `record` is called for every request, because each one is billed.
 */
export async function runTask<T>(
  ai: ModelRunner,
  task: StructuredTask<T>,
  evidence: readonly Evidence[],
  previous: unknown,
  record: (call: AiCall) => Promise<void>,
): Promise<TaskResult<T>> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const started = Date.now();
    const report = (outcome: AiCall["outcome"], errorCode: string | null, result?: unknown) => {
      const usage = property(result, "usage");
      return record({
        task: task.key,
        model: MODEL,
        promptVersion: task.version,
        outcome,
        errorCode,
        promptTokens: count(property(usage, "prompt_tokens")),
        completionTokens: count(property(usage, "completion_tokens")),
        latencyMs: Date.now() - started,
      });
    };

    let result: unknown;
    try {
      result = await ai.run(MODEL, {
        messages: buildMessages(task, evidence, previous),
        max_tokens: task.maxTokens,
        temperature: 0.2,
        response_format: toResponseFormat(task.schema),
      });
    } catch (error) {
      const code = codeOf(error);
      await report("failed", code ?? "unknown");
      if (code && LIMIT_REACHED.has(code)) return { ok: false, code: "ai_limit_reached" };
      if (code && BAD_REQUEST.has(code)) return { ok: false, code: "internal_error" };
      throw new AiUnavailableError(`Workers AI failed with ${code ?? "an unknown error"}.`);
    }

    const parsed = parseStructured(task.schema, result);
    if (parsed.ok && !wasCutOff(result)) {
      await report(attempt === 1 ? "ok" : "repaired", null, result);
      return { ok: true, value: parsed.value };
    }
    await report("failed", parsed.ok ? "cut_off" : parsed.reason, result);
  }
  return { ok: false, code: "ai_invalid_output" };
}
