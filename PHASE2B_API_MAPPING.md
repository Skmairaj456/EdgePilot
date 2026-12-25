# Phase 2B: API mapping

> **Planning record from 2026-12-16.** It describes the state before the work began. [ARCHITECTURE.md](ARCHITECTURE.md) describes the code as it is.

**Status:** approved on 2026-12-16. Routes 1 to 11, 13, 14, and 17 to 24 are built, in slices 1 and 2, and await review. Their exact contracts are in `src/shared/api.ts` and `src/shared/records.ts`. The "Status" column describes the code before slice 1.
**Related:** [PHASE2B_ARCHITECTURE.md](PHASE2B_ARCHITECTURE.md), [PHASE2B_IMPLEMENTATION_PLAN.md](PHASE2B_IMPLEMENTATION_PLAN.md)

Base path: `/api/v1`. "Slice" is the step in the implementation plan that builds the route.

## 1. Route inventory

| # | Route | Purpose | Status | Slice |
| --- | --- | --- | --- | --- |
| – | `GET /health` | Is the Worker responding? | **Exists** | – |
| – | `GET /diagnostics/live`, `GET /diagnostics/cpu/:workload` | Phase 1 measurements | **Exists, temporary** | Removed when Phase 1 closes |
| 1 | `GET /me` | Profile and preferences | New, in approved design | 1 |
| 2 | `PATCH /me` | Change name or job title | New | 1 |
| 3 | `PATCH /me/preferences` | Change preferences | New, in approved design | 1 |
| 4 | `GET /workspaces` | List workspaces | New | 1 |
| 5 | `POST /workspaces` | Create one | New | 1 |
| 6 | `PATCH /workspaces/:id` | Rename one | New | 1 |
| 7 | `GET /overview` | Dashboard metrics | New | 2 |
| 8 | `GET /status` | Health of each service | New | 2 |
| 9 | `GET /incidents` | List, filter, search | New, in approved design | 2 |
| 10 | `GET /incidents/:id` | Incident detail | New, in approved design | 2 |
| 11 | `PATCH /incidents/:id` | Change status, severity, or note | New, in approved design | 2 |
| 12 | `POST /incidents/:id/investigations` | Investigate again | New, in approved design | 5 |
| 13 | `GET /investigations` | List runs | New | 2 |
| 14 | `GET /investigations/:id` | One run with results | New, in approved design | 2 |
| 15 | `POST /investigations/:id/cancel` | Cancel a run | New, in approved design | 5 |
| 16 | `POST /investigations/:id/clarification` | Answer a question | New, in approved design | 5 |
| 17 | `GET /conversations` | List conversations | New, in approved design | 2 |
| 18 | `POST /conversations` | Create one | New, in approved design | 2 |
| 19 | `GET /conversations/:id` | Conversation with latest messages | New | 2 |
| 20 | `DELETE /conversations/:id` | Delete, keeping its incident | New, in approved design | 2 |
| 21 | `GET /conversations/:id/messages` | Older messages | New, in approved design | 2 |
| 22 | `POST /conversations/:id/messages` | Send a message | New, in approved design | 2, then 5 |
| 23 | `GET /notifications` | Recent events | New | 2 |
| 24 | `POST /notifications/read` | Mark all as read | New | 2 |
| 25 | `GET /conversations/:id/live` | WebSocket | New, in approved design | 7 |

**Approved earlier, but not needed now:** `PATCH /conversations/:id` (no screen renames a conversation) and `GET /investigations/:id/report` (the interface creates the Markdown itself).

## 2. Screens to routes

| Screen or component | Interface method today | Routes | Change in the interface |
| --- | --- | --- | --- |
| Overview metrics and charts | `getOverview` | 7 | None in shape |
| Overview recent incidents | `listIncidents` | 9 | Severity can be empty |
| Overview workflow activity | `listInvestigations` | 13 | Ask for 5 runs, not all |
| System health | `listServiceHealth`, `fetchHealth` | `/health`, 8 | Add an "unknown" state. Remove "Simulated." in live mode. |
| Incidents list | `listIncidents` | 9 | Severity and category can be empty |
| Incident detail | `getIncident` | 10, 14 | Load the outputs of the selected run. Build the timeline from recorded times. |
| Incident status, severity, resolve | `updateIncident` | 11 | None |
| **Investigate again** | Missing | 12 | New button |
| Workflow monitor list | `listInvestigations` | 13 | Paged |
| Workflow run detail | `getInvestigation`, `getIncident` | 14, 10 | Engine status, **cancel**, **answer** |
| Investigation history | `listInvestigations` | 13 | Ask the server for finished runs only |
| Assistant list | `listConversations` | 17 | Replace "This session" with dates |
| Assistant thread | `getConversation` | 19, 21 | Load older messages |
| Assistant composer | `createConversation`, `sendMessage` | 18, 22 | Send the workspace and a client message ID. Use the returned result. |
| Investigation card | `getIncident` | 14, 10 | Show the run named in the message, not the incident's best run |
| Delete conversation | `deleteConversation` | 20 | None. The wording is already right. |
| Knowledge base and article | `listArticles`, `getArticle` | None | Stays bundled and labelled as sample content |
| Related incidents on an article | `listIncidents` | 9 | Limit to the latest 100 |
| Command search | Both lists, filtered in the browser | 9, 13 | Search on the server after a short typing delay |
| Notifications | `listNotifications`, `markNotificationsRead` | 23, 24 | None |
| Workspace selector | `listWorkspaces` | 4 | Remember a valid workspace. The stored demo value `platform` will not exist. |
| Settings, Profile | Local storage | 1, 2 | Save to the server. Show the sign-in email. |
| Settings, Workspace | `listWorkspaces` plus 2 list calls each | 4, 5, 6 | Counts come with the list. Add create and rename. |
| Settings, AI and Memory | Local storage | 1, 3 | Save to the server |
| Settings, Notifications | Local storage | None | Stays on the device, because it only filters the bell menu |
| Settings, Application | Local storage | 3 for the time zone | Theme, density, and motion stay on the device |

## 3. Rules for every route

**Authentication.** Every route except `/health` needs a verified Access token in `Cf-Access-Jwt-Assertion`. The server finds or creates the user from the email. No route accepts a user ID from the client.

**Ownership.** Every query filters by the signed-in user. A record that belongs to someone else returns 404, exactly like one that does not exist. The same applies to a `workspaceId`.

**State-changing requests** also need `Content-Type: application/json`, a matching `Origin`, and a body of at most 64 KB. Unknown fields are rejected.

**The client** sends `X-Requested-With: XMLHttpRequest`, so that Access returns 401 instead of a redirect when the session has expired.

**IDs** are UUIDs. **Times** are Unix milliseconds.

### Errors

Every error uses the format that already exists in `src/shared/api.ts`:

```json
{ "error": { "code": "not_found", "message": "That resource does not exist.", "requestId": "…" } }
```

| Status | Code | When | Applies to |
| --- | --- | --- | --- |
| 400 | `validation_failed` | Invalid query, path, or body. `fields` names each problem. | All |
| 401 | `unauthenticated` | No valid token | All except `/health` |
| 403 | `origin_not_allowed` | Wrong or missing `Origin` | State-changing routes, WebSocket |
| 404 | `not_found` | Missing, or owned by someone else | All with an ID |
| 409 | `investigation_active` | The incident already has an active run | 12 |
| 409 | `investigation_finished` | Nothing left to cancel | 15 |
| 409 | `not_waiting_for_input` | Already answered, timed out, or cancelled | 16 |
| 409 | `name_taken` | The workspace name is in use | 5, 6 |
| 409 | `workspace_limit_reached` | The user already has 20 workspaces | 5 |
| 413 | `payload_too_large` | Body over 64 KB | State-changing routes |
| 415 | `unsupported_media_type` | Not JSON | State-changing routes |
| 429 | `rate_limited` | Too many requests in a minute | State-changing routes |
| 429 | `daily_limit_reached` | The AI budget for the day is used up | 12, 22 |
| 500 | `internal_error` | Unexpected failure. Details go only to the log, as an ID and an error name. | All |

A signed-out request gets 401 for every path except `/health`, even one that does not exist. Codes are added to `src/shared/api.ts` in the slice that first uses them. The per-route lists below name only the errors specific to that route.

**A failed AI call is not an HTTP error.** The request that started the run has already succeeded, so the failure is recorded on the run:

| Run error code | Meaning |
| --- | --- |
| `ai_unavailable` | The model was at capacity or timed out after all retries |
| `ai_limit_reached` | Cloudflare refused the call because the allocation is used up (`4006` or `3036`) |
| `ai_invalid_output` | Two replies in a row failed validation |
| `evidence_too_long` | The evidence did not fit, even after shortening |
| `execution_stopped` | Cloudflare stopped the Workflow without a result |
| `internal_error` | Anything else |

## 4. Shared types

These become Zod schemas in `src/shared`. They keep the names the interface already uses. The stage outputs come from `src/shared/stages.ts`, which does not change.

```ts
type Severity = "sev1" | "sev2" | "sev3" | "sev4";
type Category = Classification["category"];
type IncidentStatus = "open" | "investigating" | "mitigated" | "resolved";
type RunStatus = "queued" | "running" | "waiting_for_input" | "completed" | "failed" | "cancelled";
type Page<T> = { items: T[]; total: number };

type Incident = {
  id: string;
  number: number; // shown as INC-1045
  workspaceId: string;
  conversationId: string | null; // null once the conversation was deleted
  title: string;
  description: string;
  status: IncidentStatus;
  severity: Severity | null; // null until classified
  category: Category | null;
  affectedServices: string[];
  resolutionNote: string | null;
  createdAt: number;
  updatedAt: number;
  resolvedAt: number | null;
};

type EvidenceItem = {
  label: string;
  source: "user_report" | "log_excerpt" | "clarification" | "past_incident" | "preference";
  sourceIncidentId: string | null; // set for past incidents
  content: string;
  shortened: boolean; // added in slice 4, with the code that shortens evidence
  removed: boolean; // the text was deleted with its conversation
};

type StepSummary = {
  key: StepKey;
  status: "pending" | "running" | "completed" | "failed";
  attempt: number;
  summary: string | null;
  startedAt: number | null;
  finishedAt: number | null;
};

// Used in lists. It carries no stage outputs.
type RunSummary = {
  id: string;
  incidentId: string;
  runNumber: number;
  status: RunStatus;
  currentStep: StepKey | null;
  steps: StepSummary[]; // always five, in order
  pendingQuestion: string | null;
  error: { code: string; message: string } | null;
  summary: string | null;
  createdAt: number;
  finishedAt: number | null;
};

type Run = Omit<RunSummary, "steps"> & {
  steps: (StepSummary & { output: StageOutput | null })[];
  // Added in slice 5. What Cloudflare reports. Null once the run has finished, and always null for demo runs.
  execution: { status: string; checkedAt: number } | null;
};

type Message = {
  id: string;
  seq: number;
  role: "user" | "assistant";
  kind: "text" | "investigation" | "clarification" | "error";
  content: string;
  incidentId: string | null;
  investigationId: string | null;
  createdAt: number;
};

type Preferences = {
  responseDetail: "brief" | "standard" | "detailed";
  timezone: string;
  techStack: string[]; // up to 30 items of 40 characters
  customContext: string; // up to 2,000 characters
  askClarifications: boolean;
  usePastIncidents: boolean;
};
type User = { email: string; displayName: string; jobTitle: string; preferences: Preferences };
type Workspace = { id: string; name: string; incidents: number; active: number };
```

`shortened` is found from a fixed marker that the server puts where it removed text, so it needs no column.

## 5. Routes

### Profile and settings

#### 1. `GET /me`

| | |
| --- | --- |
| Request | None |
| Response 200 | `User` |
| Database | On first sign-in, one batch inserts the user, default preferences, and a workspace named "My workspace". Otherwise it reads `users` and `user_preferences`. `last_seen_at` is updated at most once an hour. |
| Errors | Common only |

`displayName` defaults to the part of the email before the `@`.

#### 2. `PATCH /me`

| | |
| --- | --- |
| Request | `{ displayName?: string, jobTitle?: string }`. 1 to 60 and 0 to 60 characters. |
| Response 200 | `User` |
| Database | Update `users` |
| Errors | Common only |

#### 3. `PATCH /me/preferences`

| | |
| --- | --- |
| Request | Any subset of `Preferences`. The time zone must be one the runtime recognises. |
| Response 200 | `User` |
| Database | Update `user_preferences`, changing only the fields sent |
| Errors | Common only |

Notes pass through secret redaction. A change applies to the next run, not to one in progress.

#### 4. `GET /workspaces`

| | |
| --- | --- |
| Request | None |
| Response 200 | `{ items: Workspace[] }` |
| Database | `workspaces` by owner, with counts from `incidents` |
| Errors | Common only |

#### 5. `POST /workspaces` and 6. `PATCH /workspaces/:id`

| | |
| --- | --- |
| Request | `{ name: string }`, 1 to 60 characters |
| Response | 201 for create, 200 for rename, with `Workspace` |
| Database | Insert or update `workspaces`. At most 20 for each user. |
| Errors | 409 `name_taken`, 409 `workspace_limit_reached` |

There is no route to delete a workspace, because that would delete every incident in it.

### Dashboard

#### 7. `GET /overview?workspaceId&range`

| | |
| --- | --- |
| Request | `range`: `14d` or `8w` |
| Response 200 | The existing `Overview` type, unchanged |
| Database | Grouped counts from `incidents`, `investigations`, and `investigation_steps`, for this period and the one before |
| Errors | Common only |

Days start at midnight in the user's saved time zone. The rules match the demo: cancelled runs do not count towards the success rate, and an average without data is `null`, not zero. Incidents that are not classified yet count in the totals, but not by severity or category.

#### 8. `GET /status`

| | |
| --- | --- |
| Request | None |
| Response 200 | `{ items: { id: "database" \| "ai" \| "workflow", status: "operational" \| "degraded" \| "down" \| "unknown", detail: string }[], checkedAt: number }` |
| Database | The outcomes in `ai_calls` and `investigations` over the last hour, for the whole deployment. |
| Errors | Common only. If the database is down, sign-in fails first, so the answer is a 500. The interface treats that as `down`. |

This reports what EdgePilot itself observed. **It never calls the model to test it**, and it is not Cloudflare's service status. With no recent activity, the answer is `unknown`, not "operational". It returns no counts, because the data covers all users.

### Incidents

#### 9. `GET /incidents`

| | |
| --- | --- |
| Request | `workspaceId`, `q?` (up to 100 characters), `severity?` and `status?` (repeatable), `sort?` (`newest`, `oldest`, `severity`, `updated`), `page?`, `pageSize?` (1 to 100, default 10) |
| Response 200 | `Page<Incident>`, with descriptions cut to 300 characters |
| Database | `incidents` by workspace: one query for the page and one for the total |
| Errors | Common only |

Every word of `q` must appear in the title, description, services, category, or number. Incidents that are not classified sort last by severity.

#### 10. `GET /incidents/:id`

| | |
| --- | --- |
| Request | None |
| Response 200 | `Incident & { evidence: EvidenceItem[], investigations: RunSummary[], related: Incident[] }` |
| Database | `incidents`, `evidence_items`, `investigations`, `investigation_steps`, and a full-text search for up to 4 related incidents |
| Errors | Common only |

The interface builds the timeline from these recorded times.

#### 11. `PATCH /incidents/:id`

| | |
| --- | --- |
| Request | `{ status?, severity?, resolutionNote? }`. The note is up to 2,000 characters and is only allowed when the incident is, or becomes, resolved. |
| Response 200 | `Incident` |
| Database | One batch: update `incidents`, then rebuild its `incident_search` entry. Resolving sets `resolved_at`. Reopening clears it and the note. |
| Errors | Common only |

A severity chosen by a person is kept. A later run does not overwrite it.

#### 12. `POST /incidents/:id/investigations`

| | |
| --- | --- |
| Request | `{}` |
| Response 202 | `RunSummary` with status `queued` |
| Database | Check the daily budget. Insert `investigations` with the next `run_number`, and an assistant message that points to the run, if the conversation still exists. Then create the Workflow instance. |
| Errors | 409 `investigation_active`, 429 `daily_limit_reached` |

The database index guarantees a single active run, even if two requests arrive together. The earlier run is kept.

### Workflow runs

#### 13. `GET /investigations`

| | |
| --- | --- |
| Request | `workspaceId`, `q?`, `status?`, `severity?`, `since?`, `page?`, `pageSize?` (1 to 100, default 20) |
| Response 200 | `Page<RunSummary & { incident: Incident }>` |
| Database | `investigations` joined to `incidents`, then the steps of that page without `output` |
| Errors | Common only |

Serves the workflow monitor, the history, and the overview. `q` also searches the stage summaries.

#### 14. `GET /investigations/:id`

| | |
| --- | --- |
| Request | None |
| Response 200 | `Run & { incident: Incident }` |
| Database | `investigations`, `investigation_steps` with outputs, `incidents` |
| Cloudflare | For an active run that has not changed for 60 seconds, `instance.status()`, which can correct the record |
| Errors | Common only. If the status check fails, `execution.status` is `unknown` and the response is still 200. |

**Polled** every 2 seconds for the first minute of a visible active run, then every 5 seconds. Polling stops when the run finishes or the tab is hidden.

#### 15. `POST /investigations/:id/cancel`

| | |
| --- | --- |
| Request | `{}` |
| Response 202 | `RunSummary` with status `cancelled` |
| Database | Set `cancelled` only if the run is active, then call `instance.terminate()` |
| Errors | 409 `investigation_finished` |

If terminating fails, the run stays cancelled, because later saves check its status.

#### 16. `POST /investigations/:id/clarification`

| | |
| --- | --- |
| Request | `{ answer: string }`, 1 to 5,000 characters |
| Response 202 | `RunSummary` with status `running` |
| Database | One batch: change the status only if it is `waiting_for_input`, add the answer as `clarification` evidence, and add the user's message. Then `instance.sendEvent()`. |
| Errors | 409 `not_waiting_for_input` |

If the event cannot be delivered, the answer is still stored. The Workflow finds it when its wait times out.

### Conversations

#### 17. `GET /conversations`

| | |
| --- | --- |
| Request | `workspaceId?`, `page?`, `pageSize?` (default 50) |
| Response 200 | `Page<{ id, workspaceId, title, updatedAt }>` |
| Database | `conversations` by user, newest first |
| Errors | Common only |

#### 18. `POST /conversations`

| | |
| --- | --- |
| Request | `{ workspaceId: string, title: string }`. The title is 1 to 80 characters. |
| Response 201 | `{ id, workspaceId, title, updatedAt }` |
| Database | Insert `conversations` |
| Errors | Common only |

#### 19. `GET /conversations/:id`

| | |
| --- | --- |
| Request | None |
| Response 200 | `{ id, workspaceId, title, updatedAt, messages: Message[], hasMore: boolean }`, with the latest 50 messages in order |
| Database | `conversations`, `messages` |
| Errors | Common only |

#### 20. `DELETE /conversations/:id`

| | |
| --- | --- |
| Request | None. An `Origin` check still applies. |
| Response 204 | Empty |
| Database | One batch: cancel an active run, erase the text of evidence copied from this conversation's messages, then delete the conversation. Messages are removed by cascading. The incident, its runs, its reports, its evidence labels, and its search entry stay. |
| Errors | Common only |

#### 21. `GET /conversations/:id/messages?before&limit`

| | |
| --- | --- |
| Request | `before`: a sequence number. `limit`: 1 to 100, default 50. |
| Response 200 | `{ items: Message[], hasMore: boolean }` |
| Database | `messages` by conversation and `seq` |
| Errors | Common only |

#### 22. `POST /conversations/:id/messages`

| | |
| --- | --- |
| Request | `{ clientMessageId: string, content: string }`. A UUID, and 1 to 20,000 characters. |
| Response 202 | `{ message: Message, result: "investigation_started" \| "answer_accepted" \| "reply_pending" \| "saved", investigationId: string \| null }` |
| Database | Redact, then one batch as described in the architecture, section 6. Then create or wake the Workflow. |
| Errors | 429 `daily_limit_reached`, in which case nothing is saved and the text stays in the box |

- **Sending the same `clientMessageId` again** returns the original result and starts nothing new.
- **`saved`** means that the message was stored and nothing else happened. The interface must say so, and must not imply that an answer is coming.
- In slice 2 the route always returns `saved`. Investigations start in slice 5, and `reply_pending` arrives in slice 7.

### Notifications

#### 23. `GET /notifications`

| | |
| --- | --- |
| Request | None. It covers all of the user's workspaces, because reading is recorded per user. |
| Response 200 | `{ items: Notification[] }`, the latest 30 from the last 14 days, in the existing type |
| Database | Calculated from `investigations` (completed, failed, waiting) and `incidents` (sev1). An item is read if it is older than `users.notifications_read_at`. |
| Errors | Common only |

#### 24. `POST /notifications/read`

| | |
| --- | --- |
| Request | `{ before: number }`, the time of the newest item shown, so that newer ones stay unread |
| Response 204 | Empty |
| Database | Raise `users.notifications_read_at`. It never goes backwards or past the current time. |
| Errors | Common only |

### Live updates, last slice

#### 25. `GET /conversations/:id/live`

| | |
| --- | --- |
| Request | WebSocket upgrade from the same origin |
| Response 101 | Server-to-client messages only: `{ type: "changed" }`, `{ type: "reply.delta", messageId, offset, text }`, `{ type: "reply.done", messageId }`, `{ type: "reply.failed", messageId, code }` |
| Database | Ownership check before the Durable Object is contacted |
| Errors | 401, 403, 404, 426 `upgrade_required`. Closes with 4401 when the session expires. |

`changed` tells the interface to reload through REST. This replaces the event log and replay in the approved design, because polling and reloading already recover anything missed.

### Knowledge base

No route. If articles become editable later, the smallest useful contract is `GET /articles`, `GET /articles/:slug`, and create, update, and delete routes, with one `articles` table per workspace. That needs an authoring screen, which does not exist.

## 6. Coverage check

- All 17 data methods in `EdgePilotApi` are covered: 15 by routes above, and 2 (`listArticles`, `getArticle`) by bundled content.
- Four actions have routes but no control in the interface yet: investigate again, cancel, answer, and creating or renaming a workspace.
- `getOverview`, `listServiceHealth`, `listNotifications`, and `listWorkspaces` are marked "No route planned" in `src/client/api/types.ts`. Those comments will be out of date after approval.
