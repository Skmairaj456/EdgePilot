import type { IncidentDetail, Investigation, Step } from "../api/types.ts";
import type { StepKey } from "../../shared/stages.ts";
import { categoryLabel, levelLabel, NOT_CLASSIFIED, phaseLabel, severityLabel } from "./format.ts";

export function stepOutput<K extends StepKey>(run: Investigation, key: K): Step<K>["output"] {
  const step = run.steps.find((s): s is Extract<Step, { key: K }> => s.key === key);
  return (step?.output ?? null) as Step<K>["output"];
}

/** The newest completed run, or the newest run while none has finished. */
export const bestRun = (incident: IncidentDetail): Investigation | undefined =>
  incident.investigations.find((run) => run.status === "completed") ?? incident.investigations[0];

/** The final report as Markdown. `isDemo` adds a notice, because the file leaves the application. */
export function reportMarkdown(incident: IncidentDetail, run: Investigation, isDemo: boolean) {
  const cause = stepOutput(run, "root_cause");
  const plan = stepOutput(run, "resolution");
  const report = stepOutput(run, "report");
  const lines = [`# ${incident.ref}: ${incident.title}`, ""];
  if (isDemo) lines.push("> Demo data. No real incident or AI model produced this report.", "");
  lines.push(
    `**Severity:** ${incident.severity ? severityLabel[incident.severity] : NOT_CLASSIFIED}  `,
    `**Category:** ${incident.category ? categoryLabel[incident.category] : NOT_CLASSIFIED}  `,
    `**Affected services:** ${incident.affectedServices.join(", ")}`,
    "",
  );
  if (report) lines.push("## Summary", "", report.executiveSummary, "");
  if (cause) {
    lines.push("## Likely causes", "");
    cause.hypotheses.forEach((h, i) => {
      lines.push(
        `${i + 1}. **${h.cause}** (${levelLabel[h.confidence].toLowerCase()} confidence)`,
        `   ${h.explanation}`,
        `   To confirm: ${h.howToConfirm}`,
        `   Evidence: ${h.evidence.join(", ")}`,
      );
    });
    lines.push("");
  }
  if (plan) {
    lines.push("## Resolution plan", "");
    for (const a of plan.actions) {
      lines.push(
        `- [ ] **${phaseLabel[a.phase]}:** ${a.action} (${levelLabel[a.risk].toLowerCase()} risk). Check: ${a.verification}`,
      );
    }
    lines.push("");
  }
  lines.push("## Evidence", "", ...incident.evidence.map((e) => `- **${e.label}:** ${e.content}`));
  if (report?.openQuestions.length) {
    lines.push("", "## Open questions", "", ...report.openQuestions.map((q) => `- ${q}`));
  }
  return `${lines.join("\n")}\n`;
}
