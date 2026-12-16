import { env } from "cloudflare:workers";
import { afterAll, describe, expect, inject, it } from "vitest";
import { parseStructured } from "../../src/worker/ai/parse.ts";
import {
  buildMessages,
  type Evidence,
  MODEL,
  type StructuredTask,
  tasks,
  toResponseFormat,
} from "../../src/worker/ai/tasks.ts";
import { incidents } from "./incidents.ts";

// Phase 1 decision gate: at least 80% of samples must pass every stage. A failed stage gets one
// second attempt, which stands in for the repair call that Phase 3 adds.

type Usage = { prompt_tokens?: number; completion_tokens?: number; neurons?: number };
type Row = {
  incident: string;
  stage: string;
  attempt: number;
  result: string;
  ms: number;
  input: number;
  output: number;
  neurons: number;
};

const selected = incidents.slice(0, inject("incidentLimit"));
const rows: Row[] = [];
const completed = new Set<string>();

async function runStage<T>(
  name: string,
  task: StructuredTask<T>,
  evidence: Evidence[],
  previous?: unknown,
): Promise<T> {
  let failure = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const started = Date.now();
    const result: unknown = await env.AI.run(MODEL, {
      messages: buildMessages(task, evidence, previous),
      max_tokens: task.maxTokens,
      temperature: 0.2,
      response_format: toResponseFormat(task.schema),
    }).catch((error: unknown) => {
      // The thrown shape is undocumented, so record it in full. Samples hold no private data.
      const own = error instanceof Error ? Object.getOwnPropertyNames(error) : [];
      console.error("AI error", { text: String(error), properties: own });
      throw error;
    });
    const parsed = parseStructured(task.schema, result);
    const usage = (result as { usage?: Usage }).usage;
    rows.push({
      incident: name,
      stage: task.key,
      attempt,
      result: parsed.ok ? "ok" : parsed.reason,
      ms: Date.now() - started,
      input: usage?.prompt_tokens ?? 0,
      output: usage?.completion_tokens ?? 0,
      neurons: usage?.neurons ?? 0,
    });
    if (parsed.ok) return parsed.value;
    failure = `${parsed.reason}: ${parsed.detail}`;
    console.warn(`${name} / ${task.key}: ${failure}`);
    console.log(
      `REJECTED ${JSON.stringify({ incident: name, stage: task.key, attempt, failure, result })}`,
    );
  }
  throw new Error(`${task.key} failed twice. ${failure}`);
}

describe("live investigation stages", () => {
  it.each(selected)("$name", async ({ name, evidence, expected }) => {
    const classification = await runStage(name, tasks.classification, evidence);
    const context = await runStage(name, tasks.context, evidence, { classification });
    const rootCause = await runStage(name, tasks.rootCause, evidence, { classification, context });
    const resolution = await runStage(name, tasks.resolution, evidence, { rootCause });
    const report = await runStage(name, tasks.report, evidence, { rootCause, resolution });
    completed.add(name);

    const diagnosis = JSON.stringify(rootCause).toLowerCase();
    const labels = new Set(evidence.map((item) => item.label));
    const cited = rootCause.hypotheses.flatMap((hypothesis) => hypothesis.evidence);
    console.log(
      JSON.stringify(
        {
          incident: name,
          severity: classification.severity,
          mentionsExpectedCause: expected.some((term) => diagnosis.includes(term)),
          unknownCitations: cited.filter((label) => !labels.has(label)),
          classification,
          context,
          rootCause,
          resolution,
          report,
        },
        null,
        2,
      ),
    );
  });

  it("streams plain text", async () => {
    const stream = await env.AI.run(MODEL, {
      messages: [
        { role: "user", content: "Reply with one short sentence about incident reviews." },
      ],
      max_tokens: 60,
      stream: true,
    });
    const raw = await new Response(stream).text();
    console.log("Raw stream:\n" + raw.slice(0, 1500));
    expect(raw).toContain("data:");
  });

  afterAll(() => {
    const neurons = rows.reduce((sum, row) => sum + row.neurons, 0);
    for (const row of rows) console.log("STAGE " + JSON.stringify(row));
    console.log(
      `Passed every stage: ${completed.size}/${selected.length}. Neurons reported: ${Math.round(neurons)}`,
    );
    expect(completed.size / selected.length).toBeGreaterThanOrEqual(0.8);
  });
});
