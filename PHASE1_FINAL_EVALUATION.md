# Phase 1 final evaluation

**Status: not completed.** The 14 incidents have not been evaluated. Cloudflare refused every call before the model saw it, so there is no pass rate and nothing to say yet about answer quality.

## Attempts

| Started (UTC) | Incidents attempted | Reached the model | Outcome |
| --- | --- | --- | --- |
| 2026-12-15, about 22:28 | 14 | 0 | Refused with `4006`, daily free allocation used up |
| 2026-12-16 00:03:01 | 14 | 0 | Refused with `4006`. The script reported 0 of 14, which measures the allowance and not the model. |

After the second attempt, all 106 one-token checks between 00:03 and 07:04 UTC were refused. Automatic checks were then stopped. The next run needs approval and will be started by hand.

The raw logs are in `evaluation-logs/`, which stays on the local machine and is not committed.

## Recorded AI usage

From Cloudflare's own `events.aiInference` dataset, which can be sampled:

| Hour (UTC) | Accepted calls | Neurons | Refused with `4006` |
| --- | --- | --- | --- |
| 2026-12-15 21:00 | 251 | 10,125 | 0 |
| 2026-12-15 22:00 | 65 | 6,031 | 55 |
| 2026-12-16 00:00 to 05:22 | 0 | 0 | 165 |

Checks continued until 07:04 and were all refused.

- Usage reached about 16,155 neurons, so the 10,000 limit was enforced late.
- Cloudflare documents a reset at 00:00 UTC. No usage is recorded after that time, yet calls were still refused seven hours later.

## How the free allocation behaves

Researched without calling the model.

| Question | Answer | Basis |
| --- | --- | --- |
| Daily or rolling? | **Documented as daily**, resetting at 00:00 UTC. It did not behave that way here. | [Pricing page](https://developers.cloudflare.com/workers-ai/platform/pricing/) and our own observations |
| Is it a rolling 24 hours? | **Unconfirmed.** | One report describes calls working again about 24 hours and 15 minutes after the last usage. Cloudflare has not replied in that issue. |
| Account-wide or per model? | **Account-wide**, as far as the evidence shows. | The pricing page describes one total for all models. One report found a second model refused as well. We tested only Llama 3.3. |
| Is it only this account? | **No.** | [cloudflare-docs issue 34137](https://github.com/cloudflare/cloudflare-docs/issues/34137), still open, describes it on several free accounts, as do threads on the Cloudflare community forum |

One account in that issue was refused after only 6,808 neurons that UTC day, following 8,402 the day before. This suggests that usage from one day can count against the next.

**What this means for the next run:** 14 incidents should need about 4,000 neurons. Start it at least 25 hours after the last accepted call, which was before 22:30 UTC on 2026-12-15. That is a cautious choice based on one report, not a guaranteed reset.

## What is fixed for the run

The prompts, schemas, validation code, and incidents are frozen. Their SHA-256 hashes are checked before and after the run:

| File | SHA-256 (first 16 characters) |
| --- | --- |
| `src/worker/ai/tasks.ts` | `78d6a4769db70154` |
| `src/worker/ai/parse.ts` | `203ee548692a143c` |
| `src/shared/stages.ts` | `9c08b758d4dfc11f` |
| `test/evals/incidents.ts` | `e229a8899e2f3ebd` |

## Results

To be added after the run: each incident's severity, likely root cause, full three-phase plan, validation results, questionable advice, time, and AI usage, followed by the overall pass rate. Structure and advice quality will be reported separately.
