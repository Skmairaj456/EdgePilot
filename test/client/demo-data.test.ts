import { describe, expect, it } from "vitest";
import { createDemoApi } from "../../src/client/api/demo.ts";
import { buildRecords } from "../../src/client/demo/build.ts";
import { buildConversations } from "../../src/client/demo/conversations.ts";
import { samplePrompts } from "../../src/client/lib/sample-prompts.ts";
import {
  classificationSchema,
  contextSchema,
  reportSchema,
  resolutionSchema,
  rootCauseSchema,
  stepKeys,
} from "../../src/shared/stages.ts";

const NOW = Date.UTC(2026, 11, 16, 12);
const records = buildRecords(NOW);
const schemas = {
  classification: classificationSchema,
  context: contextSchema,
  root_cause: rootCauseSchema,
  resolution: resolutionSchema,
  report: reportSchema,
};

describe("demo records", () => {
  it.each(records.map((r) => [r.incident.id, r] as const))(
    "%s follows the real stage schemas and cites evidence that exists",
    (_, { incident, evidence, investigations }) => {
      const labels = evidence.map((e) => e.label);
      for (const run of investigations) {
        expect(run.steps.map((s) => s.key)).toEqual([...stepKeys]);
        for (const step of run.steps) {
          expect(step.output !== null).toBe(step.status === "completed");
          if (!step.output) continue;
          expect(schemas[step.key].safeParse(step.output).error).toBeUndefined();
          const cited =
            step.key === "context"
              ? step.output.knownFacts.flatMap((f) => f.evidence)
              : step.key === "root_cause"
                ? step.output.hypotheses.flatMap((h) => h.evidence)
                : [];
          expect(labels).toEqual(expect.arrayContaining(cited));
        }
      }
      expect(incident.createdAt).toBeLessThanOrEqual(NOW);
      expect(incident.resolvedAt !== null).toBe(incident.status === "resolved");
    },
  );

  it("links every conversation and sample prompt to an incident that exists", () => {
    const ids = records.map((r) => r.incident.id);
    const linked = [
      ...buildConversations(NOW).flatMap((c) => c.messages.map((m) => m.incidentId)),
      ...samplePrompts.map((s) => s.incidentId),
    ].filter((id) => id !== null);
    expect(ids).toEqual(expect.arrayContaining(linked));
  });
});

describe("demo replies", () => {
  it("never presents a reply to free text as an AI answer", async () => {
    const api = createDemoApi(NOW, 0);
    const { id } = await api.createConversation("platform", "Test");
    await api.sendMessage(id, "The database is slow");
    const reply = (await api.getConversation(id)).messages.at(-1)!;
    expect(reply.content).toContain("not sent to an AI model");
    expect(reply.incidentId).toBeNull();
  });

  it("labels a prepared result as a sample", async () => {
    const api = createDemoApi(NOW, 0);
    const { id } = await api.createConversation("platform", "Test");
    await api.sendMessage(id, samplePrompts[0]!.prompt);
    const reply = (await api.getConversation(id)).messages.at(-1)!;
    expect(reply.content).toMatch(/Sample result.*No AI model was called/);
    expect(reply.incidentId).toBe(samplePrompts[0]!.incidentId);
  });
});
