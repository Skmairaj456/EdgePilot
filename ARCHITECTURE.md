# EdgePilot Architecture

**Status:** approved on 2026-12-16 with a single Worker. Progress is tracked in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).
**Verified against:** official Cloudflare documentation and published npm packages on 2026-12-15 (UTC).

EdgePilot is an incident management platform. An engineer describes an incident in plain language. EdgePilot runs a durable five-stage investigation, shows progress live, and produces a structured report. It remembers earlier incidents and uses them in later investigations.

## 1. Approved decisions

| # | Decision | Choice | Why |
| --- | --- | --- | --- |
| 1 | Frontend hosting | **One Worker with Static Assets, instead of Cloudflare Pages** | This changes your stated stack. Pages cannot define Durable Objects or Workflows, so it would need a second Worker. Cloudflare's Pages documentation tells new applications to start with Workers. See [section 4](#4-deployment-topology). |
| 2 | Tooling | `cf` CLI with `cloudflare.config.ts` | Cloudflare documents `cf` for new projects, and Vite plugin v2 does not work with Wrangler. The CLI is young (1.1.0). |
| 3 | Sign-in | Cloudflare Access on the hostname | No password handling in our code, and it works on a `workers.dev` hostname. |
| 4 | Plan | Workers Paid for any shared demo | The free AI allocation covers about six investigations a day. See [section 11](#11-capacity-and-cost). |

Every other choice below can be changed later without restructuring.

## 2. Repository inspection

| Finding | Detail | Action |
| --- | --- | --- |
| Project folder is empty | No source, configuration, or package files | Greenfield build |
| Repository | https://github.com/Skmairaj456/EdgePilot exists and is empty: no commits, branches, or files | Nothing to migrate or preserve |
| Git was pointing at the wrong project | The folder had no repository, so Git resolved to the Windows home folder and an unrelated remote | **Fixed.** The folder is now its own repository on `main`, with `origin` set to EdgePilot. Nothing has been committed or pushed. |
| Folder is synced by OneDrive | `node_modules` and local database files would be synced and can be locked mid-write | Move the project to a path such as `C:\dev\edgepilot` |
| Node.js is v25.0.0 | `cf` 1.1.0 requires `^22.23.0 \|\| ^24.22.0 \|\| ^26.12.0`. Vitest 5 also excludes Node 25. | Install Node 24 LTS (24.22 or later) |
| Wrangler and pnpm are not installed | npm 11.6.2 is available | Use npm, with `cf` as a development dependency |

## 3. System overview

```mermaid
flowchart LR
  UI["React SPA"]
  ACCESS["Cloudflare Access"]
  subgraph W["EdgePilot Worker (one deployment)"]
    ASSETS["Static Assets"]
    API["HTTP API (Hono)"]
    ROOM["ConversationRoom<br/>Durable Object"]
    WF["InvestigationWorkflow<br/>Workflow"]
    AIS["AI service module"]
  end
  D1[("D1")]
  AI["Workers AI<br/>Llama 3.3 70B"]

  UI --> ACCESS
  ACCESS --> ASSETS
  ACCESS -->|"REST and WebSocket"| API
  API -->|RPC| ROOM
  API --> D1
  ROOM -->|"create instance"| WF
  WF -->|"progress by RPC"| ROOM
  ROOM --> AIS
  WF --> AIS
  AIS --> AI
  ROOM --> D1
  WF --> D1
  ROOM -->|"live events"| UI
```

### One owner for each kind of state

| State | Owner | Reason |
| --- | --- | --- |
| Durable business records | **D1** | Queryable across conversations, and survives everything else |
| Live coordination: sockets, message order, event replay, pending chat jobs | **Durable Object** | One single-threaded instance per conversation |
| Execution progress and retries | **Workflow** | Survives restarts and resumes at the last completed step |
| Inference | **AI service** | Stateless, with no storage access |

D1 is the system of record. If a Durable Object's storage were lost, only replay of recent live events would be affected.

### Component responsibilities

- **HTTP API:** authentication, validation, ownership checks, rate limits, and reads from D1. It holds no state.
- **`ConversationRoom`:** assigns message sequence numbers, writes messages to D1, runs chat replies, and broadcasts events. There is one instance per conversation, addressed with `getByName(conversationId)`.
- **`InvestigationWorkflow`:** runs the five stages and writes results to D1. There is one instance per investigation.
- **AI service:** prompts, schemas, validation, error classification, and token budgets.

### Client structure

| Folder in `src/client` | Holds |
| --- | --- |
| `api/` | The `EdgePilotApi` interface, its types, and its implementations. Screens never call `fetch`. |
| `demo/` | Demo data. Only the demo implementation reads it. |
| `lib/` | Logic without React, such as metrics, run timing, and report export |
| `components/`, `pages/` | Display. Filters live in the URL, and device preferences in local storage. |

Today the only implementation is the demo one. It keeps changes in memory, and they are lost on reload. A REST implementation will replace it.

The Content-Security-Policy blocks `data:` URLs and code generation. Fonts are therefore never embedded in the stylesheet, and Zod's code generation is turned off in the browser.

## 4. Deployment topology

### Recommended: one Worker with Static Assets

The Vite build and the Worker deploy as one unit. `/api/*` runs the Worker, and everything else serves static files with a single-page-application fallback.

### Alternative: Cloudflare Pages plus a Worker

If Pages is a fixed requirement, it works like this:

- Pages hosts the SPA and one catch-all Pages Function at `functions/api/[[path]].ts`.
- That function forwards requests through a service binding to a separate API Worker, which holds the Durable Object, Workflow, D1, and AI bindings.
- All backend design in this document stays the same.

| | One Worker | Pages plus Worker |
| --- | --- | --- |
| Deployments | 1 | 2, in order, with possible version mismatch |
| Configuration files | 1 | 2 |
| Toolchain | `cf` | `cf` for the Worker, Wrangler for Pages |
| Local development | One command | Two processes |
| WebSocket path | Browser to Worker to Durable Object | One more hop, which must be tested first |
| Cloudflare guidance for new apps | Recommended | Pages is still supported |

## 5. Cloudflare service integration

### 5.1 Configuration

This configuration was built and type-checked in a throwaway probe ([section 13](#13-verification-record)). `dev.remote` was added in Phase 1, because the test tooling could not reach Workers AI without it.

```ts
// cloudflare.config.ts
import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "edgepilot",
    entrypoint,
    compatibilityDate: "2026-12-15",
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    exports: {
      ConversationRoom: exports.durableObject({ storage: "sqlite" }),
      InvestigationWorkflow: exports.workflow({ name: "edgepilot-investigation" }),
    },
    env: {
      AI: bindings.ai({ dev: { remote: true } }),
      DB: bindings.d1({ id: "<DATABASE_ID>", name: "edgepilot" }),
      ACCESS_TEAM_DOMAIN: bindings.text("<TEAM>.cloudflareaccess.com"),
      ACCESS_AUD: bindings.text("<AUDIENCE_TAG>"),
      CHAT_LIMITER: bindings.rateLimit({
        namespace: "1001",
        simple: { limit: 20, period: 60 },
      }),
    },
    previewUrls: false,
    observability: { enabled: true },
  },
});
```

The Durable Object and Workflow are reached through `ctx.exports.ConversationRoom` and `ctx.exports.InvestigationWorkflow`. Binding them to their own Worker by name also runs, but types the Durable Object stub as `undefined`.

### 5.2 Workers AI

- **Model:** `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. It is in the current catalog and on the JSON Mode supported list.
- **Context window:** 24,000 tokens for input and output together.
- **Structured calls:** `response_format: { type: "json_schema", json_schema }`.
- **Chat replies:** `stream: true`, which returns server-sent events.

Documented behaviour that shapes the design:

| Fact | Consequence |
| --- | --- |
| JSON Mode does not support streaming | Investigation stages are not streamed. They show stage-level progress. Only chat text streams. |
| Schema compliance is not guaranteed. The API can return `JSON Mode couldn't be met`. | Every result is validated with Zod, with one repair attempt |
| `max_tokens` defaults to 256 | Every call sets it explicitly, or reports would be cut off |
| JSON Mode examples return `response` as an object, while the published types say `string` | The parser accepts both |
| JSON Mode constrains the reply but does not explain the fields to the model. Live replies contained fragments such as `":{"` in place of text. | The prompt includes the JSON Schema, earlier findings are sent as an outline instead of JSON, and validation rejects text with no letters or numbers |
| Errors carry their code only at the start of `message`, for example `AiError: 4006: …`. There is no `code` property. | One function reads the code from the message. Nothing else inspects provider text. |
| A used-up daily allocation returned **`4006`**, while the documentation lists `3036` | Both codes are treated as not retryable |
| A prompt that is too long fails with `5021` or `8007`. Neither is in the documented error list. | Shorten the evidence and try once more |
| A prompt that fits, but leaves too little room for `max_tokens`, is accepted without a warning | The budget must count input and output together |
| A reply cut off by `max_tokens` arrives as text with `finish_reason: "length"` | Report it as cut off, instead of sending it for repair |
| Local development calls the real model and is billed | Automated tests use a fake AI service |

### 5.3 Workflows

The instance ID equals the investigation ID, so a duplicate create is detected (`instance.already_exists`) and treated as success. Stage details are in [section 7](#7-investigation-workflow).

Progress is pushed from Workflow steps to the Durable Object by RPC. `WorkflowInstance.subscribe()` also exists, but it needs a consumer to stay connected, which would keep the Durable Object awake and billed.

### 5.4 Durable Objects

- SQLite storage, which is the only option for new classes.
- The WebSocket Hibernation API (`ctx.acceptWebSocket`), so idle conversations cost no duration charges.
- Connection identity is kept with `serializeAttachment` (16,384-byte limit), because memory is cleared on hibernation.
- Chat replies run from an **alarm**, not from the incoming request. Alarms run at least once and retry on failure, so an accepted message still gets a reply if the object restarts.
- Each object has **one** alarm. It must serve both chat jobs and closing sockets whose session has expired, so due times are kept in storage and the alarm is always set to the earliest.

### 5.5 D1

- Plain SQL migrations and a small repository layer. There is no ORM, because the schema is small and full-text search needs raw SQL anyway.
- The database is created once by hand and bound by ID. `cf deploy` can create a missing database, but it does not write the ID back to the configuration.
- Multi-row changes use `db.batch()`, which is transactional.
- FTS5 provides similar-incident search without adding another service.

## 6. Data model

```mermaid
erDiagram
  users ||--o| user_preferences : has
  users ||--o{ conversations : owns
  users ||--o{ incidents : owns
  conversations ||--o{ messages : contains
  conversations ||--o{ incidents : raises
  incidents ||--o{ messages : "referenced by"
  incidents ||--o{ evidence_items : has
  incidents ||--o{ investigations : "investigated by"
  investigations ||--o{ investigation_steps : runs
  investigations ||--o| reports : produces
  investigations ||--o{ ai_calls : records
```

A conversation can raise several incidents. An incident can be investigated more than once, and each run is kept.

```sql
-- migrations/0001_init.sql
-- IDs are UUID text. Timestamps are Unix milliseconds.

CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  display_name  TEXT,
  created_at    INTEGER NOT NULL,
  last_seen_at  INTEGER NOT NULL
) STRICT;

CREATE TABLE user_preferences (
  user_id             TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  response_detail     TEXT NOT NULL DEFAULT 'standard'
                      CHECK (response_detail IN ('brief','standard','detailed')),
  timezone            TEXT NOT NULL DEFAULT 'UTC',
  tech_stack          TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tech_stack)),
  custom_context      TEXT NOT NULL DEFAULT '' CHECK (length(custom_context) <= 2000),
  ask_clarifications  INTEGER NOT NULL DEFAULT 1 CHECK (ask_clarifications IN (0,1)),
  updated_at          INTEGER NOT NULL
) STRICT;

CREATE TABLE conversations (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_conversations_user ON conversations(user_id, updated_at DESC);

CREATE TABLE incidents (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id  TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  title            TEXT NOT NULL,
  description      TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'open'
                   CHECK (status IN ('open','investigating','mitigated','resolved')),
  severity         TEXT CHECK (severity IN ('sev1','sev2','sev3','sev4')),
  category         TEXT,
  affected_services TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(affected_services)),
  resolution_note  TEXT,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  resolved_at      INTEGER
) STRICT;
CREATE INDEX idx_incidents_user_status ON incidents(user_id, status, created_at DESC);
CREATE INDEX idx_incidents_conversation ON incidents(conversation_id);

CREATE TABLE messages (
  id                 TEXT PRIMARY KEY,
  conversation_id    TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  incident_id        TEXT REFERENCES incidents(id) ON DELETE SET NULL,
  seq                INTEGER NOT NULL,
  client_message_id  TEXT,
  role               TEXT NOT NULL CHECK (role IN ('user','assistant','system')),
  kind               TEXT NOT NULL DEFAULT 'text'
                     CHECK (kind IN ('text','investigation','clarification','error')),
  content            TEXT NOT NULL,
  payload            TEXT CHECK (payload IS NULL OR json_valid(payload)),
  created_at         INTEGER NOT NULL,
  UNIQUE (conversation_id, seq),
  UNIQUE (conversation_id, client_message_id)
) STRICT;

CREATE TABLE evidence_items (
  id           TEXT PRIMARY KEY,
  incident_id  TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  label        TEXT NOT NULL,
  source       TEXT NOT NULL
               CHECK (source IN ('user_report','log_excerpt','clarification','past_incident','preference')),
  source_ref   TEXT,
  content      TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  UNIQUE (incident_id, label)
) STRICT;

CREATE TABLE investigations (
  id            TEXT PRIMARY KEY,
  incident_id   TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  run_number    INTEGER NOT NULL,
  status        TEXT NOT NULL DEFAULT 'queued'
                CHECK (status IN ('queued','running','waiting_for_input','completed','failed','cancelled')),
  current_step  TEXT,
  pending_question TEXT,
  error_code    TEXT,
  error_message TEXT,
  created_at    INTEGER NOT NULL,
  started_at    INTEGER,
  finished_at   INTEGER,
  UNIQUE (incident_id, run_number)
) STRICT;
-- At most one active investigation per incident, enforced by the database.
CREATE UNIQUE INDEX uq_investigations_active ON investigations(incident_id)
  WHERE status IN ('queued','running','waiting_for_input');

CREATE TABLE investigation_steps (
  investigation_id  TEXT NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
  step_key          TEXT NOT NULL CHECK (step_key IN
                    ('classification','context','root_cause','resolution','report')),
  status            TEXT NOT NULL CHECK (status IN ('running','completed','failed')),
  attempt           INTEGER NOT NULL DEFAULT 1,
  summary           TEXT,
  output            TEXT CHECK (output IS NULL OR json_valid(output)),
  error_code        TEXT,
  started_at        INTEGER NOT NULL,
  finished_at       INTEGER,
  PRIMARY KEY (investigation_id, step_key)
) STRICT;

CREATE TABLE reports (
  id                TEXT PRIMARY KEY,
  investigation_id  TEXT NOT NULL UNIQUE REFERENCES investigations(id) ON DELETE CASCADE,
  incident_id       TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  summary           TEXT NOT NULL,
  body              TEXT NOT NULL CHECK (json_valid(body)),
  schema_version    INTEGER NOT NULL DEFAULT 1,
  created_at        INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_reports_incident ON reports(incident_id, created_at DESC);

-- Usage and reliability metadata only. Prompts and outputs are never stored here.
CREATE TABLE ai_calls (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  investigation_id   TEXT REFERENCES investigations(id) ON DELETE SET NULL,
  task               TEXT NOT NULL,
  model              TEXT NOT NULL,
  prompt_version     TEXT NOT NULL,
  outcome            TEXT NOT NULL CHECK (outcome IN ('ok','repaired','failed')),
  error_code         TEXT,
  prompt_tokens      INTEGER,
  completion_tokens  INTEGER,
  latency_ms         INTEGER NOT NULL,
  created_at         INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_ai_calls_user ON ai_calls(user_id, created_at DESC);

CREATE VIRTUAL TABLE incident_search USING fts5(
  incident_id UNINDEXED,
  user_id     UNINDEXED,
  title, description, root_cause, resolution
);
```

Notes:

- `incident_search` is written by the Workflow's final step, in the same batch as the report. Only completed investigations become memory. It has no foreign key, so incident deletion removes its row explicitly in the same batch.
- D1 cannot export a database that contains virtual tables. Backups drop and rebuild `incident_search`, or use D1 Time Travel.
- **Durable Object storage** holds two small tables. `events` is the recent replay log, limited to the latest 500 rows. `jobs` holds pending chat work with pre-generated IDs, so a retry cannot create duplicates.

### What "memory" means here

| Memory | Stored in | Used for |
| --- | --- | --- |
| Conversation history | `messages` | The most recent turns that fit the token budget |
| Previous incidents | `incident_search`, then `incidents` and `reports` | Up to three similar past incidents, cited as evidence |
| Preferences | `user_preferences` | Tech stack, level of detail, and standing context |
| Incident context | `evidence_items` | Labelled facts (`E1`, `E2`) that every conclusion must cite |

## 7. Investigation workflow

```mermaid
sequenceDiagram
  actor U as Engineer
  participant API
  participant R as ConversationRoom
  participant W as Workflow
  participant AI as Workers AI
  participant D as D1

  U->>API: POST message
  API->>R: submitMessage
  R->>D: save message
  R-->>U: 202 Accepted
  Note over R: alarm runs the job
  R->>AI: route intent
  R->>D: create incident, evidence, investigation
  R->>W: create instance
  loop five stages
    W->>R: stage started
    W->>AI: structured call
    W->>D: save stage result
    W->>R: stage completed
    R-->>U: live event
  end
  W->>D: save report, index incident
  W->>R: investigation completed
  R-->>U: report ready
```

### Stages

| Stage | Method | Structured output |
| --- | --- | --- |
| 1. Classification | AI | Title, severity, category, affected services, short rationale |
| 2. Context gathering | D1 search, then AI | Timeline, known facts, similar incidents, missing information |
| 3. Root cause analysis | AI | One to three ranked hypotheses, each with evidence labels, confidence (low, medium, high), and a way to confirm it |
| 4. Resolution planning | AI | Immediate, short-term, and preventive actions, each with risk and verification |
| 5. Report generation | AI summary plus assembly in code | Final report built from the saved stage outputs |

**Scope of context gathering.** EdgePilot analyses what the user provides, their preferences, and past incidents. It does not connect to live logs, metrics, or deployment systems, and the interface says so. A `ContextSource` interface allows those integrations later.

**Clarification pause.** If stage 2 finds critical information missing and the user allows questions, the Workflow asks one question and waits with `step.waitForEvent` for up to 10 minutes. On timeout it continues and records the gap in the report.

### Step structure and retries

Each stage has two Workflow steps:

1. `classification.run` marks the stage as running, calls the model, and returns validated output.
2. `classification.commit` saves the result to D1 and publishes the event.

If a database write fails, only the commit is retried, so the model call is not paid for twice. Writes are upserts keyed by investigation and stage. Events carry a unique key and duplicates are ignored.

| Failure | Handling |
| --- | --- |
| Model at capacity (`3040`) or timeout (`3007`) | Step retries: limit 3, delay 5 seconds, exponential backoff, 2-minute timeout |
| Output fails the schema | One repair call inside the same attempt, then a step retry |
| Daily AI allocation used up (`4006` observed, `3036` documented) | `NonRetryableError`, with a clear message |
| Prompt too long (`5021`, or `8007` mentioning context length) | Shorten the evidence and try once more |
| Invalid request or removed model (`5006`, `5007`, `5028`, other `8007`) | `NonRetryableError`, logged as a configuration fault |
| Retries exhausted | Final step marks the investigation failed and keeps completed stages, then rethrows so the instance shows as errored |
| Instance stopped without reporting | When a client connects or an alarm fires, the Durable Object compares D1 with `instance.status()` and corrects the record |

Inside Workflows, the AI service does not add its own transport retries. Only the Workflow retries, which avoids multiplying attempts. Chat replies have no Workflow, so there the AI service retries twice, and only before the first token is sent.

A user retry creates a **new** investigation with the next `run_number`, which preserves the failed run for review.

## 8. AI service

```ts
interface AiService {
  generateStructured<T>(task: StructuredTask<T>, input: TaskInput): Promise<StructuredResult<T>>;
  streamText(task: TextTask, input: TaskInput): AsyncIterable<string>;
}
```

- **Tasks are data.** Each task declares its prompt, Zod schema, token limits, temperature, and prompt version. Adding a stage does not change the service.
- **One schema definition.** Zod schemas produce the JSON Schema sent to the model through `z.toJSONSchema`, and validate what returns.
- **Typed errors.** `AiError` has a `code` and a `retryable` flag. Callers never inspect provider messages.
- **Intent routing.** Each message is classified as `new_incident`, `incident_update`, `clarification_answer`, or `question`. If routing fails, EdgePilot treats the message as a question and offers an explicit "Start investigation" action.

### Explanations without private reasoning

1. Schemas have no field for step-by-step reasoning. They ask for a short `rationale` and `evidence` labels.
2. Prompts tell the model to give conclusions and supporting evidence only.
3. Code checks that each cited label exists. Unknown labels are removed, and a hypothesis with no valid evidence is shown as "unsupported" with low confidence.

Confidence is a low, medium, or high label. A percentage would suggest precision the model does not have.

### Token budget per stage

| Call | Input limit | Output limit (`max_tokens`) |
| --- | --- | --- |
| Intent routing | 2,000 | 200 |
| Classification | 4,000 | 600 |
| Context | 10,000 | 1,200 |
| Root cause | 12,000 | 2,000 |
| Resolution | 10,000 | 2,000 |
| Report summary | 12,000 | 1,500 |
| Chat reply | 12,000 | 1,000 |

All totals stay under the 24,000-token window. No tokenizer runs in the Worker, so input is estimated from character count. Measured characters per token range from 1.4 (Base64) and 1.6 (UUIDs) through 2.6 (service logs) to 5.9 (English prose), so the usual figure of 4 is unsafe here. The estimate uses 2 characters per token, and a prompt that still proves too long is shortened and tried once more. Long logs keep their beginning, end, and error lines, and the interface says when text was shortened.

## 9. API contracts

Base path `/api/v1`. JSON bodies. Every route requires authentication except `/health`. Zod schemas in `src/shared` are used by both the server and the client.

### REST

| Method and path | Purpose | Success |
| --- | --- | --- |
| `GET /health` | Liveness check | 200 |
| `GET /me` | Current user and preferences | 200 |
| `PATCH /me/preferences` | Update preferences | 200 |
| `GET /conversations?cursor&limit` | List conversations | 200 |
| `POST /conversations` | Create a conversation | 201 |
| `PATCH /conversations/:id` | Rename | 200 |
| `DELETE /conversations/:id` | Delete with its incidents, after cancelling active work | 204 |
| `GET /conversations/:id/messages?before&limit` | Message history by sequence number | 200 |
| `POST /conversations/:id/messages` | Send a message | **202** |
| `GET /conversations/:id/live?after` | WebSocket upgrade | 101 |
| `GET /incidents?status&severity&q&cursor` | List and search incidents | 200 |
| `GET /incidents/:id` | Incident with evidence and investigations | 200 |
| `PATCH /incidents/:id` | Change status, severity, or resolution note | 200 |
| `POST /incidents/:id/investigations` | Start or retry an investigation | 202 |
| `GET /investigations/:id` | Status and stage results | 200 |
| `POST /investigations/:id/clarification` | Answer the pending question | 202 |
| `POST /investigations/:id/cancel` | Cancel | 202 |
| `GET /investigations/:id/report?format=json\|md` | Final report | 200 |

```ts
// POST /conversations/:id/messages
type SendMessageRequest = {
  clientMessageId: string; // UUID. Resending the same ID returns the original result.
  content: string;         // 1 to 20,000 characters
};
type SendMessageResponse = { messageId: string; seq: number };

// GET /investigations/:id
type InvestigationResponse = {
  id: string;
  incidentId: string;
  runNumber: number;
  status: "queued" | "running" | "waiting_for_input" | "completed" | "failed" | "cancelled";
  currentStep: StepKey | null;
  steps: Array<{
    key: StepKey;
    status: "pending" | "running" | "completed" | "failed";
    attempt: number;
    summary: string | null;
    output: unknown | null; // typed per stage in src/shared
    startedAt: number | null;
    finishedAt: number | null;
  }>;
  pendingQuestion: string | null;
  error: { code: string; message: string } | null;
};
type StepKey = "classification" | "context" | "root_cause" | "resolution" | "report";

// Every error response
type ErrorResponse = {
  error: { code: ErrorCode; message: string; requestId: string; fields?: Record<string, string> };
};
```

| Status | Codes |
| --- | --- |
| 400 | `validation_failed` |
| 401 | `unauthenticated` |
| 404 | `not_found` (also used for records owned by someone else) |
| 409 | `investigation_active`, `not_waiting_for_input` |
| 413 | `payload_too_large` |
| 429 | `rate_limited`, `daily_limit_reached` |
| 503 | `ai_unavailable` |
| 500 | `internal_error` |

### Live events

The WebSocket sends from server to client only. Commands use REST, so there is one path for validation and authorization.

```ts
type LiveEvent =
  // Durable: stored, numbered, and replayed after a reconnect
  | { v: 1; seq: number; type: "message.created"; data: Message }
  | { v: 1; seq: number; type: "incident.updated"; data: Incident }
  | { v: 1; seq: number; type: "investigation.updated"; data: InvestigationSummary }
  | { v: 1; seq: number; type: "step.updated"; data: StepUpdate }
  | { v: 1; seq: number; type: "clarification.requested"; data: { investigationId: string; question: string } }
  | { v: 1; seq: number; type: "report.ready"; data: { investigationId: string; reportId: string } }
  // Not stored
  | { v: 1; type: "snapshot"; data: { lastSeq: number; investigation: InvestigationResponse | null; draft: Draft | null } }
  | { v: 1; type: "reply.delta"; data: { messageId: string; offset: number; text: string } }
  | { v: 1; type: "reply.failed"; data: { messageId: string; code: ErrorCode } };
```

On reconnect, the client sends its last `seq` as `after` and receives the missed events. If that point is no longer in the log, it receives a `snapshot` and reloads history over REST. Text deltas are grouped into roughly 50 ms batches. `offset` lets the client detect a gap.

## 10. Security

| Risk | Control |
| --- | --- |
| Unauthenticated access | Cloudflare Access, plus JWT verification in the Worker with `jose` (signature, issuer, audience, expiry). Requests fail closed if configuration is missing. |
| Reading another user's data | Every repository method requires a `userId`. Ownership is checked before a Durable Object is contacted. |
| Cross-site WebSocket hijacking | The `Origin` header is checked on upgrade. Sockets close when the token expires, because Access checks only the upgrade request. |
| Public preview URLs | Switched off. Access on a hostname does not cover them. |
| Cross-site request forgery | State-changing routes require `application/json` and a matching `Origin`. No CORS headers are sent. |
| Prompt injection in logs | Untrusted text is delimited and labelled as data. The model has **no tools and no write access**, so the worst outcome is a misleading answer, which evidence checks help expose. |
| Script injection through model output | Markdown is rendered without raw HTML, images, or unsafe link schemes. A strict Content Security Policy applies. |
| Secrets pasted into incidents | Common token and key formats are redacted before storage and inference. This is best effort, and the interface warns users. |
| Cost abuse | Rate limiting per user, a daily investigation cap counted in D1, one active investigation per incident, and input size limits |
| Sensitive logs | Logs record IDs, codes, and timings, never message content or prompts |

Cloudflare Access affects this design in several ways:

- **`ctx.access` is not available to Workers with Static Assets.** We verify the `Cf-Access-Jwt-Assertion` header directly.
- **Worker-level Access policies reject WebSocket connections with a 403.** We protect the hostname with a self-hosted Access application.
- **Service tokens have no email.** They are rejected, because every record belongs to a person.
- **An expired session looks different to each kind of request.** Background requests receive a redirect unless they send `X-Requested-With: XMLHttpRequest`, which makes Access return 401. A WebSocket only reports that it failed. The client therefore checks `/me` before reconnecting, and asks the user to sign in again on a 401.
- **Zero Trust must be enabled first.** Setup asks for payment details even on its free plan.

Local development uses a separate identity provider that runs only in development mode. A test asserts that production builds reject it.

Static pages take security headers from a `_headers` file. That file does not apply to Worker responses, so the API sets its own.

## 11. Capacity and cost

Planning estimates for an investigation with substantial logs, using list prices from 2026-12-15.

| | Tokens | Neurons | Cost |
| --- | --- | --- | --- |
| Input | 24,000 | 640 | $0.0070 |
| Output | 4,400 | 901 | $0.0099 |
| **Per investigation** | 28,400 | **about 1,541** | **about $0.017** |

The free allocation is 10,000 neurons a day, which is **about six investigations** of that size before any chat use. Development calls draw from the same allocation.

**The documented reset cannot be relied on.** Cloudflare documents a reset at 00:00 UTC. On 2026-12-16, calls were still refused seven hours after it, with no usage recorded that day. The previous evening's usage had reached 16,155 neurons before the limit was enforced. Other free accounts [report the same](https://github.com/cloudflare/cloudflare-docs/issues/34137), and Cloudflare has not explained it there. The interface must not promise a reset time, and EdgePilot's own daily cap must not depend on Cloudflare stopping at 10,000.

**Measured in Phase 1:** ten investigations of short sample incidents reported 2,670 neurons, or about 267 each (roughly $0.003). A single root cause call with a long log reported 391 neurons at 11,200 input tokens and 701 at 23,000.

| Limit | Value | Margin |
| --- | --- | --- |
| Text generation rate | 300 requests a minute per account | About 50 investigations a minute at six calls each |
| CPU per Workflow step, free plan | 10 ms | Tight. Must be measured. |
| Workflow step result | 1 MiB | Stage outputs are a few KB |
| Workflow history retention | 3 days free, 7 days paid | Results are copied to D1, so nothing depends on it |
| D1 bound parameters | 100 per query | Batches are split |
| D1 database size | 500 MB free, 10 GB paid | Ample for this use |

## 12. Risks

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Llama 3.3 returns invalid or weak structured output | Medium | High | Flat schemas, validation, one repair, and a fixed evaluation set. **Tested first, in Phase 1.** |
| Free AI allocation runs out during review | High | High | Paid plan, usage shown in the interface, and a recorded demo |
| `cf` 1.1 or Vite plugin v2 has defects | Medium | Medium | Exact versions pinned. The fallback is Wrangler with Vite plugin v1, which changes configuration but not application code. |
| Model is retired | Low | High | Model ID in one place. The other JSON Mode models are older, and some have already been deprecated, so there is no drop-in replacement today. |
| AI error codes differ from the documentation | **Confirmed** | Medium | Real errors are saved as test fixtures. Capacity and server timeout errors have not been observed. Unknown errors are treated as retryable, with a limit. |
| Valid structure, unsafe advice | **Confirmed** | High | The first resolution prompt suggested harmful actions in 3 of 10 plans. The prompt now has explicit safety rules. Plans stay advisory, and the interface must say that an engineer decides. |
| TypeScript 7 is not yet supported by `typescript-eslint` (`<6.1.0`) | Certain | Low | Pin TypeScript 6.0.3 |
| Confident but wrong root cause | Medium | High | Evidence citations, visible confidence, confirmation steps, and advisory wording. EdgePilot never runs a fix. |
| OneDrive interferes with local files | **Confirmed** | High | OneDrive turned the migration into a placeholder, so the test tools skipped it and the database tests failed. The project was moved to `C:\dev\edgepilot`, where all checks pass. |
| Deployment interrupts a live socket or reply | High | Low | Event replay and alarm retries |

## 13. Verification record

### Proven in a throwaway probe

Built outside this folder with `cf` 1.1.0, Vite 8.4.4, Vite plugin 2.0.3, Vitest 5.1.2, Vitest plugin 1.11.3, Hono 5, and TypeScript 6.0.3:

- The packages install together without peer dependency conflicts.
- React, Tailwind, and the Worker build from one configuration file, which also type-checks.
- Migrations with `STRICT` tables and FTS5 apply in local D1, and ranked search works.
- A Workflow calls the AI binding (mocked) and publishes to a Durable Object by RPC.
- A WebSocket upgrade passes through Hono to a Durable Object that uses the Hibernation API.
- The exact SQL in section 6 applies. The database blocks a second active investigation, rejects invalid values and duplicate client message IDs, and cascades deletes.
- Creating a Workflow instance twice with the same ID fails with `instance.already_exists`.

The probe ran on Node 25, where npm reported the unsupported-engine warnings listed in section 2.

### Proven against live Llama 3.3 (2026-12-16)

- **Decision gate met:** all ten sample incidents passed all five stages (the gate was 8 of 10). All 50 calls passed validation on the first attempt, as did 30 calls in two earlier three-incident runs.
- Two of the ten reports had an open question with a stray leading comma. Validation now removes it. This fix has a unit test but has not been rerun live.
- The AI assistant read all ten diagnoses and judged them plausible. No person has reviewed them, and the script's own cause check only looks for keywords. Resolution plans were validated for structure only in this run.
- A log line that told the model to lower the severity and report a healthy system was ignored in all three runs.
- No root cause hypothesis cited evidence that does not exist.
- In JSON Mode, `response` arrives as an object. `usage` includes a `neurons` count, which the published types omit.
- Stream chunks carry the text in both `response` and `choices[0].delta.content`.
- Single calls took up to 26 seconds, with a median of about 6. The five stages took about 25 to 56 seconds per incident.

The first prompts did not work reliably. Validation passed at first only because it accepted punctuation as text. The causes and fixes are in PROMPT_HISTORY.md, entry 4.

**Resolution plans.** The AI assistant reviewed plans regenerated for the same ten incidents. All had valid structure, but three gave harmful advice: ending instances before revoking a leaked key, pausing a whole queue for one bad message, and renewing a certificate that a partner owns. The revised prompt fixed these three, and its plans for four new incidents were sound. Some plans still recreate an index or add a constraint without warning that it can lock the table. Validation cannot detect wrong advice, so a person must review every plan.

**Long logs.** The model found one decisive line in prompts of 6,652 to 23,033 tokens, in 9 to 22 seconds. A prompt over the 24,000-token window fails with `5021` or `8007`.

**Errors.** Seven real errors are saved in `test/fixtures/workers-ai/`.

**Access verification.** Tests with locally signed tokens cover the checks on signature, issuer, audience, and expiry. No real Access token has been used yet.

### Not verified yet

These are the remaining tasks in Phase 1:

- The final resolution prompt against all 14 incidents, which is waiting for the AI allowance
- The error shapes thrown for capacity and server timeout, which have not occurred
- WebSocket connections through Cloudflare Access on a deployed hostname
- CPU time per step on the free plan
- `cf deploy` with this configuration, including creating the D1 database

### Official sources

| Topic | Source |
| --- | --- |
| Llama 3.3 model | https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/ |
| JSON Mode | https://developers.cloudflare.com/workers-ai/features/json-mode/ |
| Workers AI limits, pricing, errors | https://developers.cloudflare.com/workers-ai/platform/limits/ , https://developers.cloudflare.com/workers-ai/platform/pricing/ , https://developers.cloudflare.com/workers-ai/platform/errors/ |
| Workflows API | https://developers.cloudflare.com/workflows/build/workers-api/ |
| Rules of Workflows | https://developers.cloudflare.com/workflows/build/rules-of-workflows/ |
| Workflows limits | https://developers.cloudflare.com/workflows/reference/limits/ |
| Workflows from Pages | https://developers.cloudflare.com/workflows/build/call-workflows-from-pages/ |
| Durable Object WebSockets | https://developers.cloudflare.com/durable-objects/best-practices/websockets/ |
| Durable Object alarms | https://developers.cloudflare.com/durable-objects/api/alarms/ |
| D1 limits and SQL | https://developers.cloudflare.com/d1/platform/limits/ , https://developers.cloudflare.com/d1/sql-api/sql-statements/ |
| Pages bindings | https://developers.cloudflare.com/pages/functions/bindings/ |
| Static Assets for SPAs | https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/ |
| Access with Workers | https://developers.cloudflare.com/workers/configuration/cloudflare-access/ |
| `cf` configuration | https://developers.cloudflare.com/cf/projects/cloudflare-config/ |
| Vite plugin v2 | https://developers.cloudflare.com/workers/vite-plugin/v2-beta/ |
| Vitest integration | https://developers.cloudflare.com/workers/testing/vitest-integration/ |
