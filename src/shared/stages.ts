import { z } from "zod";

// Structured output of each investigation stage. These schemas are sent to the model as JSON
// Schema and used again to validate its reply, so keep them flat and the enums short.
// There is deliberately no field for step-by-step reasoning: only conclusions and evidence.

export const stepKeys = [
  "classification",
  "context",
  "root_cause",
  "resolution",
  "report",
] as const;
export type StepKey = (typeof stepKeys)[number];

const level = z.enum(["low", "medium", "high"]);
// The live model sometimes returned stray punctuation such as ":{" as text. This check is not part of
// the JSON Schema sent to the model, so it is enforced only when validating the reply.
const text = z
  .string()
  .trim()
  // Some list items arrived with a leading comma, such as ", What is the cause?".
  .overwrite((value) => value.replace(/^[,;:\s]+/, ""))
  .min(1)
  .refine((value) => /[\p{L}\p{N}]/u.test(value), "must contain letters or numbers");
const evidenceLabels = z.array(z.string()).describe("Evidence labels such as E1");

export const classificationSchema = z.object({
  title: text.describe("Short incident title"),
  severity: z.enum(["sev1", "sev2", "sev3", "sev4"]),
  category: z.enum([
    "availability",
    "performance",
    "data",
    "security",
    "deployment",
    "dependency",
    "other",
  ]),
  affectedServices: z.array(text),
  rationale: text.describe("One or two sentences explaining the severity"),
});

export const contextSchema = z.object({
  summary: text,
  timeline: z.array(z.object({ time: z.string(), event: text, evidence: evidenceLabels })),
  knownFacts: z.array(z.object({ fact: text, evidence: evidenceLabels })),
  missingInformation: z.array(text),
  clarifyingQuestion: z
    .string()
    .describe("The single most useful question, or an empty string if none is critical"),
});

export const rootCauseSchema = z.object({
  summary: text,
  hypotheses: z
    .array(
      z.object({
        cause: text,
        explanation: text.describe("Two or three sentences"),
        evidence: evidenceLabels,
        confidence: level,
        howToConfirm: text,
      }),
    )
    .min(1)
    .max(3),
});

export const resolutionSchema = z.object({
  summary: text,
  actions: z
    .array(
      z.object({
        phase: z.enum(["immediate", "short_term", "preventive"]),
        action: text,
        risk: level,
        verification: text,
      }),
    )
    .min(1)
    .max(8),
});

export const reportSchema = z.object({
  executiveSummary: text,
  impact: text,
  openQuestions: z.array(text),
});

export type Classification = z.infer<typeof classificationSchema>;
export type IncidentContext = z.infer<typeof contextSchema>;
export type RootCause = z.infer<typeof rootCauseSchema>;
export type Resolution = z.infer<typeof resolutionSchema>;
export type Report = z.infer<typeof reportSchema>;
