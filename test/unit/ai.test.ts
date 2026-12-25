import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkCitations, fitEvidence, splitMessage } from "../../src/worker/ai/evidence.ts";
import { type AiCall, AiUnavailableError, runTask } from "../../src/worker/ai/run-task.ts";
import { tasks } from "../../src/worker/ai/tasks.ts";
import { canInvestigate, decide } from "../../src/worker/rules.ts";

const fixture = (name: string) =>
  readFileSync(new URL(`../fixtures/workers-ai/${name}`, import.meta.url), "utf8");
const errors = JSON.parse(fixture("errors.json")) as {
  cause: string;
  name: string;
  message: string;
}[];
const report = {
  executiveSummary: "Checkout failed.",
  impact: "Payments failed.",
  openQuestions: [],
};

async function ask(...replies: unknown[]) {
  const calls: AiCall[] = [];
  const requests: unknown[] = [];
  const run = (_model: string, input: unknown) => {
    requests.push(input);
    const reply = replies.shift();
    return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
  };
  const result = await runTask(
    { run },
    tasks.report,
    [{ label: "E1", content: "x" }],
    undefined,
    (call) => Promise.resolve(void calls.push(call)),
  ).catch((error: unknown) => error);
  return { result, calls, requests };
}
const failure = ({ name, message }: { name: string; message: string }) =>
  Object.assign(new Error(message), { name });

describe("calling the model", () => {
  it("returns a valid reply and records its cost, but not its text", async () => {
    const usage = { prompt_tokens: 340, completion_tokens: 25 };
    const { result, calls, requests } = await ask({ response: report, usage });
    expect(result).toEqual({ ok: true, value: report });
    expect(calls).toMatchObject([{ outcome: "ok", promptTokens: 340, completionTokens: 25 }]);
    expect(JSON.stringify(calls)).not.toContain("Checkout");
    expect(requests).toMatchObject([{ temperature: 0.2, max_tokens: tasks.report.maxTokens }]);
  });

  it("asks once more after an unusable reply, then gives up", async () => {
    const repaired = await ask({ response: "{" }, { response: report });
    expect(repaired.result).toMatchObject({ ok: true });
    expect(repaired.calls.map((c) => c.outcome)).toEqual(["failed", "repaired"]);
    const failed = await ask({ response: "{" }, { response: {} });
    expect(failed.result).toEqual({ ok: false, code: "ai_invalid_output" });
    expect(failed.calls.map((c) => c.errorCode)).toEqual(["invalid_json", "schema_mismatch"]);
  });

  it("rejects the recorded cut-off reply, and one that is cut off but still valid", async () => {
    const real = JSON.parse(fixture("json-cut-off.json")) as object;
    expect((await ask(real, real)).result).toEqual({ ok: false, code: "ai_invalid_output" });
    const cut = { response: report, choices: [{ finish_reason: "length" }] };
    expect((await ask(cut, cut)).calls.map((c) => c.errorCode)).toEqual(["cut_off", "cut_off"]);
  });

  it.each(errors.map((error) => [error.cause, error] as const))(
    "handles the recorded error: %s",
    async (cause, error) => {
      const { result, calls } = await ask(failure(error));
      expect(calls).toHaveLength(1);
      if (cause.includes("allocation")) {
        expect(result).toEqual({ ok: false, code: "ai_limit_reached" });
      } else if (error.name === "TimeoutError") {
        expect(result).toBeInstanceOf(AiUnavailableError);
      } else {
        // A mistake in the request fails the same way every time, so it must not be retried.
        expect(result).toEqual({ ok: false, code: "internal_error" });
      }
    },
  );

  it("retries an unknown error later", async () => {
    const { result } = await ask(new Error("9999: new problem"));
    expect(result).toBeInstanceOf(AiUnavailableError);
  });
});

describe("splitting a message into evidence", () => {
  it("separates logs from the description", () => {
    const parts = splitMessage(
      [
        "Checkout is failing.",
        "2026-12-15T14:06:11Z ERROR checkout timed out",
        "    at Pool.acquire (pool.js:10)",
        "It started after the release.",
        "```",
        "any text in a fence",
        "```",
      ].join("\n"),
    );
    expect(parts.map((p) => p.source)).toEqual([
      "user_report",
      "log_excerpt",
      "user_report",
      "log_excerpt",
    ]);
    expect(parts[1]!.content).toContain("Pool.acquire");
    expect(parts[3]!.content).toBe("any text in a fence");
  });

  it("keeps every line, and does not take prose for a log", () => {
    const text = "Errors at 14:05.\nInfo from the team: all users.\n\nERRORS everywhere";
    expect(splitMessage(text)).toEqual([{ source: "user_report", content: text }]);
    expect(splitMessage("```\nnever closed")).toHaveLength(1);
    expect(splitMessage("  \n ")).toEqual([]);
  });
});

describe("fitting evidence into a request", () => {
  it("keeps short items whole, and the ends and error lines of long ones", () => {
    const line = "2026-12-15T14:06:11Z INFO request handled normally";
    const lines = Array.from({ length: 1000 }, () => line);
    lines[0] = "FIRST";
    lines[500] = "14:07:00 ERROR pool exhausted";
    lines[999] = "LAST";
    const short = { label: "E1", content: "Checkout is down" };
    const [a, b] = fitEvidence([short, { label: "E2", content: lines.join("\n") }], 5_000);
    expect(a).toEqual(short);
    expect(b!.content.length).toBeLessThanOrEqual(5_000);
    for (const kept of ["FIRST", "pool exhausted", "LAST", "text removed by EdgePilot"]) {
      expect(b!.content).toContain(kept);
    }
  });

  it("stays within the limit for many long items", () => {
    const items = Array.from({ length: 30 }, (_, i) => ({
      label: `E${i}`,
      content: "ERROR x\n".repeat(900 + i),
    }));
    const total = fitEvidence(items).reduce((sum, item) => sum + item.content.length, 0);
    expect(total).toBeLessThanOrEqual(24_000);
  });
});

describe("citations", () => {
  const hypothesis = (evidence: string[]) => ({
    cause: "c",
    explanation: "e",
    evidence,
    confidence: "high" as const,
    howToConfirm: "h",
  });

  it("removes unknown labels, and lowers the confidence of a cause without evidence", () => {
    const output = {
      summary: "s",
      hypotheses: [hypothesis(["E1", "[E1]", "E9"]), hypothesis(["E9"])],
    };
    const { hypotheses } = checkCitations("root_cause", output, new Set(["E1"]));
    expect(hypotheses[0]).toMatchObject({ evidence: ["E1"], confidence: "high" });
    expect(hypotheses[1]).toMatchObject({ evidence: [], confidence: "low" });
  });
});

describe("what a message does", () => {
  const long = "Checkout has been failing for all users since 14:05.";
  it.each([
    [false, "none", long, "investigation_started"],
    [false, "none", "14:06:11 ERROR down", "investigation_started"],
    [false, "none", "Checkout is down", "details_needed"],
    [true, "waiting", "yes", "answer_accepted"],
    [true, "active", long, "evidence_added"],
    [true, "none", long, "evidence_added"],
  ] as const)("incident: %s, run: %s, %j gives %s", (hasIncident, run, text, expected) => {
    expect(decide({ hasIncident, run }, text)).toBe(expected);
  });

  it("needs a sentence, not only many characters", () => {
    expect(canInvestigate("a".repeat(100))).toBe(false);
    expect(canInvestigate("a b c d e")).toBe(false);
  });
});
