# EdgePilot Implementation Plan

**Status:** approved on 2026-12-16. Phase 0 is complete, including the first GitHub Actions run, which [passed](https://github.com/Skmairaj456/EdgePilot/actions/runs/49658765671) on commit `22f879c`. In Phase 1, the first live AI evaluation met its decision gate. The final 14-incident evaluation has **not** completed, because Cloudflare refused every call. The deployment, Access, and CPU checks need a deployment. The interface, the API, the Workflow, live updates, and memory are built and work locally with the real model. The task lists below are the original plan, and [ARCHITECTURE.md](ARCHITECTURE.md) describes the code as it is. The project now lives in `C:\dev\edgepilot`, outside OneDrive. See [ARCHITECTURE.md](ARCHITECTURE.md) for the design behind each phase.

## Approach

- **Riskiest work first.** Phase 1 tests live Llama 3.3 output and WebSockets behind Access before anything depends on them.
- **Each phase ends in something that runs.** A phase is finished when its checks pass, not when its code is written.
- **No pretend integrations.** A fake AI service is used only in automated tests. The running application never silently substitutes fake results. Until real routes exist, the interface shows demo data and labels it on every screen.

## Before starting

| Item | Who | Needed for |
| --- | --- | --- |
| Approve the decisions in ARCHITECTURE.md section 1 | You | Everything |
| Install Node 24 LTS (24.22 or later) | You | Everything |
| Move the project out of OneDrive, to `C:\dev\edgepilot` (done) | You | Phase 0 |
| Cloudflare account, signed in with `cf auth login` | You | Phase 1 |
| Workers Paid plan, or acceptance of about six investigations a day | You | Phase 1 onward |
| Zero Trust enabled on the account | You | Phase 1 |

## Project structure

One package, because there is one deployment.

```text
edgepilot/
  cloudflare.config.ts
  vite.config.ts
  vitest.config.ts
  migrations/
  public/_headers
  src/
    shared/            Zod schemas and types used by both sides
      api.ts  events.ts  domain.ts  stages.ts
    worker/
      index.ts         Exports the app, Durable Object, and Workflow
      http/            Routes and middleware (auth, errors, limits)
      auth/            Access verification and the development identity
      rooms/           ConversationRoom, event log, job queue
      workflows/       InvestigationWorkflow and stage modules
      ai/              Service, tasks, prompts, errors, token budget
      db/              Repositories, one per entity
      lib/             IDs, clock, logger, redaction
    client/
      app/             Routes, providers, layout
      features/        chat, investigation, incidents, settings
      components/      Shared interface elements
      lib/             API client and live connection
  test/
    unit/  integration/  e2e/  evals/
```

Dependency rules, enforced by lint: `shared` imports nothing from the other folders, `client` never imports from `worker`, and only `ai/` calls the AI binding.

## Pinned versions

| Package | Version | Note |
| --- | --- | --- |
| Node.js | 24 LTS | Required by `cf` and Vitest |
| `cf` | 1.1.0 | |
| `vite` | 8.4.4 | |
| `@cloudflare/vite-plugin` | 2.0.3 | |
| `@cloudflare/vitest-plugin` | 1.11.3 | Replaces `vitest-pool-workers` |
| `vitest` | 5.1.2 | |
| `typescript` | **6.0.3** | Version 7 is not supported by `typescript-eslint` yet |
| `react` | 19.3.1 | |
| `tailwindcss` | 4.3.5 | |
| `hono` | 5.0.3 | |
| `zod` | 4.6.7 | |
| `jose` | 6.3.1 | Access token verification |

## Phases

### Phase 0: Foundation (complete)

- Make the first commit to the existing EdgePilot repository, with ignore rules that cover `.dev.vars`, `.env*`, and `.cloudflare/`.
- Set up the configuration, strict TypeScript, lint, formatting, and test projects.
- Add the health route, a minimal page, and a CI workflow that runs type-check, lint, tests, and build.

**Done when:** a clean clone installs, all checks pass, and the page loads the health result locally.

- [x] First GitHub Actions run passed on 2026-12-15 (UTC): clean install, types, lint, formatting, tests, and build.

### Phase 1: Prove the risky parts (in progress)

Ready: stage schemas, prompts, response parsing, ten sample incidents, and the evaluation script (`npm run eval:ai`). All ten incidents pass on the live model, so the AI decision gate is met.

- [x] Call Llama 3.3 with the real stage schemas against ten sample incidents. Record validity, latency, and token use.
- [x] Observe the real streaming format.
- [x] Save the streaming format and real error objects as test fixtures. Capacity and server timeout errors have not occurred, so they have no fixture.
- [x] Review the ten resolution plans. Three contained harmful advice, so the resolution prompt was revised.
- [x] Test long logs up to the context limit.
- [x] Move the project out of OneDrive and pass all checks there.
- [ ] Run the final 14-incident evaluation with the revised prompt. Two attempts were refused before reaching the model. See [PHASE1_FINAL_EVALUATION.md](PHASE1_FINAL_EVALUATION.md).
- [x] Prepare the D1 schema and deployment steps. See [DEPLOYMENT.md](DEPLOYMENT.md).
- [x] Review the Access and WebSocket design, and write the token verification.
- [x] Choose how to measure CPU time.
- [ ] Enable Zero Trust on the account (you).
- [ ] Create the D1 database and deploy the skeleton.
- [ ] Put Access in front of the hostname and confirm that a WebSocket connects through it.
- [ ] Measure CPU time on the deployed Worker.
- [ ] Remove the temporary diagnostic routes.

**Blocking deployment:**

| Blocker | Who |
| --- | --- |
| The 14-incident evaluation must run and be reviewed | Assistant runs it after approval, you review |
| Zero Trust must be enabled on the account. Setup asks for payment details, even on the free plan. | You |
| Creating the database, the Access application, and the deployment each change the account | You approve |

The first migration and the Access verification were planned for Phase 2B. They were brought forward because the deployment checks need them.

**Done when:** results are written into ARCHITECTURE.md section 13.

**Decision gate.** If fewer than 8 of 10 samples pass validation after one repair, simplify or split the schemas before continuing. If WebSockets fail behind Access, stop and choose another sign-in method.

### Phase 2: Interface (complete)

The interface was planned as Phase 6. It was brought forward on request and runs on demo data. The data and API work that was Phase 2 is now Phase 2B, and Phase 6 connects the two.

- [x] Design language, components, and the responsive application shell.
- [x] Overview, incidents, assistant, investigation history, knowledge base, workflow monitor, and settings.
- [x] One API interface (`src/client/api/client.ts`), with a demo implementation that can be replaced without changing the screens.
- [x] Loading, empty, and error states on every screen that loads data.
- [x] Tests for screens, interactions, demo data, and logic, including automated accessibility checks.
- [x] Check of the production build under the real Content-Security-Policy.
- [x] Review. Approved on 2026-12-16.

**The API design does not cover these parts of the interface yet.** Decide on each before Phase 2B:

| Interface | Missing from the API design |
| --- | --- |
| Overview | Metrics for a time range |
| Incident list | Sorting, a total count, and readable IDs such as `INC-1045` |
| Workflow monitor | A list of runs across incidents |
| Knowledge base | Articles and search |
| Notifications | Any storage or route |
| Workspace selector | Workspaces. The first version has one owner per record. |
| System health | Status of individual services. Only the Worker health route exists. |

**Done when:** you approve the interface.

### Phase 2B: Data, identity, and API

- Add repositories with mandatory ownership, and secret redaction.
- Add the development identity and its production guard.
- Add conversation, incident, and preference routes with shared schemas and the error format.

**Done when:** integration tests pass, including one proving that each route returns 404 for another user's records.

### Phase 3: AI service

- Add the task registry, structured generation with validation and repair, and streaming.
- Add error classification, token budgeting, evidence checking, and usage records.

**Done when:** unit tests cover invalid JSON, schema failure, repair, capacity errors, exhausted allocation, and cancelled streams, using fixtures from Phase 1.

### Phase 4: Live conversations

- Add `ConversationRoom` with message ordering, duplicate protection, alarm jobs, the event log, and replay.
- Add intent routing and streamed replies.

**Done when:** tests show that a resent message is stored once, a reconnecting client receives exactly the events it missed, and a reply completes after the object restarts.

### Phase 5: Investigation workflow

- Add the five stages with separate run and commit steps, and similar-incident search.
- Add the clarification pause, cancellation, retry as a new run, failure handling, and status reconciliation.

**Done when:** tests cover success, a retry after a temporary failure, permanent failure with completed stages kept, clarification answered and timed out, cancellation, and no repeated AI call when only the commit fails.

### Phase 6: Connect the interface

The screens exist from Phase 2. This phase replaces their demo data with the real API and live events.

- **Layout:** conversation list, chat, and an investigation panel. On small screens the panel becomes a tab.
- **Investigation panel:** five stages with live status, short rationale, evidence links, retries, and errors.
- **Report view:** ranked hypotheses, action checklist, and Markdown export.
- **Incident history:** search, filters, and similar incidents.
- **Settings:** tech stack, detail level, and clarification preference.
- **Every view** has loading, empty, error, and reconnecting states.

**Done when:** the full journey works by keyboard, automated accessibility checks pass, and reloading during an investigation restores the correct state.

### Phase 7: Hardening and delivery

- Add security headers, rate limits, the daily cap, structured logs, and data deletion.
- Add end-to-end tests and a fixed evaluation set for prompt changes.
- Write the README with setup, deployment, limitations, and a demo script.

**Done when:** the security checklist is verified on the deployed site, and a new developer can deploy from the README alone.

## Test strategy

| Layer | Tool | Covers |
| --- | --- | --- |
| Unit | Vitest | Schemas, token budget, redaction, error mapping, client state |
| Integration | Vitest in the Workers runtime | D1, Durable Object, Workflow, and API together, with AI faked and remote bindings off |
| End to end | Playwright | Main journey, reconnect, and failure display |
| AI evaluation | Script, run manually | Live model quality on fixed incidents. Not in CI, because it costs money and varies between runs. |

Testing Workflows needs a test-only Workflow binding in the Vitest configuration. The test helper does not accept Workflows reached through `ctx.exports`.

## Environments and deployment

| Environment | Data | AI | Sign-in |
| --- | --- | --- | --- |
| Local | Local D1, Durable Objects, Workflows | **Live and billed** | Development identity |
| Local, offline mode | Local D1, Durable Objects, Workflows | Unavailable. Calls fail with an error. | Development identity |
| Test | Isolated local storage | Fake | Test identity |
| Production | Remote D1 | Live | Access |

Release order: run checks, build, apply migrations, deploy, then smoke test. Migrations are additive, so the previous version keeps working and can be restored. `cf d1 migrations apply` targets the **remote** database unless `--local` is given, so the local script always passes it.

Deployment happens only when you ask for it.

## Requirement coverage

| Requirement | Phase |
| --- | --- |
| Workers AI with Llama 3.3, modular service, structured JSON | 1, 3 |
| Errors, retries, streaming | 3, 4, 5 |
| Five-stage Workflow, status, failure handling | 5 |
| Chat and natural language submission | 2, 4, 6 |
| Reasoning summaries, progress, structured results | 2, 5, 6 |
| No private chain-of-thought | 3 |
| Persistent history | 2B, 4 |
| Previous incidents, preferences, incident context | 2B, 5 |
| Durable Objects and D1 | 2B, 4 |

## Out of scope for the first version

Shared team workspaces and roles, live integrations with logging or monitoring tools, automatic remediation, notifications, file uploads, and vector search. Records belong to one user for now. Team access would add a workspace table and replace the ownership check in the repository layer.
