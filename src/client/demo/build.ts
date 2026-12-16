import { type StepKey, stepKeys } from "../../shared/stages.ts";
import type {
  EvidenceItem,
  Incident,
  Investigation,
  Step,
  StepOutputs,
  TimelineEvent,
} from "../api/types.ts";
import { type Seed, seeds } from "./incidents.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export type DemoRecord = {
  incident: Incident;
  evidence: EvidenceItem[];
  investigations: Investigation[];
};

const summaries: Record<StepKey, (outputs: StepOutputs) => string> = {
  classification: (o) => o.classification.rationale,
  context: (o) => o.context.summary,
  root_cause: (o) => o.root_cause.summary,
  resolution: (o) => o.resolution.summary,
  report: () => "Final report assembled from the four earlier stages.",
};

// Seconds each demo stage took. Varied by incident, so the charts and lists are not uniform.
const stageSeconds: Record<StepKey, number> = {
  classification: 4,
  context: 9,
  root_cause: 12,
  resolution: 10,
  report: 6,
};

function buildOutputs(seed: Seed, logLabels: string[], clock: (minutes: number) => string) {
  const phases = ["immediate", "short_term", "preventive"] as const;
  const count = phases.reduce((sum, phase) => sum + seed.fixes[phase].length, 0);
  const minutes = (log: string) => Number(/@(-?\d+)/.exec(log)?.[1] ?? 0);
  const outputs: StepOutputs = {
    classification: {
      title: seed.title,
      severity: seed.severity,
      category: seed.category,
      affectedServices: seed.services,
      rationale: seed.impact,
    },
    context: {
      summary: `${seed.logs.length + 1} pieces of evidence reviewed for ${seed.services.join(" and ")}.`,
      timeline: [
        ...seed.logs.map(([log, fact], i) => ({
          time: clock(minutes(log)),
          event: fact,
          evidence: [logLabels[i]!],
        })),
        { time: clock(0), event: "Incident reported", evidence: ["E1"] },
      ],
      knownFacts: [
        { fact: seed.impact, evidence: ["E1"] },
        ...seed.logs.map(([, fact], i) => ({ fact, evidence: [logLabels[i]!] })),
      ],
      missingInformation: [seed.missing],
      clarifyingQuestion: seed.run === "waiting" ? `${seed.missing}?` : "",
    },
    root_cause: {
      summary: seed.cause,
      hypotheses: [
        {
          cause: seed.cause,
          explanation: seed.why,
          evidence: ["E1", ...logLabels],
          confidence: seed.confidence,
          howToConfirm: seed.confirm,
        },
        ...(seed.alternative
          ? [
              {
                cause: seed.alternative[0],
                explanation: seed.alternative[1],
                evidence: logLabels.slice(0, 1),
                confidence: "low" as const,
                howToConfirm: seed.alternative[2],
              },
            ]
          : []),
      ],
    },
    resolution: {
      summary: `${count} actions, starting with: ${seed.fixes.immediate[0]![0]}.`,
      actions: phases.flatMap((phase) =>
        seed.fixes[phase].map(([action, verification, risk]) => ({
          phase,
          action,
          verification,
          risk,
        })),
      ),
    },
    report: {
      executiveSummary: `${seed.impact} The most likely cause: ${seed.cause.charAt(0).toLowerCase()}${seed.cause.slice(1)}. ${seed.why}`,
      impact: seed.impact,
      openQuestions: [`${seed.missing}?`],
    },
  };
  return outputs;
}

type RunShape = {
  status: Investigation["status"];
  done: number;
  stopped?: Step["status"];
  error?: Investigation["error"];
};
const modelError = {
  code: "ai_unavailable",
  message: "The model did not respond after three attempts. Completed stages were kept.",
};
const shapes: Record<NonNullable<Seed["run"]> | "done", RunShape> = {
  done: { status: "completed", done: 5 },
  retried: { status: "completed", done: 5 },
  running: { status: "running", done: 2, stopped: "running" },
  waiting: { status: "waiting_for_input", done: 1, stopped: "running" },
  failed: { status: "failed", done: 2, stopped: "failed", error: modelError },
  cancelled: { status: "cancelled", done: 3 },
};

function buildRun(
  seed: Seed,
  outputs: StepOutputs,
  shape: RunShape,
  runNumber: number,
  createdAt: number,
): Investigation {
  let cursor = createdAt + 1_000;
  const pace = 0.7 + ((seed.n * 7) % 10) / 10;
  const steps = stepKeys.map((key, index): Step => {
    const status =
      index < shape.done
        ? "completed"
        : index === shape.done && shape.stopped
          ? shape.stopped
          : "pending";
    const startedAt = status === "pending" ? null : cursor;
    const failed = status === "failed";
    const ms = Math.round(stageSeconds[key] * pace * (failed ? 4 : 1) * 1_000);
    const finishedAt = status === "completed" || failed ? cursor + ms : null;
    cursor += ms + 300;
    return {
      key,
      status,
      attempt: failed ? 3 : 1,
      summary: status === "completed" ? summaries[key](outputs) : null,
      output: status === "completed" ? outputs[key] : null,
      startedAt,
      finishedAt,
    } as Step;
  });
  const active = shape.status === "running" || shape.status === "waiting_for_input";
  const lastFinish = Math.max(createdAt, ...steps.map((step) => step.finishedAt ?? 0));
  return {
    id: `run-${seed.n}-${runNumber}`,
    incidentId: `INC-${seed.n}`,
    runNumber,
    status: shape.status,
    currentStep: active ? (stepKeys[shape.done] ?? null) : null,
    steps,
    pendingQuestion: shape.status === "waiting_for_input" ? (seed.question ?? null) : null,
    error: shape.error ?? null,
    createdAt,
    finishedAt: active ? null : lastFinish,
  };
}

function buildRecord(seed: Seed, now: number): DemoRecord {
  const createdAt = Math.round(now - seed.hoursAgo * HOUR);
  const clock = (minutes: number) =>
    `${new Date(createdAt + minutes * MINUTE).toISOString().slice(11, 19)}Z`;
  const logLabels = seed.logs.map((_, i) => `E${i + 2}`);
  const outputs = buildOutputs(seed, logLabels, clock);
  const resolvedAt = seed.resolvedAfter ? createdAt + seed.resolvedAfter * HOUR : null;
  const first = createdAt + 45_000;
  const investigations =
    seed.run === "retried"
      ? [
          buildRun(seed, outputs, shapes.failed, 1, first),
          buildRun(seed, outputs, shapes.retried, 2, first + 6 * MINUTE),
        ]
      : [buildRun(seed, outputs, shapes[seed.run ?? "done"], 1, first)];
  return {
    incident: {
      id: `INC-${seed.n}`,
      workspaceId: seed.workspace,
      title: seed.title,
      description: seed.report,
      status: seed.status,
      severity: seed.severity,
      category: seed.category,
      affectedServices: seed.services,
      resolutionNote: resolvedAt ? `${seed.fixes.immediate[0]![0]}.` : null,
      createdAt,
      updatedAt: resolvedAt ?? investigations.at(-1)!.finishedAt ?? first,
      resolvedAt,
    },
    evidence: [
      { label: "E1", source: "user_report", content: seed.report },
      ...seed.logs.map(([content], i) => ({
        label: logLabels[i]!,
        source: "log_excerpt" as const,
        content: content.replace(/@(-?\d+)/, (_, minutes: string) => clock(Number(minutes))),
      })),
    ],
    investigations: investigations.reverse(),
  };
}

export const buildRecords = (now: number) => seeds.map((seed) => buildRecord(seed, now));

export function buildTimeline({ incident, investigations }: DemoRecord): TimelineEvent[] {
  const events: TimelineEvent[] = [{ at: incident.createdAt, title: "Incident reported" }];
  for (const run of investigations) {
    events.push({ at: run.createdAt, title: `Investigation run ${run.runNumber} started` });
    for (const step of run.steps) {
      if (step.key === "root_cause" && step.status === "completed") {
        events.push({
          at: step.finishedAt!,
          title: "Likely cause found",
          detail: step.summary ?? undefined,
        });
      }
    }
    if (run.status === "waiting_for_input") {
      events.push({
        at: run.createdAt + MINUTE,
        title: "Waiting for an answer",
        detail: run.pendingQuestion ?? undefined,
      });
    }
    if (run.finishedAt) {
      const failed = run.status === "failed";
      events.push({
        at: run.finishedAt,
        title: failed
          ? "Investigation failed"
          : run.status === "cancelled"
            ? "Investigation cancelled"
            : "Report ready",
        detail: run.error?.message,
        tone: failed ? "bad" : undefined,
      });
    }
  }
  if (incident.resolvedAt) {
    events.push({
      at: incident.resolvedAt,
      title: "Incident resolved",
      detail: incident.resolutionNote ?? undefined,
      tone: "ok",
    });
  }
  return events.sort((a, b) => b.at - a.at);
}
