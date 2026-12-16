import { env } from "cloudflare:workers";
import { it } from "vitest";
import { parseStructured } from "../../src/worker/ai/parse.ts";
import { buildMessages, MODEL, tasks, toResponseFormat } from "../../src/worker/ai/tasks.ts";

// Measures how the live model handles long logs. The cause appears once, in the middle of routine
// traffic, so a useful answer has to mention the pool or the connections. Uses about 2,000 neurons.

const NEEDLE =
  "2026-12-15T14:06:11.402Z ERROR checkout-api TimeoutError acquiring connection pool=orders size=10 waiting=214";

function log(lines: number): string {
  const services = ["checkout-api", "catalog", "gateway", "auth", "inventory"];
  const routine = Array.from({ length: lines }, (_, i) => {
    const time = new Date(Date.UTC(2026, 11, 15, 13, 50) + i * 2_137).toISOString();
    const id = ((i * 2_654_435_761) >>> 0).toString(16).padStart(8, "0");
    return `${time} INFO ${services[i % 5]} request_id=${id} status=200 duration_ms=${(i * 37) % 180}`;
  });
  routine.splice(Math.floor(lines / 2), 0, NEEDLE);
  return routine.join("\n");
}

type Reply = {
  usage?: { prompt_tokens: number; completion_tokens: number; neurons: number };
  choices?: { finish_reason: string }[];
};

const report = "Checkout started timing out at about 14:05 UTC. The service log is attached.";

it.each([
  { lines: 330, maxTokens: 2_000 }, // About 11,000 tokens, near the planned limit for this stage
  { lines: 640, maxTokens: 2_000 }, // Just fits the 24,000-token window with its reply
  { lines: 690, maxTokens: 2_000 }, // The prompt fits, but not with the full reply
  { lines: 800, maxTokens: 2_000 }, // The prompt alone is too long
])("log with $lines lines", async ({ lines, maxTokens }) => {
  const messages = buildMessages(tasks.rootCause, [
    { label: "E1", content: report },
    { label: "E2", content: log(lines) },
  ]);
  const characters = messages.reduce((sum, message) => sum + message.content.length, 0);
  const started = Date.now();
  const outcome: Record<string, unknown> = { lines, characters, maxTokens };
  try {
    const result: unknown = await env.AI.run(MODEL, {
      messages,
      max_tokens: maxTokens,
      temperature: 0.2,
      response_format: toResponseFormat(tasks.rootCause.schema),
    });
    const { usage, choices } = result as Reply;
    const parsed = parseStructured(tasks.rootCause.schema, result);
    outcome.usage = usage;
    outcome.charactersPerToken = usage && characters / usage.prompt_tokens;
    outcome.finishReason = choices?.[0]?.finish_reason;
    outcome.valid = parsed.ok;
    outcome.foundCause = parsed.ok && /pool|waiting/i.test(JSON.stringify(parsed.value.hypotheses));
    outcome.value = parsed.ok ? parsed.value : parsed;
  } catch (error) {
    outcome.error = String(error);
  }
  console.log(`LIMIT ${JSON.stringify({ ...outcome, ms: Date.now() - started })}`);
});
