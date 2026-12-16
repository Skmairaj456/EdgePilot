# EdgePilot

An AI-powered incident management platform built on Cloudflare Workers.

**Status:** early development. The foundation is in place. Incident investigation is not built yet.

- [Architecture](ARCHITECTURE.md)
- [Implementation plan](IMPLEMENTATION_PLAN.md)
- [Deployment](DEPLOYMENT.md)
- [Prompt history](PROMPT_HISTORY.md)

## Development

Requires Node.js 24 LTS (24.22 or later).

```sh
npm install
npm run check
```

`npm run check` runs type generation, type-checking, lint, formatting, tests, and a build. It needs no Cloudflare account.

To run the app without a Cloudflare account, use offline mode. Everything except AI works, and AI calls fail with an error:

```sh
npm run dev:offline
```

To include AI, sign in first, because Workers AI has no local version. Calls use your Workers AI allocation:

```sh
npx cf auth login
npm run dev
```

## Live model evaluation

```sh
npm run eval:ai
```

This calls the real Llama 3.3 model and **uses your Workers AI allocation**. It runs three sample incidents by default. Set `EVAL_INCIDENTS=14` to run them all, which should use roughly 40% of the free daily allocation.

`npm run eval:limits` tests long logs up to the model's context limit. It uses about 2,000 neurons.
