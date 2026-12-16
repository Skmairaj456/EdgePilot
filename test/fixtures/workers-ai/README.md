# Workers AI fixtures

Real output from `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, captured on 2026-12-15 (UTC) through the `AI` binding in local development. Nothing here is invented. Do not add a case that has not been observed.

| File | What it is |
| --- | --- |
| `chat-stream.txt` | A complete streamed reply |
| `json-cut-off.json` | A JSON Mode reply that reached `max_tokens` |
| `errors.json` | Errors thrown by `env.AI.run()`, each triggered on purpose |

A used-up daily allocation returned `4006`. The documentation lists `3036` for the same message.

**Not captured:** capacity (`3040`) and server timeout (`3007`). These have not occurred. Their codes come from the [documentation](https://developers.cloudflare.com/workers-ai/platform/errors/), and their thrown form is unconfirmed.
