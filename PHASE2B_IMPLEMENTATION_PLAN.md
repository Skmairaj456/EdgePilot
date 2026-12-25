# Phase 2B: Implementation plan

**Status:** approved on 2026-12-16. Slices 1 to 6 are built, and live events from slice 7 as well. Follow-up answers are not built, because their prompt has not been approved. This is a planning record: [ARCHITECTURE.md](ARCHITECTURE.md) describes the code as it is.
**Related:** [PHASE2B_ARCHITECTURE.md](PHASE2B_ARCHITECTURE.md), [PHASE2B_API_MAPPING.md](PHASE2B_API_MAPPING.md)

## 1. Scope

"Integrate the frontend with the backend" covers what [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) lists as Phases 2B, 3, 4, 5, and 6. This plan replaces that split with seven slices and a release step. Once approved, the main plan will be updated to match.

**Included:** everything in the API mapping.

**Not included:** shared workspaces, article authoring, email or push notifications, log or monitoring integrations, automatic fixes, and vector search.

## 2. Rules for every slice

- `tasks.ts`, `parse.ts`, `stages.ts`, and `0001_init.sql` do not change. A test checks the hashes of the first three.
- No dependency is added without asking. None is expected.
- Automated tests never call the live model. The test configuration already turns remote bindings off.
- `npm run check` passes at the end of every slice, including the 152 existing tests.
- Each slice ends with a local commit for review. Pushing, deploying, live AI calls, and account changes each need separate approval.

## 3. Sequence

```mermaid
flowchart LR
  S1["1. Identity and data"] --> S2["2. Product routes"]
  S2 --> S3["3. Live interface"]
  S1 --> S4["4. AI service"]
  S3 --> S5["5. Investigation workflow"]
  S4 --> S5
  S5 --> S6["6. Memory"]
  S6 --> S7["7. Follow-ups and live events"]
  S5 --> R["Release"]
  S6 --> R
```

**A real investigation works from end to end after slice 5.** Slices 6 and 7 improve it. A release is possible after slice 5, and does not need slice 7.

### Slice 1: Identity and data foundation

- Shared schemas for requests, responses, and the full error list
- Migration `0002`
- Authentication middleware, user creation, origin and content checks, body limit, rate limiter
- Development identity
- Repositories for users, preferences, and workspaces
- Secret redaction
- Routes 1 to 6

**Done when**
- Every route except `/health` returns 401 without a valid identity. The test goes through the route list itself, so a new route cannot be forgotten.
- A test proves that the production build does not contain the development identity.
- `0002` applies after `0001` in local D1, with existing rows kept.

### Slice 2: Product routes

- Repositories for conversations, messages, incidents, evidence, and runs
- Routes 7 to 11, 13, 14, and 17 to 24. Route 22 only saves messages.

**Done when**
- For every route with an ID, another user gets 404 and nothing changes.
- The overview gives the same numbers as the existing `buildOverview` for the same data.
- Deleting a conversation removes its messages and the evidence copied from them, and keeps the incident, its runs, its reports, and its evidence labels.
- A resent message is stored once.

### Slice 3: Live interface

- A REST implementation of `EdgePilotApi`
- Demo mode as a separate build mode. Production always uses the live implementation.
- Empty severity and category, server search, paging, and saved settings
- A sign-in-again state for expired sessions
- All fixed demo wording made to depend on the source

**Done when**
- The same contract tests pass against the demo and the live implementation.
- In live mode, no demo record or "demo" wording appears, except on the knowledge base.
- The production bundle contains no demo incidents.
- A server error shows an error, never demo data.
- Accessibility and overflow checks pass again on every screen.

**Until slice 5, the live interface can save an incident report but not investigate it, and says so.**

### Slice 4: AI service

- The one function that calls the model, using the existing tasks
- Reply validation, one repeat, and cut-off detection
- Error classification from the saved fixtures
- Evidence splitting, shortening, and citation checks
- Usage records and the daily budget

**Done when** unit tests cover valid output, invalid output once and twice, a cut-off reply, every saved error, an unknown error, a timeout, and unknown citations. A test also confirms that each stage receives exactly the inputs used in the evaluation.

Capacity and server timeout errors have never been seen, so they have no fixture. They are handled as unknown, retryable errors and reported that way.

### Slice 5: Investigation workflow

- `InvestigationWorkflow`, with separate run and commit steps
- Submitting, investigating again, cancelling, answering, and reconciling. Routes 12, 15, 16, and the rest of 22.
- Polling, engine status, and the four missing actions in the interface

**Done when** tests in the Workers runtime cover:
- Success, and recovery from a temporary failure
- Permanent failure with completed stages kept
- A question answered, timed out, and answered twice
- Cancelling during a model call, with no late result saved
- A failed save that does not repeat the model call
- A missing, stopped, and unknown instance
- The query count for the longest run
- Reloading the page during a run
- Every row of the conversation rules in the architecture, section 6, including a resent message

### Slice 6: Memory

- Similar incidents as evidence, with links
- Preferences as evidence
- Search index updated when a report is ready and when an incident is resolved

**Done when**
- No past incident comes from another user or workspace, or from an incident without a confirmed resolution.
- Each setting changes the model input as described, and turning it off removes that input.
- Past text cannot close its delimiter.

### Slice 7: Follow-up answers and live events

- The follow-up prompt, shown to you for approval before it is used
- `ConversationRoom`: queued answers, streaming, and change events
- Route 25, with polling as the fallback

**Done when**
- An answer completes after the object restarts and is never stored twice.
- Losing the socket loses no message.
- The socket closes when the session expires.

### Release

Each step needs approval. See section 6.

## 4. Testing strategy

| Layer | Runs in | Covers |
| --- | --- | --- |
| Unit | Node | Redaction, evidence splitting, budgets, error classification, citation checks |
| Contract | Node | Shared schemas against both implementations of `EdgePilotApi` |
| Integration | Workers runtime with local D1 | Routes, ownership, SQL, migrations |
| Workflow | Workers runtime | Steps, retries, events, and timeouts. The installed plugin can fake step results, errors, and events, and skip waits. |
| Interface | jsdom | The 98 existing tests, plus live states and actions |
| Browser | Local server with a fake model | One full journey: report, watch, answer, read, resolve |
| AI evaluation | By hand, **after approval** | Real answer quality |

**The fake model exists only in tests.** The browser check needs it too, so it lives in a test-only entry point that the production build cannot include.

**AI evaluation, in order**

1. The outstanding 14 incidents, unchanged, as the baseline.
2. The same incidents, pasted as one message each and split automatically.
3. A small set with past incidents, preferences, and an answered question.
4. The follow-up prompt, in slice 7.

Structure is checked by code. **A person must review the advice.** Run 1 should use about 4,000 neurons, which is less than half of the daily free allocation.

## 5. Changes to existing files

| File | Change | Slice |
| --- | --- | --- |
| `src/worker/http/app.ts` | Middleware and routes added | 1 |
| `src/worker/index.ts` | Exports the Workflow, later the Durable Object | 5, 7 |
| `src/shared/api.ts` | More error codes and schemas | 1 |
| `cloudflare.config.ts` | Rate limiter (1), Workflow export (5), Durable Object export (7) | 1, 5, 7 |
| `src/client/api/*`, `main.tsx` | Live implementation and selection | 3 |
| `src/client` screens | Listed in the API mapping, section 2 | 3, 5 |
| `src/worker/auth/access.ts` | No change expected | – |
| `src/worker/http/diagnostics.ts` | Deleted when Phase 1 closes | – |

## 6. Deployment dependencies

| Dependency | Needed for | Who | State |
| --- | --- | --- | --- |
| 14-incident evaluation, run and reviewed | Release | You approve and review, the assistant runs it | Not completed |
| Evaluation of the new input shapes | Release | Same | Not started |
| Zero Trust enabled. It asks for payment details, even on the free plan. | Access | You | Not done |
| D1 database created, and its ID recorded | Any deployment | You approve | Not done |
| Access application and its two identifiers | Any route except `/health` | You approve | Not done |
| WebSocket check through Access | Slice 7 in production only | Assistant, after the skeleton deployment | Not done |
| CPU measurement | Deciding on the plan | Assistant, after the skeleton deployment | Not done |
| Paid or free plan | Shared use | You | Free today |

**Slices 1 to 7 can be built and tested locally without any of these.** Still, the skeleton deployment in [DEPLOYMENT.md](DEPLOYMENT.md) is best done before slice 5. If one stage needs more than the free plan's 10 ms of CPU, that is cheaper to learn before the Workflow is built around it.

**Release order:** checks, database backup point, migrations, deploy, sign-in check, one approved live investigation, then a look at the logs.

**Going back:** `0002` only adds to the schema, so the previous version of the Worker keeps working.

## 7. Approvals

- The six decisions are recorded in [PHASE2B_ARCHITECTURE.md](PHASE2B_ARCHITECTURE.md#decisions).
- Each slice needs approval before it starts.
- The exact text of the follow-up prompt needs approval before it is used.
