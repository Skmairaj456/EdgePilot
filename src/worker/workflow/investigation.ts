import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import type { StepOutputs } from "../../shared/records.ts";
import type { StepKey } from "../../shared/stages.ts";
import { checkCitations, fitEvidence } from "../ai/evidence.ts";
import { type ModelRunner, runTask, type TaskResult } from "../ai/run-task.ts";
import { type Evidence, type StructuredTask, tasks } from "../ai/tasks.ts";
import { prepareRun } from "../db/memory.ts";
import * as progress from "../db/run-progress.ts";
import { ANSWER_EVENT, bestEffort, cloudflare, type Platform } from "../platform.ts";

export type InvestigationParams = { investigationId: string };
type Services = { db: D1Database; ai: ModelRunner; publish: Platform["publish"] };

const AI_STEP = {
  retries: { limit: 3, delay: "10 seconds", backoff: "exponential" },
  timeout: "3 minutes",
} as const;
const ANSWER_TIMEOUT = "10 minutes";

/** Ends the run with a reason that the user sees. */
class RunFailed extends Error {
  readonly code: progress.FailureCode;
  constructor(code: progress.FailureCode) {
    super(code);
    this.code = code;
  }
}
/** The user cancelled. Everything is already saved. */
class RunStopped extends Error {}

/**
 * The five stages, one after another. Each stage has two steps: one calls the model, and one saves
 * the result. If saving fails, only saving is repeated, so the model is not paid for twice.
 */
export async function investigate(
  runId: string,
  step: Pick<WorkflowStep, "do" | "waitForEvent">,
  { db, ai, publish }: Services,
): Promise<void> {
  const prepared = await step.do("prepare", () => prepareRun(db, runId));
  if (!prepared) return;
  const { userId, incidentId, ask } = prepared;
  const ids = { runId, incidentId, userId };
  let evidence: Evidence[] = prepared.evidence;
  const changed = () =>
    bestEffort("publish", publish(userId, { type: "changed", runId, incidentId }));

  async function stage<K extends StepKey>(
    key: K,
    task: StructuredTask<StepOutputs[K]>,
    previous?: unknown,
  ): Promise<StepOutputs[K]> {
    const items = fitEvidence(evidence);
    // JSON text, because the type of a step result must be known to be serializable.
    const text = await step.do(`${key}-run`, AI_STEP, async () => {
      if (!(await progress.beginStage(db, runId, key))) return "null";
      await changed();
      return JSON.stringify(
        await runTask(ai, task, items, previous, (call) =>
          progress.recordAiCall(db, userId, runId, call),
        ),
      );
    });
    const result = JSON.parse(text) as TaskResult<StepOutputs[K]> | null;
    if (!result) throw new RunStopped();
    if (!result.ok) throw new RunFailed(result.code);
    const output = checkCitations(key, result.value, new Set(evidence.map((item) => item.label)));
    await step.do(`${key}-commit`, () => progress.saveStage(db, ids, key, output));
    return output;
  }

  try {
    const classification = await stage("classification", tasks.classification);
    const context = await stage("context", tasks.context, { classification });

    const question = context.clarifyingQuestion.trim();
    if (ask && question) {
      await step.do("ask", () => progress.askQuestion(db, runId, question));
      await changed();
      // The answer is saved before the event is sent, so an event that gets lost only costs time.
      await step
        .waitForEvent("answer", { type: ANSWER_EVENT, timeout: ANSWER_TIMEOUT })
        .catch(() => undefined);
      const known = evidence.map((item) => item.label);
      const answers = await step.do("resume", () =>
        progress.resumeRun(db, runId, incidentId, known),
      );
      evidence = [...evidence, ...answers];
    }

    // Each stage gets the inputs that were evaluated in Phase 1.
    const rootCause = await stage("root_cause", tasks.rootCause, { classification, context });
    const resolution = await stage("resolution", tasks.resolution, { rootCause });
    const report = await stage("report", tasks.report, { rootCause, resolution });
    await step.do("finish", () => progress.finishRun(db, ids, report));
  } catch (error) {
    if (error instanceof RunStopped) return;
    const code = failureCode(error);
    console.warn({ event: "run_failed", runId, code });
    await step.do("fail", () => progress.failRun(db, runId, code));
  }
  await changed();
}

/** A step error may lose its class on the way through the engine, but keeps its message. */
function failureCode(error: unknown): progress.FailureCode {
  if (error instanceof RunFailed) return error.code;
  const text = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /Workers AI failed|AiUnavailable|timed? ?out/i.test(text)
    ? "ai_unavailable"
    : "internal_error";
}

export class InvestigationWorkflow extends WorkflowEntrypoint<Env, InvestigationParams> {
  override async run(event: WorkflowEvent<InvestigationParams>, step: WorkflowStep) {
    await investigate(event.payload.investigationId, step, {
      db: this.env.DB,
      ai: this.env.AI,
      publish: (userId, change) => cloudflare.publish(userId, change),
    });
  }
}
