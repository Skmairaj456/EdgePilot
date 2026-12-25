import { type ReactNode, useState } from "react";
import { Link } from "react-router";
import type {
  Classification,
  IncidentContext,
  Report,
  Resolution,
  RootCause,
} from "../../../shared/stages.ts";
import type { EvidenceItem, Step } from "../../api/types.ts";
import { cx } from "../../lib/cx.ts";
import { categoryLabel, levelLabel, phaseLabel } from "../../lib/format.ts";
import { Dialog } from "../ui/Dialog.tsx";
import { Confidence, Service, SeverityTag } from "../ui/Indicators.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";

export const evidenceSource: Record<EvidenceItem["source"], string> = {
  user_report: "Reported by a person",
  log_excerpt: "Log excerpt",
  clarification: "Answer to a question",
  past_incident: "Earlier incident",
  preference: "Saved preference",
};

const REMOVED = "This text was deleted together with its conversation.";

export function EvidenceBody({ item }: { item: EvidenceItem }) {
  if (item.removed) return <p className="text-fg-3">{REMOVED}</p>;
  return item.source === "log_excerpt" ? (
    <pre
      tabIndex={0}
      className="overflow-x-auto rounded-md border border-line bg-canvas px-3 py-2.5 font-mono text-xs text-fg-2"
    >
      {item.content}
    </pre>
  ) : (
    <div>
      <p className="whitespace-pre-line text-fg-2">{item.content}</p>
      {item.sourceIncidentId && (
        <Link
          to={`/incidents/${item.sourceIncidentId}`}
          className="mt-2 inline-block rounded-sm text-sm text-accent hover:underline"
        >
          Open that incident
        </Link>
      )}
    </div>
  );
}

/** Evidence labels that open the original text, so every claim can be checked. */
export function EvidenceRefs({ labels, evidence }: { labels: string[]; evidence: EvidenceItem[] }) {
  const [open, setOpen] = useState<EvidenceItem | null>(null);
  return (
    <span className="inline-flex flex-wrap gap-1 align-middle">
      {labels.map((label) => {
        const item = evidence.find((e) => e.label === label);
        if (!item) return null;
        return (
          <Tooltip key={label} content={item.content.slice(0, 300) || REMOVED}>
            <button
              type="button"
              aria-label={`Show evidence ${label}`}
              onClick={() => setOpen(item)}
              className="rounded-sm border border-line-strong px-1.5 font-mono text-xs text-fg-2 hover:border-accent hover:text-accent pointer-coarse:py-1"
            >
              {label}
            </button>
          </Tooltip>
        );
      })}
      {open && (
        <Dialog title={`Evidence ${open.label}`} onClose={() => setOpen(null)} layout="wide">
          <div className="space-y-2 p-5 text-left">
            <p className="text-sm text-fg-3">{evidenceSource[open.source]}</p>
            <EvidenceBody item={open} />
          </div>
        </Dialog>
      )}
    </span>
  );
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-xs text-fg-3">{label}</p>
      <div className="text-base text-fg-2">{children}</div>
    </div>
  );
}

function ClassificationView({ output }: { output: Classification }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <SeverityTag severity={output.severity} hint />
        <span className="text-sm">{categoryLabel[output.category]}</span>
        <span className="flex flex-wrap gap-1.5">
          {output.affectedServices.map((name) => (
            <Service key={name} name={name} />
          ))}
        </span>
      </div>
      <p className="text-fg-2">{output.rationale}</p>
    </div>
  );
}

function ContextView({ output, evidence }: { output: IncidentContext; evidence: EvidenceItem[] }) {
  return (
    <div className="space-y-4">
      <Labelled label="What is known">
        <ul className="space-y-1.5">
          {output.knownFacts.map((item) => (
            <li key={item.fact}>
              {item.fact} <EvidenceRefs labels={item.evidence} evidence={evidence} />
            </li>
          ))}
        </ul>
      </Labelled>
      <Labelled label="Sequence of events">
        <ol className="space-y-1.5">
          {output.timeline.map((item) => (
            <li key={item.time + item.event} className="flex gap-3">
              <span className="shrink-0 pt-px font-mono text-xs leading-[1.4rem] text-fg-3">
                {item.time}
              </span>
              <span>{item.event}</span>
            </li>
          ))}
        </ol>
      </Labelled>
      {output.missingInformation.length > 0 && (
        <Labelled label="Still unknown">{output.missingInformation.join(". ")}</Labelled>
      )}
    </div>
  );
}

export function Hypotheses({ output, evidence }: { output: RootCause; evidence: EvidenceItem[] }) {
  return (
    <ol className="divide-y divide-line">
      {output.hypotheses.map((h, i) => (
        <li key={h.cause} className="space-y-2 py-4 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className={cx("max-w-prose", i === 0 ? "font-semibold" : "font-medium text-fg-2")}>
              {i === 0 ? h.cause : `Alternative: ${h.cause}`}
            </p>
            <Confidence level={h.confidence} />
          </div>
          <p className="max-w-prose text-fg-2">
            {h.explanation} <EvidenceRefs labels={h.evidence} evidence={evidence} />
          </p>
          <p className="max-w-prose text-sm text-fg-3">To confirm: {h.howToConfirm}</p>
        </li>
      ))}
    </ol>
  );
}

const riskTone = { low: "text-fg-3", medium: "text-sev3", high: "text-sev1" };
export function ResolutionPlan({ output }: { output: Resolution }) {
  return (
    <div className="space-y-4">
      {(["immediate", "short_term", "preventive"] as const).map((phase) => {
        const actions = output.actions.filter((a) => a.phase === phase);
        if (!actions.length) return null;
        return (
          <div key={phase} className="gap-5 sm:grid sm:grid-cols-[6rem_1fr]">
            <p className="text-sm text-fg-3 max-sm:mb-1">{phaseLabel[phase]}</p>
            <ul className="space-y-3">
              {actions.map((a) => (
                <li key={a.action}>
                  <p className="font-medium">{a.action}</p>
                  <p className="mt-0.5 text-sm text-fg-3">
                    Worked if: {a.verification}.{" "}
                    <span className={riskTone[a.risk]}>{levelLabel[a.risk]} risk</span>
                  </p>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      <p className="border-t border-line pt-3 text-xs text-fg-3">
        These are suggestions. An engineer decides what to run. EdgePilot never runs an action.
      </p>
    </div>
  );
}

function ReportView({ output }: { output: Report }) {
  return (
    <div className="space-y-4">
      <p className="max-w-prose text-fg-2">{output.executiveSummary}</p>
      <Labelled label="Impact">{output.impact}</Labelled>
      <Labelled label="Open questions">
        <ul className="list-disc pl-4">
          {output.openQuestions.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ul>
      </Labelled>
    </div>
  );
}

export function StageContent({ step, evidence }: { step: Step; evidence: EvidenceItem[] }) {
  if (!step.output) return null;
  switch (step.key) {
    case "classification":
      return <ClassificationView output={step.output} />;
    case "context":
      return <ContextView output={step.output} evidence={evidence} />;
    case "root_cause":
      return <Hypotheses output={step.output} evidence={evidence} />;
    case "resolution":
      return <ResolutionPlan output={step.output} />;
    case "report":
      return <ReportView output={step.output} />;
  }
}
