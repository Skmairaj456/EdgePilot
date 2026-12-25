import type { Investigation, InvestigationStatus, StepStatus } from "../api/types.ts";
import { duration, stageShort } from "./format.ts";
import { stepOutput } from "./report.ts";

export const runStatuses: InvestigationStatus[] = [
  "running",
  "waiting_for_input",
  "completed",
  "failed",
  "cancelled",
  "queued",
];
export const isFinished = (run: Investigation) => run.finishedAt !== null;

export const countSteps = (run: Investigation, status: StepStatus) =>
  run.steps.filter((step) => step.status === status).length;

/** How long a finished run took. */
export const runDuration = (run: Investigation): string =>
  run.finishedAt === null ? "Not finished" : duration(run.finishedAt - run.createdAt);

export function currentStage(run: Investigation): string {
  if (run.status === "completed") return "Done";
  if (run.status === "queued") return "Not started";
  const step = run.steps.find((s) => s.status === "running" || s.status === "failed");
  if (step) return stageShort[step.key];
  // Between two stages, or paused after one.
  if (run.currentStep && run.finishedAt === null) return stageShort[run.currentStep];
  return "Stopped";
}

/** The most complete summary that the run produced. */
export const runSummary = (run: Investigation): string | null =>
  run.error?.message ??
  stepOutput(run, "report")?.executiveSummary ??
  run.steps.findLast((step) => step.summary !== null)?.summary ??
  null;

const tickSteps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600].map((seconds) => seconds * 1_000);

/**
 * Places a run's stages on one axis, as fractions of its width. An unfinished stage is drawn after
 * the measured part, because its real length is not known.
 */
export function ganttLayout(run: Investigation) {
  const start = run.createdAt;
  const measured = Math.max(1_000, ...run.steps.map((s) => (s.finishedAt ?? start) - start));
  const open = run.steps.some((s) => s.startedAt !== null && s.finishedAt === null);
  const total = open ? measured * 1.3 : measured;
  const bars = run.steps.map((step) => {
    if (step.startedAt === null) return null;
    const from = Math.min((step.startedAt - start) / total, 1);
    const to = step.finishedAt === null ? 1 : (step.finishedAt - start) / total;
    return { from, width: Math.max(to - from, 0.006), open: step.finishedAt === null };
  });
  const interval = tickSteps.find((s) => measured / s <= 6) ?? measured;
  const ticks = [];
  for (let at = 0; at <= measured; at += interval) ticks.push({ at, position: at / total });
  return { bars, ticks };
}
