# EdgePilot

An AI incident investigator built on Cloudflare. Describe what is broken, or paste a log. EdgePilot runs a five-stage investigation, asks you a question if something important is missing, and gives you likely causes, a plan, and a report. Every conclusion links to the evidence behind it.

![An incident with its likely cause, evidence links, and plan](docs/incident.jpg)

*A real local run: Llama 3.3 wrote the severity, the impact, and the root cause from the report above them and one answer in the chat.*

**Status:** works end to end on a local machine with the real model. It has **not been deployed**. See [Limits](#limits).

## How it uses Cloudflare

| Need | Built with | Where |
| --- | --- | --- |
| LLM | Llama 3.3 70B on **Workers AI**, with JSON Mode | [src/worker/ai](src/worker/ai) |
| Coordination | A **Workflow** runs each investigation, with retries and a pause for your answer | [src/worker/workflow](src/worker/workflow/investigation.ts) |
| Live updates | A **Durable Object** for each user holds the WebSockets | [src/worker/live](src/worker/live/room.ts) |
| Chat input | A React app served by the same Worker as **Static Assets** | [src/client](src/client) |
| Memory | **D1** stores conversations, incidents, evidence, results, and preferences. Resolved incidents are searched and reused. | [src/worker/db](src/worker/db), [migrations](migrations) |

```mermaid
flowchart LR
  UI["React app"] -->|"REST"| API["Worker API"]
  API --> D1[("D1")]
  API -->|"start, answer"| WF["Workflow<br/>five stages"]
  WF --> AI["Workers AI<br/>Llama 3.3"]
  WF --> D1
  WF -->|"something changed"| DO["Durable Object"]
  DO -->|"WebSocket"| UI
```

More detail: [Architecture](ARCHITECTURE.md), [the prompts](PROMPTS.md).

## Run it

You need Node.js 24 LTS (24.22 or later).

**With AI.** This needs a free Cloudflare account, because Workers AI has no local version. One investigation used about 250 of the 10,000 free neurons a day.

```sh
npm install
npm run db:local      # creates the local database
npx cf auth login     # opens Cloudflare in the browser
npm run dev
```

**Without a Cloudflare account:**

```sh
npm install
npm run dev:demo      # sample data, labelled on every screen
```

Then open the address that the command prints, usually <http://localhost:5173>. Locally you are signed in as a fixed local user, without a password. That identity does not exist in a production build.

### Try this

1. Open **AI Assistant** and paste this report:

   > Checkout started timing out about five minutes after we released version 4.18 at 14:05 UTC. Roughly a third of payment attempts fail, and rolling restarts did not help. 2026-12-25T14:11:32Z ERROR checkout-api TimeoutError acquiring connection pool=orders size=10 waiting=214

2. Watch the stages finish. The model may pause to ask a question. Answer it in the chat, for example: *4.18 added a fraud check that calls an outside service while the order transaction stays open.*
3. Open the incident. Click a label such as **E1** to see the evidence behind a claim.
4. Choose **Resolve** and write what fixed it.
5. Report a similar incident. The resolved one now appears in its **Evidence** tab.

## What a message does

Fixed rules decide this, not the model. They are in [src/worker/rules.ts](src/worker/rules.ts).

| Situation | Result |
| --- | --- |
| First report, with a log line, or with at least 30 characters and 5 words | Opens an incident and starts an investigation |
| First report, shorter than that | Asks for more detail. Your next message is added to it. |
| An investigation is waiting for an answer | The message is the answer, and the investigation continues |
| An investigation is running | Saved as evidence for the next run |
| No investigation is running | Saved as evidence. **Investigate again** starts a new run that includes it. |

## How an investigation works

1. **Classification:** title, severity, category, and affected services.
2. **Context:** known facts, a timeline, and what is missing. If the answer to a question would change the result, the run waits up to 10 minutes for it, then continues without it.
3. **Root cause:** one to three possible causes, each with evidence, confidence, and a way to confirm it.
4. **Resolution:** immediate, short-term, and preventive actions, each with its risk and a way to check that it worked.
5. **Report:** a summary, the impact, and open questions.

Each stage is checked against a schema. An unusable reply is requested once more. Citations of evidence that does not exist are removed. Calling the model and saving its result are separate Workflow steps, so a database error never pays for the same answer twice.

**What it remembers:** up to three similar resolved incidents, but only ones where a person wrote what fixed them, plus the technology list and notes from Settings. Both are given to the model as labelled evidence that you can read.

## Limits

- **Not deployed.** Sign-in uses Cloudflare Access. The token check is tested with generated tokens, but never with a real Access sign-in. [DEPLOYMENT.md](DEPLOYMENT.md) has the steps.
- **Answer quality is only partly measured.** Short evaluations ran in Phase 1. The planned 14-incident evaluation [did not complete](PHASE1_FINAL_EVALUATION.md), because Cloudflare refused the calls. Treat every plan as a suggestion for an engineer to check.
- **Follow-up questions are not answered.** Later messages become evidence.
- **It sees only what you give it.** It does not connect to monitoring systems, and it never runs a fix.
- **Secrets are hidden before anything is saved,** but only common formats. Do not paste passwords or keys.
- The knowledge base is sample content about a made-up company. Each workspace has one owner.

## Tests

```sh
npm run check
```

This runs type generation, type-checking, lint, formatting, all tests, and a build. It needs no Cloudflare account and never calls the real model. The tests run the API, the Workflow, the Durable Object, and D1 in Cloudflare's local runtime, with a stand-in for the model.

`npm run dev:offline` runs the real backend without AI, so investigations fail with a message. `npm run eval:ai` and `npm run eval:limits` call the real model and **use your Workers AI allocation**.

## Documents

| File | Contents |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Design, API, security, and what was verified |
| [PROMPTS.md](PROMPTS.md) | The prompts EdgePilot sends, and how AI was used to build it |
| [PROMPT_HISTORY.md](PROMPT_HISTORY.md) | Every prompt used to build EdgePilot, with its outcome |
| [DEPLOYMENT.md](DEPLOYMENT.md) | How to deploy |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | The original plan and its status |
