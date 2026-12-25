import type { Incident, Investigation, TimelineEvent } from "../api/types.ts";

/** The history of an incident, newest first, from its record and its runs. */
export function buildTimeline({
  incident,
  investigations,
}: {
  incident: Incident;
  investigations: Investigation[];
}): TimelineEvent[] {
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
        // The question comes after the last stage that finished.
        at: Math.max(run.createdAt, ...run.steps.map((step) => step.finishedAt ?? 0)),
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
