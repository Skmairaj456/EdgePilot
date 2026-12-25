import {
  Ban,
  Check,
  Circle,
  CircleCheck,
  CircleDashed,
  CirclePause,
  CircleX,
  FlaskConical,
  LoaderCircle,
  type LucideIcon,
  ShieldCheck,
} from "lucide-react";
import { stepKeys } from "../../../shared/stages.ts";
import type {
  IncidentStatus,
  InvestigationStatus,
  Level,
  Severity,
  Step,
  StepStatus,
} from "../../api/types.ts";
import { cx } from "../../lib/cx.ts";
import {
  levelLabel,
  NOT_CLASSIFIED,
  runStatusLabel,
  severityHint,
  severityLabel,
  stageShort,
  statusLabel,
  stepStatusLabel,
} from "../../lib/format.ts";
import { Tooltip } from "./Tooltip.tsx";

const severityText: Record<Severity, string> = {
  sev1: "text-sev1",
  sev2: "text-sev2",
  sev3: "text-sev3",
  sev4: "text-sev4",
};
export const severityFill: Record<Severity, string> = {
  sev1: "bg-sev1",
  sev2: "bg-sev2",
  sev3: "bg-sev3",
  sev4: "bg-sev4",
};

/** Four bars, like signal strength, so that severity never depends on colour alone. */
export function SeverityTag({ severity, hint }: { severity: Severity | null; hint?: boolean }) {
  if (!severity) return <span className="text-sm text-fg-3">{NOT_CLASSIFIED}</span>;
  const filled = 5 - Number(severity.at(-1));
  return (
    <span className="inline-flex items-center gap-1.5 text-sm whitespace-nowrap">
      <span aria-hidden="true" className={cx("flex items-end gap-[2px]", severityText[severity])}>
        {[4, 6, 8, 10].map((height, i) => (
          <span
            key={height}
            style={{ height }}
            className={cx("w-[3px] rounded-[1px] bg-current", i >= filled && "opacity-25")}
          />
        ))}
      </span>
      <span className="text-fg">{severityLabel[severity]}</span>
      {hint && <span className="text-fg-3">{severityHint[severity]}</span>}
    </span>
  );
}

type Mark = { icon: LucideIcon; tone: string; spin?: boolean };
const incidentMarks: Record<IncidentStatus, Mark> = {
  open: { icon: Circle, tone: "text-sev2" },
  investigating: { icon: CircleDashed, tone: "text-accent" },
  mitigated: { icon: ShieldCheck, tone: "text-sev3" },
  resolved: { icon: CircleCheck, tone: "text-ok" },
};
const runMarks: Record<InvestigationStatus, Mark> = {
  queued: { icon: Circle, tone: "text-fg-3" },
  running: { icon: LoaderCircle, tone: "text-accent" },
  waiting_for_input: { icon: CirclePause, tone: "text-sev3" },
  completed: { icon: CircleCheck, tone: "text-ok" },
  failed: { icon: CircleX, tone: "text-sev1" },
  cancelled: { icon: Ban, tone: "text-fg-3" },
};
function StatusMark({ mark: { icon: Icon, tone }, label }: { mark: Mark; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm whitespace-nowrap text-fg">
      <Icon aria-hidden="true" className={cx("size-3.5", tone)} />
      {label}
    </span>
  );
}
export const IncidentStatusTag = ({ status }: { status: IncidentStatus }) => (
  <StatusMark mark={incidentMarks[status]} label={statusLabel[status]} />
);
export const RunStatusTag = ({ status }: { status: InvestigationStatus }) => (
  <StatusMark mark={runMarks[status]} label={runStatusLabel[status]} />
);

export function StepIcon({ status }: { status: StepStatus }) {
  if (status === "completed") {
    return (
      <span className="grid size-5 place-items-center rounded-full bg-accent text-accent-ink">
        <Check aria-hidden="true" strokeWidth={3} className="size-3" />
      </span>
    );
  }
  if (status === "failed") return <CircleX aria-hidden="true" className="size-5 text-sev1" />;
  return (
    <span
      className={cx(
        "grid size-5 place-items-center rounded-full border-2",
        status === "running" ? "border-accent" : "border-line-strong",
      )}
    >
      {status === "running" && <span className="size-2 rounded-full bg-accent" />}
    </span>
  );
}

const trackFill: Record<StepStatus, string> = {
  completed: "bg-accent",
  running: "bg-accent/45",
  failed: "bg-sev1",
  pending: "bg-line-strong",
};
/** The five stages as one line. Used wherever an investigation appears. */
export function StageTrack({ steps, wide }: { steps: Step[]; wide?: boolean }) {
  const done = steps.filter((step) => step.status === "completed").length;
  const problem = steps.find((step) => step.status === "failed" || step.status === "running");
  const text = `${done} of ${stepKeys.length} stages complete${
    problem
      ? `, ${stageShort[problem.key].toLowerCase()} ${stepStatusLabel[problem.status].toLowerCase()}`
      : ""
  }`;
  return (
    <Tooltip content={text}>
      <span
        role="img"
        aria-label={text}
        className={cx("inline-flex items-center gap-[3px] py-1.5", wide ? "w-full" : "w-24")}
      >
        {steps.map((step) => (
          <span key={step.key} className={cx("h-1 flex-1 rounded-[1px]", trackFill[step.status])} />
        ))}
      </span>
    </Tooltip>
  );
}

export function Confidence({ level }: { level: Level }) {
  const filled = { low: 1, medium: 2, high: 3 }[level];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-fg-2">
      <span aria-hidden="true" className="flex gap-[3px]">
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className={cx("size-1.5 rounded-full", n <= filled ? "bg-accent" : "bg-line-strong")}
          />
        ))}
      </span>
      {levelLabel[level]} confidence
    </span>
  );
}

export function DemoTag({ children = "Demo data" }: { children?: string }) {
  return (
    <Tooltip
      side="bottom"
      content="Everything here is invented sample data. No AI model produced it."
    >
      <span className="inline-flex items-center gap-1.5 rounded-sm border border-dashed border-line-strong px-1.5 py-0.5 text-xs whitespace-nowrap text-fg-2">
        <FlaskConical aria-hidden="true" className="size-3" />
        {children}
      </span>
    </Tooltip>
  );
}

export const Service = ({ name }: { name: string }) => (
  <span className="rounded-sm border border-line bg-raised px-1.5 py-0.5 font-mono text-xs whitespace-nowrap text-fg-2">
    {name}
  </span>
);
