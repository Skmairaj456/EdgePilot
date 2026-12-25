import type { StepOutputs } from "../../shared/records.ts";
import type { Evidence } from "./tasks.ts";

// Turns a message into evidence. Fixed rules do this, not the model, so a log line is never
// reworded and the same message always gives the same evidence.

export type EvidencePart = { source: "user_report" | "log_excerpt"; content: string };

const FENCE = /^\s{0,3}(?:```|~~~)/;
// A line that starts with a time, or that names a level the way loggers do.
const LOG_LINE =
  /^\s*(?:\[?\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}|\[?\d{2}:\d{2}:\d{2}|(?:at |\[)?(?:TRACE|DEBUG|INFO|WARN(?:ING)?|ERROR|FATAL|CRITICAL)\b)/;
const STACK_LINE = /^\s+(?:at\s|\.{3}\s\d+\smore|File ")/;

export function splitMessage(message: string): EvidencePart[] {
  const parts: EvidencePart[] = [];
  let source: EvidencePart["source"] = "user_report";
  let lines: string[] = [];
  let fenced = false;
  const finish = () => {
    const content = lines.join("\n").trim();
    if (content) parts.push({ source, content });
    lines = [];
  };
  const switchTo = (next: EvidencePart["source"]) => {
    if (next !== source) finish();
    source = next;
  };
  for (const line of message.split(/\r?\n/)) {
    if (FENCE.test(line)) {
      fenced = !fenced;
      finish();
      source = fenced ? "log_excerpt" : "user_report";
      continue;
    }
    if (!fenced && line.trim()) {
      const continues = source === "log_excerpt" && STACK_LINE.test(line);
      switchTo(LOG_LINE.test(line) || continues ? "log_excerpt" : "user_report");
    }
    lines.push(line);
  }
  finish();
  return parts;
}

// About 12,000 tokens of dense logs, which leaves room for the instructions and earlier findings.
const MAX_CHARACTERS = 24_000;
const REMOVED = "\n[… text removed by EdgePilot to fit …]\n";
const IMPORTANT = /\b(?:error|fatal|critical|exception|panic|timeout|timed out|refused|denied)\b/i;

/** Keeps the start, the end, and as many error lines from the middle as fit. */
function shorten(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const edge = Math.floor(limit * 0.35);
  const middle = text.slice(edge, -edge).split("\n").slice(1, -1);
  let room = limit - 2 * edge - 2 * REMOVED.length;
  const kept = middle.filter((line) => {
    if (!IMPORTANT.test(line) || line.length + 1 > room) return false;
    room -= line.length + 1;
    return true;
  });
  const between = kept.length ? REMOVED + kept.join("\n") + REMOVED : REMOVED;
  return text.slice(0, edge) + between + text.slice(-edge);
}

/** Shortens the longest items until all of them fit in one request. Short items stay whole. */
export function fitEvidence(items: Evidence[], budget = MAX_CHARACTERS): Evidence[] {
  let room = budget;
  const limits = new Map<Evidence, number>();
  const bySize = [...items].sort((a, b) => a.content.length - b.content.length);
  for (const [i, item] of bySize.entries()) {
    const share = Math.floor(room / (bySize.length - i));
    limits.set(item, share);
    room -= Math.min(share, item.content.length);
  }
  return items.map((item) => ({ ...item, content: shorten(item.content, limits.get(item)!) }));
}

/** Removes citations of evidence that does not exist. A cause left without any gets low confidence. */
export function checkCitations<K extends keyof StepOutputs>(
  key: K,
  output: StepOutputs[K],
  labels: ReadonlySet<string>,
): StepOutputs[K] {
  const real = (cited: string[]) => [
    ...new Set(cited.flatMap((text) => text.match(/E\d+/g) ?? []).filter((l) => labels.has(l))),
  ];
  if (key === "context") {
    const context = output as StepOutputs["context"];
    return {
      ...context,
      timeline: context.timeline.map((item) => ({ ...item, evidence: real(item.evidence) })),
      knownFacts: context.knownFacts.map((item) => ({ ...item, evidence: real(item.evidence) })),
    } as StepOutputs[K];
  }
  if (key === "root_cause") {
    const cause = output as StepOutputs["root_cause"];
    return {
      ...cause,
      hypotheses: cause.hypotheses.map((item) => {
        const evidence = real(item.evidence);
        return { ...item, evidence, confidence: evidence.length ? item.confidence : "low" };
      }),
    } as StepOutputs[K];
  }
  return output;
}
