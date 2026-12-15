# EdgePilot Prompt History

A record of the prompts used to build EdgePilot with an AI assistant, and what each one produced. Prompts are copied verbatim. Outcomes are summarised. New entries go at the end.

Prompts that EdgePilot itself sends to Llama 3.3 are not kept here. They will live in `src/worker/ai/` with version numbers.

## Entry 1: Architecture and planning

**Date:** 2026-12-16
**Assistant:** Claude Opus 5.5 in Claude Code

### Prompt

````text
Act as a principal software architect, senior full-stack engineer, and product designer.
I want to build a production-quality AI application called EdgePilot.
PRODUCT VISION:
EdgePilot is an AI-powered incident management platform that helps engineering teams understand, investigate, and resolve technical incidents through an intelligent conversational interface.
This is not a basic chatbot. It must demonstrate real AI orchestration, persistent memory, asynchronous workflows, and real-time state management.
CORE REQUIREMENTS:

1. AI ENGINE

* Integrate Cloudflare Workers AI using Llama 3.3 where currently supported.
* Build a modular AI service.
* Support structured JSON responses.
* Implement error handling, retries, and streaming where appropriate.

2. WORKFLOW ORCHESTRATION

* Use Cloudflare Workflows to coordinate multi-step incident investigations.
* Create distinct workflow steps:
   * Incident classification
   * Context gathering
   * Root cause analysis
   * Resolution planning
   * Final report generation
* Maintain execution status and handle failures.

3. CONVERSATIONAL INTERFACE

* Build an interactive chat experience.
* Support incident submission through natural language.
* Display AI reasoning summaries, investigation progress, and structured results.
* Do not expose private chain-of-thought. Display concise explanations and evidence instead.

4. MEMORY AND STATE

* Implement persistent conversation history.
* Remember previous incidents.
* Store user preferences and incident context.
* Use Durable Objects for coordinated live state and Cloudflare D1 for persistent records.

TECHNOLOGY:

* React
* TypeScript
* Tailwind CSS
* Cloudflare Pages
* Cloudflare Workers
* Cloudflare Workers AI
* Cloudflare Workflows
* Cloudflare Durable Objects
* Cloudflare D1

YOUR FIRST TASK:
Do not start coding immediately.
First:

1. Inspect the existing repository.
2. Identify the current project structure.
3. Propose a production-ready architecture.
4. Define database entities and relationships.
5. Define API contracts.
6. Explain how each Cloudflare service will be integrated.
7. Identify technical risks and compatibility concerns.

Use current official Cloudflare documentation to validate APIs, bindings, deployment configuration, and runtime compatibility.
Create:

* ARCHITECTURE.md
* IMPLEMENTATION_PLAN.md
* PROMPT_HISTORY.md

Keep the architecture modular, maintainable, secure, and suitable for a technical engineering assessment.
Do not invent Cloudflare APIs or pretend integrations work without verification.
Wait for my approval before implementing.
````

### What was done

1. Inspected the folder, Git state, and installed tools.
2. Read the current Cloudflare documentation for each service in the stack.
3. Checked package versions, supported Node versions, and published type definitions.
4. Built a small throwaway probe outside this folder to test the configuration, database schema, Durable Object, Workflow, and WebSocket path. Workers AI was mocked, because no Cloudflare account was used.
5. Wrote the three documents.

### What verification changed

| Initial assumption | What was found | Result |
| --- | --- | --- |
| Pages hosts the whole application | Pages cannot define Durable Objects or Workflows | Recommended one Worker with Static Assets, with Pages documented as the alternative |
| Wrangler is the default tool | Cloudflare documents `cf` for new projects, and Vite plugin v2 does not support Wrangler | Adopted `cf`, with Wrangler as the fallback |
| `ctx.access` provides the signed-in user | It is not passed to Workers with Static Assets | Verify the Access token directly |
| Access can protect the Worker itself | Worker-level policies reject WebSockets | Protect the hostname instead |
| Structured responses can stream | JSON Mode does not support streaming | Stream chat only, and show stage progress for investigations |
| Durable Objects and Workflows are bound through `env` | Binding to the same Worker by name loses type information | Use `ctx.exports` |
| The latest TypeScript can be used | `typescript-eslint` does not support version 7 | Pinned 6.0.3 |

### Outcome

Three planning documents. No application code. Awaiting approval.

## Entry 2: Repository

**Date:** 2026-12-16
**Assistant:** Claude Opus 5.5 in Claude Code

### Prompt

````text
wait lemme give you the repo
````

````text
https://github.com/Skmairaj456/EdgePilot
````

### What was done

Inspected the repository and found it empty. Initialised the project folder as its own Git repository on `main` and set `origin` to EdgePilot.

### What verification changed

The architecture is unchanged. The repository findings in ARCHITECTURE.md were updated.

### Outcome

Nothing committed or pushed. Still awaiting approval to implement.

## Entry 3: Approval and foundation

**Date:** 2026-12-16
**Assistant:** Claude Opus 5.5 in Claude Code

### Prompt

In reply to "Do you approve the plan with a single Worker hosting the frontend, or do you need to keep Cloudflare Pages?":

````text
Yes, single Worker
````

### What was done

Built Phase 0: project configuration, strict type-checking, lint rules that enforce the module boundaries, tests, CI, a health API, and a minimal page. Prepared Phase 1: stage schemas, prompts, response parsing, and a live evaluation script.

### What verification changed

| Initial assumption | What was found | Result |
| --- | --- | --- |
| The app runs locally without an account | The AI binding requires a Cloudflare sign-in at startup | Added `npm run dev:offline`, where AI calls fail with an error |
| All ten samples can be evaluated for free | All ten are expected to exceed the free daily allocation | Three samples by default |
| Evaluation results always print | Vitest hides output from passing tests when an AI agent runs it | Output is always on for evaluations |

### Outcome

All checks pass on Node 24. Live Llama 3.3 calls have not been made yet.

## Entry template

```markdown
## Entry N: Title

**Date:**
**Assistant:**

### Prompt

### What was done

### What verification changed

### Outcome
```
