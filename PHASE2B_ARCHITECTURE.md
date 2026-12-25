# Phase 2B: Backend integration architecture

> **Planning record from 2026-12-16.** It describes the state before the work began. [ARCHITECTURE.md](ARCHITECTURE.md) describes the code as it is.

**Status:** approved on 2026-12-16, with one change (decision 5). Slices 1 and 2, identity, data, and the product routes without AI, are built and awaiting review. Everything else is still a design. Section 2 describes the code before slice 1.
**Reviewed at:** commit `b2626fe`.
**Related:** [PHASE2B_API_MAPPING.md](PHASE2B_API_MAPPING.md) has every endpoint. [PHASE2B_IMPLEMENTATION_PLAN.md](PHASE2B_IMPLEMENTATION_PLAN.md) has the build order. [ARCHITECTURE.md](ARCHITECTURE.md) is the approved design this builds on.

## 1. Summary

The interface is complete, but nothing behind it is connected. **There is no Workflow, no Durable Object, and no product API in the code today.** They exist only as an approved design. The Worker has a health route and temporary diagnostic routes. No code in `src` reads or writes D1, and none calls the AI model. The only code that runs an investigation is the evaluation script in `test/evals`.

The foundations are good: the D1 schema fits the product and needs one small additive migration, the prompts and schemas can be used unchanged, and every screen already goes through one API interface.

The recommended approach is to build in slices, get one real investigation working from end to end with polling, and only then add the Durable Object for follow-up answers and live events.

### Decisions

| # | Question | Decision | Why |
| --- | --- | --- | --- |
| 1 | Should workspaces be shared between people? | **No. Each workspace belongs to one user.** | The interface needs workspaces, but not invitations or roles. Sharing would change the ownership check on every route. |
| 2 | Who decides whether a message starts an investigation? | **Fixed rules, not the AI model** | The approved design adds an AI routing call to every message. Rules cost nothing, are predictable, and need no new prompt. See [section 6](#6-ai-assistant-integration). |
| 3 | How does progress reach the browser? | **Polling first, WebSockets later** | WebSockets through Cloudflare Access are still unproven (Phase 1). Polling works either way and stays as the fallback. |
| 4 | What happens to the knowledge base? | **Keep it as bundled, labelled sample content** | There is no authoring screen, so a table and routes would have nothing real to serve. |
| 5 | Does deleting a conversation delete its incident? | **No. The incident stays.** | The interface already promises this. The original recommendation was the opposite. Migration `0002` changes the database to match. |
| 6 | May one new prompt be added for follow-up questions? | **Yes, as a separate task with its own evaluation. Its exact text needs approval first.** | The five tested prompts cannot answer a free-form question. None of them changes. |

## 2. What exists today

### Backend

| Area | In the code | Not in the code |
| --- | --- | --- |
| Worker | Hono app, request IDs, response headers, standard error format, static assets | Product routes, request validation, body limits |
| Routes | `GET /api/v1/health`. `GET /api/v1/diagnostics/live` and `/diagnostics/cpu/:workload`, which are temporary. | Everything the interface needs |
| D1 | Binding and one migration with 10 tables and a full-text index. Five tests cover its constraints. | Any query. The remote database has not been created. |
| AI engine | Five task definitions, prompt builder, JSON Schema conversion, reply validation | The function that calls the model, a second attempt, error classification, token budget, evidence checks, usage records |
| Workflow | Nothing | The class, its export in the configuration, all steps |
| Durable Object | Nothing | The class, its export, storage, sockets |
| Authentication | Access token verification with 2 tests, used only by the diagnostic routes | Application-wide middleware, user records, a development identity, any test with a real token |
| Authorization | Nothing | Ownership checks |
| Rate limits | Nothing | The limiter binding and daily budget |

### Frontend

| Area | State |
| --- | --- |
| API interface | `EdgePilotApi` with 17 data methods. Screens use nothing else, apart from the health check. |
| Implementation | Only `createDemoApi`. `main.tsx` always loads it, in production builds too. |
| Loading | `useResource` reloads whenever `version()` changes, which suits polling and live events |
| Preferences | All in local storage. Four fields already match `user_preferences`. |

### Where the interface and the backend design disagree

These were found by comparing the code, and each needs a change in Phase 2B.

| Finding | Detail | Resolution |
| --- | --- | --- |
| A new incident has no severity | `severity` and `category` can be null in D1 until classification finishes. The interface types say they always exist. | Make them nullable in the shared contract, and show "Not classified yet" |
| No way to act on a run | There is no control to start, rerun, or cancel a run, or to answer its question. Answering says it is unavailable. | Add these four actions |
| Deletion | The dialog says the incident stays. The original schema deletes it. | Change the schema (decision 5) |
| Deletion leaves copies | The incident's evidence holds text copied from the conversation's messages | Delete those evidence items in the same batch. See [section 4](#4-database). |
| Lists carry too much | `listInvestigations` returns every run with all stage outputs. Search and article pages load 200 incidents. | Summary type, page limits, and server search |
| Invented times | The demo timeline places "Waiting for an answer" one minute after the start | Use recorded times only |
| Fixed demo wording | Several texts say that nothing is connected, whatever the API source. The welcome screen imports demo prompts directly. | Make each one depend on the API source |
| Two settings have no column | "Learn from resolved incidents", and "Role or team" | One column each |
| Error codes | The client knows 2 codes, the server 3, and the approved design 10 | One shared list |

## 3. Proposed architecture

The approved design stays: one Worker, D1 as the system of record, a Workflow for execution, and a Durable Object for live coordination. What changes is the order, and who does what until the Durable Object exists.

```mermaid
flowchart LR
  UI["React screens"] --> API["EdgePilotApi interface"]
  API --> DEMO["Demo implementation"]
  API --> REST["Live implementation"]
  REST -->|"Access"| MW["Auth, origin, limits"]
  subgraph W["EdgePilot Worker"]
    MW --> R["Routes"]
    R --> S["Services"]
    S --> DB["Repositories"]
    WF["InvestigationWorkflow"] --> AI["AI service"]
    WF --> DB
    ROOM["ConversationRoom (last slice)"] --> AI
    ROOM --> DB
  end
  S -->|"create, cancel, send event"| WF
  DB --> D1[("D1")]
  AI --> LLM["Workers AI, Llama 3.3"]
```

| Layer | Proposed location | Rule |
| --- | --- | --- |
| Contracts | `src/shared` | Zod schemas for every request and response, used by both sides |
| Routes | `src/worker/http` | Parse, authorize, call a service, serialize. No SQL. |
| Services | `src/worker/services` | Business rules: submitting, cancelling, reconciling |
| Repositories | `src/worker/db` | The only place with SQL. Every method takes a `userId`. |
| AI service | `src/worker/ai` | The only place that calls the model. It has no database access. |
| Workflow | `src/worker/workflows` | Orders the stages and saves results |

**Demo and live data never mix.** The live implementation never falls back to demo data. A failed request shows an error. Demo mode becomes a separate build mode, and a production build always uses the live implementation.

### Changes to the approved design

| Approved | Proposed | Reason |
| --- | --- | --- |
| AI intent routing for each message | Fixed rules | Decision 2 |
| The Durable Object numbers messages | D1 numbers them, in the insert statement | One writer is enough, and the Workflow also adds messages. Tested: numbering is sequential and a resend is rejected. |
| The Durable Object creates the Workflow instance | The HTTP route creates it | Removes the dependency on the Durable Object |
| One "repair" call when output is invalid | Repeat the same call once | The evaluation measured a repeat. A repair message would be a new, untested prompt. |
| A stage retries up to 3 times after invalid output | Stop after the second invalid reply. Retry only transport failures. | Avoids up to 8 model calls for one stage |
| `GET /investigations/:id/report` | Not built | The interface already produces the Markdown from the run |
| The Durable Object stores and replays an event log | Events only say "reload" | REST already recovers anything missed |
| Cursor paging for incidents | Page number and total | The list shows page numbers |

## 4. Database

The existing tables cover most of what is needed. **No table is duplicated or replaced.**

| To persist | Where | Change |
| --- | --- | --- |
| Users | `users` | Three columns |
| Workspaces | New `workspaces` | **New table**, the only one |
| Conversations | `conversations` | One column, `workspace_id` |
| Messages | `messages` | None |
| Incidents | `incidents` | Two columns, `number` and `workspace_id`. The link to the conversation becomes optional. |
| Evidence | `evidence_items` | None |
| Workflow execution | `investigations`, `investigation_steps` | None |
| Investigation results | `investigation_steps.output`, `reports` | None |
| AI usage | `ai_calls` | None |
| Preferences | `user_preferences` | One column |
| Historical context | `incident_search`, plus `incidents` and `reports` | None |
| Notifications | Calculated from runs and incidents | No table. Only the time they were last read is stored, on `users`. |
| Knowledge base | Bundled files | None (decision 4) |

### Migration `0002`

In [migrations/0002_workspaces_and_profile.sql](migrations/0002_workspaces_and_profile.sql). `0001_init.sql` is not edited. It has been applied to local D1, both empty and with a row in every original table, and no row was lost. No remote database exists yet.

```sql
-- Workspaces, profile fields, readable incident numbers, and incidents that outlive their
-- conversation. Only adds to or relaxes 0001. Existing rows are kept.

-- Each workspace has one owner. Sharing would add a members table and leave this one as it is.
CREATE TABLE workspaces (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  created_at  INTEGER NOT NULL,
  UNIQUE (owner_id, name)
) STRICT;

ALTER TABLE users ADD COLUMN job_title TEXT;
ALTER TABLE users ADD COLUMN notifications_read_at INTEGER NOT NULL DEFAULT 0;
-- Source of incidents.number. A counter, so that a deleted incident's number is never reused.
ALTER TABLE users ADD COLUMN last_incident_number INTEGER NOT NULL DEFAULT 1000;

ALTER TABLE user_preferences ADD COLUMN use_past_incidents INTEGER NOT NULL DEFAULT 1
  CHECK (use_past_incidents IN (0,1));

-- SQLite cannot add a required column without a default. The application always sets
-- workspace_id and number.
ALTER TABLE conversations ADD COLUMN workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE;
CREATE INDEX idx_conversations_workspace ON conversations(workspace_id, updated_at DESC);

ALTER TABLE incidents ADD COLUMN workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE;
CREATE INDEX idx_incidents_workspace ON incidents(workspace_id, created_at DESC);
ALTER TABLE incidents ADD COLUMN number INTEGER;
CREATE UNIQUE INDEX uq_incidents_number ON incidents(user_id, number);

-- Deleting a conversation used to delete its incident. Now it only clears the link. SQLite cannot
-- edit a foreign key, and dropping the table would delete its investigations and evidence, so the
-- column is replaced.
DROP INDEX idx_incidents_conversation;
ALTER TABLE incidents ADD COLUMN source_conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL;
UPDATE incidents SET source_conversation_id = conversation_id;
ALTER TABLE incidents DROP COLUMN conversation_id;
ALTER TABLE incidents RENAME COLUMN source_conversation_id TO conversation_id;
CREATE INDEX idx_incidents_conversation ON incidents(conversation_id);
```

- **Incidents have their own `workspace_id`**, because they can now outlive their conversation. The repository copies it from the conversation when the incident is created, and no route changes either one.
- **Deleting a conversation** clears the link on its incident. The incident, its runs, and its reports stay. Messages are deleted by cascading.
- **Evidence copied from the deleted messages** loses its text but keeps its label. Reports cite labels such as `E1`, so a label that became free again could later point at different evidence. A report that cited it will show that the evidence was removed. The incident keeps its title, description, and conclusions. **The description contains the text of the original report**, because it is part of the incident.
- **An active run is cancelled** when its conversation is deleted, because its evidence is gone.
- **`workspace_id` and `number` are nullable** because SQLite cannot add a required column without a default. The repository always sets them, and a test checks that.
- **`number` gives readable labels** such as `INC-1045`. URLs and routes use the UUID. The counter sits on the user, so a number is not reused after a deletion.
- **Left out on purpose:** workspace members, roles, notification rows, article tables, and status-change history. The timeline will therefore show when an incident was reported, investigated, and resolved, but not when it became "mitigated".

### D1 facts that affect queries

| Fact | Consequence |
| --- | --- |
| A `LIKE` pattern is limited to 50 bytes | Text search uses `instr(lower(...), ...)`. SQLite's `lower()` handles only ASCII letters. |
| 100 bound values per query | Lists are capped at 100 items |
| 50 queries per invocation on the free plan | See the Workflow budget in [section 7](#7-workflow-integration) |
| A batch is one transaction | Submitting an incident is one batch, so it is saved completely or not at all |

## 5. API

The full contract is in [PHASE2B_API_MAPPING.md](PHASE2B_API_MAPPING.md). In short:

- 1 route exists and is kept: `GET /health`.
- 25 routes need to be built: 24 for REST, and one WebSocket route in the last slice.
- 2 diagnostic route families are removed when Phase 1 closes.

## 6. AI assistant integration

### What is preserved

`src/worker/ai/tasks.ts`, `src/worker/ai/parse.ts`, and `src/shared/stages.ts` are not edited. Their hashes still match the ones recorded in [PHASE1_FINAL_EVALUATION.md](PHASE1_FINAL_EVALUATION.md). A new test will fail if any of them changes.

The Workflow must give each stage exactly the input that was evaluated:

| Stage | Evidence | Previous findings |
| --- | --- | --- |
| Classification | All | None |
| Context | All | Classification |
| Root cause | All | Classification, context |
| Resolution | All | Root cause |
| Report | All | Root cause, resolution |

Every call uses `temperature: 0.2`, the task's own `maxTokens`, and the JSON Schema response format, as in the evaluation.

### Conversation flow

The state of the conversation decides what a message does. Each conversation has at most one incident.

| State when the message arrives | Result |
| --- | --- |
| No incident yet | Create an incident and start an investigation |
| A run is waiting for an answer | The message is the answer. It becomes evidence and the run continues. |
| A run is in progress | Save the message as evidence for the next run, and say so |
| No run is active | Answer as a follow-up question. "Investigate again" adds the message as evidence and starts a new run. |

Until follow-up answers are built, the last row saves the message and offers "Investigate again". The interface states that questions are not answered yet.

### Submitting an incident

One D1 batch saves the user message, incident, evidence, investigation (`queued`), and an assistant message that points to the run. The route then creates the Workflow instance and returns `202`. If creation fails, the run stays `queued` and reconciliation retries it.

### Turning a message into evidence

Code does this, not the model:

1. Redact common secret formats, such as cloud keys, bearer tokens, private keys, and passwords in URLs.
2. Put fenced blocks and consecutive log lines into their own `log_excerpt` items. The rest is `user_report`.
3. Label them `E1`, `E2`, and so on. Labels are never reused within an incident.
4. Shorten long items to the stage budget, keeping the start, the end, and error lines. Record that text was removed.

### After each model reply

1. Check whether the reply was cut off at the token limit.
2. Validate it with the existing `parseStructured`.
3. If it is invalid, repeat the call once. If that fails, the stage fails with `ai_invalid_output`.
4. Remove citations of evidence labels that do not exist. A hypothesis with no valid evidence left is set to low confidence and marked "unsupported".
5. Record tokens, duration, outcome, and prompt version in `ai_calls`. Never record the prompt or the reply.

### What has not been evaluated

The prompts stay the same, but real use gives them inputs that the evaluation did not contain. These need an approved live run before release:

- Evidence split automatically from one pasted message
- Preferences and past incidents added as evidence
- An answer to a clarifying question
- The new follow-up prompt

The final 14-incident evaluation is also still outstanding. **Valid structure does not mean safe advice**, so plans remain advisory, and the interface must say that an engineer decides.

## 7. Workflow integration

`InvestigationWorkflow` has one instance per investigation, with the investigation ID as the instance ID. Creating it twice fails with `instance.already_exists`, which counts as success.

### Steps

1. `prepare`: load evidence and preferences, and find similar incidents.
2. For each stage, `<stage>-run` marks the stage as running, calls the model, and returns the validated output. `<stage>-commit` saves it.
3. After context, if there is a question and the user allows questions: save it, then `waitForEvent` for up to 10 minutes.
4. `finish`: save the report and update the search index.
5. On failure, `fail` records the error and keeps completed stages.

**The clarification does not rerun the context stage.** The answer becomes new evidence for the later stages. This avoids another call and keeps the stage inputs in their evaluated form.

**Free plan budget.** Cloudflare lists 50 subrequests per Workflow instance and 50 D1 queries per invocation. This design needs about 40 queries for a run with a question, which is close. A test will count them, and the usage record is saved with the stage result to save queries.

### What the interface shows

The interface shows only what the Workflow has written to D1. **No timer in the browser may advance a stage.**

| Shown | Source |
| --- | --- |
| Run status | `investigations.status` |
| Current stage | `investigations.current_step` |
| Stage status, attempts, and times | `investigation_steps`. A stage without a row is "pending". |
| Why it stopped | `investigations.error_code` and `error_message` |
| Final result | Stage outputs, once the status is `completed` |
| Whether Cloudflare is still running it | `instance.status()`, requested for active runs only, with the time it was checked |

**Telling real runs from demo runs**

- Every live run includes an `execution` object with its engine status. Demo runs have `null`.
- Demo labels and the "fixed sample" note depend on `api.source`. They never appear in live mode, and live mode cannot contain demo records.
- An elapsed-time counter may tick, because it is calculated from the recorded start time. Progress bars, stage changes, and estimated percentages are not allowed.
- If polling fails, the page keeps the last known state, shows when it was last updated, and does not claim that the run is still going.

### When D1 and Cloudflare disagree

A run that is active in D1 is checked when someone reads it, if it has not changed for 60 seconds.

| D1 | Cloudflare | Action |
| --- | --- | --- |
| `queued` | No such instance | Create it again with the same ID |
| Active | `queued`, `running`, `waiting`, `paused`, `waitingForPause` | Leave it |
| Active | `errored`, or `complete` without a saved result | Mark failed, `execution_stopped` |
| Active | `terminated` | Mark cancelled |
| Active | `unknown`, or the check fails | Leave it, and show "Could not confirm the status" |
| Finished | Not checked | Cloudflare deletes instance history after 3 days on the free plan. D1 keeps the result. |

### Cancelling and answering safely

- **Cancelling** first sets the row to `cancelled`, then terminates the instance. Every save checks that the run is still active, so a late result changes nothing. Tested in SQL.
- **Answering** changes the row from `waiting_for_input` to `running` in a single conditional update. Only one answer, or the timeout, can win. Tested in SQL. The answer is stored in D1, and the Workflow event only wakes the run.

### Live events, last slice

`ConversationRoom` adds three things: it runs follow-up answers outside the request, streams their text, and sends change events. Events tell the interface to reload through REST, so there is one source of truth. If the socket is unavailable, polling continues and only streaming is lost.

## 8. Memory

"Memory" is data in D1. The model itself remembers nothing.

| Need | Design |
| --- | --- |
| Conversation history | `messages`, loaded newest first in pages. A follow-up answer receives the latest messages that fit its budget, plus the incident, evidence, and report. |
| Previous incidents | `incident_search` with full-text ranking, limited to the same user and workspace, excluding the current incident |
| Relevant context | Up to 3 past incidents, added as `past_incident` evidence with a label, so the model must cite them and the user can open them |
| Preferences | Technology list and notes, added as one `preference` evidence item |
| Follow-up questions | The conversation rules in section 6 |

**Only resolved incidents with a resolution note are used as evidence.** The setting in the interface already says "Learn from resolved incidents". An unconfirmed AI conclusion must not become evidence for the next one, or a wrong answer would reinforce itself. Other past incidents can still appear under "Related incidents", which the model never sees.

**What each setting really does**

| Setting | Effect |
| --- | --- |
| Detail shown first | Display only. The tested prompts have no detail option, and this does not change them. |
| Ask when something is missing | Controls the pause after the context stage |
| Learn from resolved incidents | Controls past incidents as evidence |
| Technology and notes | Added as evidence |

**No vector database.** Full-text search is already in the schema and tested, and one person's incidents number in the tens or hundreds. Reconsider it only if a measured set of real incidents shows that relevant ones are missed because they use different words.

## 9. Security

**Authentication is not proven in production.** Since slice 1 the token check protects every route except `/health`, and it refuses everything while it is not configured. It is tested with generated keys, but **it has never seen a real Access token**, because Cloudflare Access is not set up. It counts as complete only after the sign-in check in the release steps passes.

| Area | Today | Required |
| --- | --- | --- |
| Authentication | **Slice 1:** applied to every route except `/health`. Never tested with a real Access token. | Middleware on every route except `/health`. Email in lower case. One user row per email. |
| Development sign-in | **Slice 1:** done | A fixed local identity, removed from every build. A build that still contains it fails. |
| Authorization | **Slice 1:** done for its routes | Every repository method requires `userId`. Another user's record returns 404, never 403. |
| Workspace isolation | **Slice 1:** workspaces only. Nothing else has routes yet. | The workspace must belong to the user. Lists, search, metrics, and memory filter by both. |
| Cross-site requests | **Slice 1:** done | State-changing routes require a matching `Origin` and `application/json` |
| Input validation | **Slice 1:** done for its routes | Shared Zod schemas, unknown fields rejected, 64 KB body limit, 20,000-character messages |
| Rate limiting | **Slice 1:** 60 changes a minute for each user. No daily budget yet. | The limiter binding for bursts, plus a daily budget in D1. The binding is approximate and counts separately in each Cloudflare location, so it cannot control cost alone. |
| AI cost | None | A daily budget for the whole account, calculated from tokens in `ai_calls`, because the free allocation is shared. Also a daily limit per user and one active run per incident. |
| Secrets | None in the code, and none needed. AI and D1 use bindings. The Access values are identifiers. | Keep it that way. The secret scan before each commit continues. |
| Pasted secrets | **Slice 1:** redaction written, used for preferences | Redaction before storage and before the model. It cannot catch everything, so the composer keeps its warning. |
| Database access | **Slice 1:** done | SQL only in `src/worker/db`, always with bound values. A lint rule rejects it elsewhere. |
| Prompt injection | Evidence is delimited and labelled as data. One such sample was ignored in all three live runs. | Keep. The model has no tools. Past incidents and notes go through the same delimiters. |
| Sign-out and revocation | Not considered | A token stays valid until it expires. Set a short Access session, such as 8 hours. |
| Logs | Error names only | IDs, codes, and timings. Never content or email addresses. |

Two limits to accept knowingly:

- **Email is the identity.** If someone's email changes in the identity provider, they become a new user. That is acceptable for a first version.
- **Account deletion has no route.** Deleting the user row removes their records, except the search index, which needs its own delete.

Where the table says "Slice 1", it describes the code after slice 1. The other rows describe the code before it.

## 10. Risks

| Risk | Likelihood | Mitigation |
| --- | --- | --- |
| A stage exceeds the free plan's 10 ms of CPU | Unknown | Measure on the deployed skeleton before building on it. Token verification also counts. |
| The AI allocation runs out | High | Daily budget, a clear error, and no promise of a reset time |
| Answers are worse with real inputs than in the evaluation | Medium | Evaluate the new input shapes before release |
| WebSockets fail behind Access | Unknown | Polling works without them. Only streaming is lost. |
| Free plan query limit | Medium | Count in tests and combine statements |
| Changing the shared types breaks finished screens | Medium | The 98 interface tests keep running against demo data, with the same contract |

## 11. Sources checked

Read on 2026-12-16 from developers.cloudflare.com:

- Workflows: [limits](https://developers.cloudflare.com/workflows/reference/limits/), [Workers API](https://developers.cloudflare.com/workflows/build/workers-api/), [events](https://developers.cloudflare.com/workflows/build/events-and-parameters/), [rules](https://developers.cloudflare.com/workflows/build/rules-of-workflows/)
- [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
- Workers: [limits](https://developers.cloudflare.com/workers/platform/limits/), [rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/), [Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/)
- Workers AI: [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [limits](https://developers.cloudflare.com/workers-ai/platform/limits/)

Instance states and `ctx.attempt` were also confirmed in the installed type definitions. The installed test plugin can fake Workflow steps, events, and timeouts.
