import type { SendResult } from "../shared/records.ts";
import { splitMessage } from "./ai/evidence.ts";

// Fixed rules, not the model, decide what a message does. See "What a message does" in README.md.

const MIN_CHARACTERS = 30;
const MIN_WORDS = 5;

/** A log line is always enough. Otherwise there must be a sentence to work with. */
export const canInvestigate = (report: string): boolean =>
  (report.trim().length >= MIN_CHARACTERS && report.trim().split(/\s+/).length >= MIN_WORDS) ||
  splitMessage(report).some((part) => part.source === "log_excerpt");

/** `report` is everything the user has written in the conversation, with the new message. */
export function decide(
  state: { hasIncident: boolean; run: "none" | "active" | "waiting" },
  report: string,
): SendResult {
  if (!state.hasIncident)
    return canInvestigate(report) ? "investigation_started" : "details_needed";
  return state.run === "waiting" ? "answer_accepted" : "evidence_added";
}

export const replies = {
  investigation_started:
    "I started an investigation. Each stage appears below as soon as it finishes.",
  answer_accepted: "Thank you. The investigation continues with your answer.",
  investigation_again: "I started a new investigation with all the evidence so far.",
  details_needed:
    "I need a little more to investigate. Describe what is failing, since when, and who is affected, or paste the error log.",
  evidence_during_run:
    "Saved as evidence. The current investigation started without it, so investigate again when it finishes to include it.",
  evidence_added:
    "Saved as evidence. I don't answer follow-up questions yet. Choose “Investigate again” to run a new investigation that includes it.",
};
