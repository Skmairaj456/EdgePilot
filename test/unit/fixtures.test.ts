import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { reportSchema } from "../../src/shared/stages.ts";
import { parseStructured } from "../../src/worker/ai/parse.ts";

// These record how the live service behaves, so later code can be tested against real output.
const read = (name: string) =>
  readFileSync(new URL(`../fixtures/workers-ai/${name}`, import.meta.url), "utf8");

type CutOff = { response: unknown; choices: { finish_reason: string }[] };
type CapturedError = { name: string; message: string; ownProperties: string[] };

describe("Workers AI fixtures", () => {
  it("a reply cut off by max_tokens is text, not an object, and fails validation", () => {
    const reply = JSON.parse(read("json-cut-off.json")) as CutOff;
    expect(typeof reply.response).toBe("string");
    expect(reply.choices[0]?.finish_reason).toBe("length");
    expect(parseStructured(reportSchema, reply)).toMatchObject({
      ok: false,
      reason: "invalid_json",
    });
  });

  it("errors carry their code only at the start of the message", () => {
    const errors = JSON.parse(read("errors.json")) as CapturedError[];
    const service = errors.filter((error) => error.name === "AiError");
    expect(service.length).toBeGreaterThan(0);
    for (const error of service) {
      expect(error.message).toMatch(/^\d{4}: /);
      expect(error.ownProperties).not.toContain("code");
    }
  });

  it("a stream is server-sent events that end with total usage and [DONE]", () => {
    const events = read("chat-stream.txt")
      .trim()
      .split(/\r?\n\r?\n/);
    expect(events.at(-1)).toBe("data: [DONE]");
    const chunks = events
      .slice(0, -1)
      .map(
        (event) => JSON.parse(event.replace(/^data: /, "")) as { response?: string; usage: object },
      );
    const text = chunks.map((chunk) => chunk.response ?? "").join("");
    expect(text).toMatch(/^Incident reviews .*\.$/);
    expect(chunks.at(-1)?.usage).toMatchObject({ prompt_tokens: 44, completion_tokens: 21 });
  });
});
