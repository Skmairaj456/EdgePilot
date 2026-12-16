# Deploying EdgePilot

**Status:** prepared, not deployed. The remaining blockers are listed under Phase 1 in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md). The production build and `cf deploy --dry-run` pass. Every step below that changes the Cloudflare account needs approval first.

The first deployment is a skeleton: the status page, the health route, and temporary diagnostic routes. It exists to answer two questions that cannot be answered locally:

1. Does a WebSocket connect through Cloudflare Access?
2. How much CPU time does a stage use?

## What is deployed

| Resource | Name | Notes |
| --- | --- | --- |
| Worker with static assets | `edgepilot` | On `workers.dev`. Preview URLs are off, because Access on a hostname does not cover them. |
| D1 database | `edgepilot` | Schema from `migrations/` |
| Workers AI binding | `AI` | No deployed route calls it yet |
| Access application | `edgepilot` | Protects the `workers.dev` hostname |

## Before starting

- **Enable Zero Trust** in the Cloudflare dashboard and choose a team name. It is not enabled on the account today. Cloudflare asks for payment details even on the Zero Trust Free plan, and states that the Free plan is not charged.
- **Work in `C:\dev\edgepilot`, not a OneDrive folder.** OneDrive turns files into placeholders that Node reports as links. The test tools then skip the migration without an error, and a deployment could do the same.
- Sign in with `npx cf auth login`.
- Run `npm run check` from a clean working tree.

## First deployment

1. **Create the database.** This is done once, by hand. Otherwise `cf deploy` creates one by itself and does not record its ID.

   ```sh
   npx cf d1 create --name edgepilot
   ```

2. **Record the ID** in `cloudflare.config.ts`. It is an identifier, not a secret.

   ```ts
   DB: bindings.d1({ id: "<DATABASE_ID>", name: "edgepilot" }),
   ```

3. **Apply the migrations.** Without `--local`, this changes the live database.

   ```sh
   npx cf d1 migrations list <DATABASE_ID>
   npx cf d1 migrations apply <DATABASE_ID>
   ```

4. **Deploy.** `--no-provision` stops the deployment if a resource ID is missing.

   ```sh
   npm run deploy
   ```

   At this point only the status page and `/api/v1/health` are public. The Access settings are still empty, so the diagnostic routes return 401.

5. **Create the Access application** in Zero Trust, under Access controls, Applications:
   - Type: self-hosted, for the exact `workers.dev` hostname. Do **not** use the Access tab on the Worker, because that kind of policy rejects WebSockets.
   - Policy: allow only the named email addresses.
   - Cookie settings: `HttpOnly` on and `SameSite` set to `Lax`.

6. **Record the team domain and audience tag** in `cloudflare.config.ts` as `ACCESS_TEAM_DOMAIN` (for example `team.cloudflareaccess.com`) and `ACCESS_AUD`. Then run `npm run check` and `npm run deploy` again.

## Checks after deployment

| Check | Expected |
| --- | --- |
| Open the site signed out | Redirect to the Access sign-in page |
| Open the site signed in | Status page shows that the API is online |
| Open a WebSocket to `/api/v1/diagnostics/live` from the signed-in page | A `ready` message, then each message echoed |
| The same request signed out | No connection |
| `/api/v1/diagnostics/cpu/baseline` signed in | 200 |

To test the WebSocket, run this in the browser console on the signed-in site:

```js
const socket = new WebSocket(`wss://${location.host}/api/v1/diagnostics/live`);
socket.onmessage = (event) => console.log(event.data);
socket.onclose = (event) => console.log("closed", event.code, event.reason);
socket.onopen = () => socket.send("ping");
```

**Decision gate:** if the WebSocket cannot connect through Access, stop and choose another sign-in method.

## Measuring CPU time

Timers do not advance during computation on Workers, so the code cannot time itself. Cloudflare records CPU time for each invocation instead.

1. On the signed-in site, request each workload 20 times with `repeat=1`, then 20 times with `repeat=20`:
   - `/api/v1/diagnostics/cpu/baseline`: routing and token verification only
   - `/api/v1/diagnostics/cpu/prompt`: builds the largest planned prompt
   - `/api/v1/diagnostics/cpu/validate`: parses and validates a report
2. In Workers Logs, filter on `cpu_probe` and read `$workers.cpuTimeMs` for each request. Values are rounded down to whole milliseconds, which is why `repeat=20` is needed.
3. Work out the cost of one run: (median at `repeat=20` minus median at `repeat=1`) divided by 19.
4. Compare the largest `repeat=1` value, which includes first-request cost, with the free plan limit of 10 ms.

**Decision rule:** if any `repeat=1` request uses more than 7 ms, use the Workers Paid plan or reduce the work before building on it.

This measures the work of a stage inside a normal request. Cloudflare's Workflow analytics report wall time but not CPU time, so real Workflow steps must be measured from their logs in Phase 5.

## Undoing a deployment

- **Code:** check out the last good commit and run `npm run deploy`.
- **Database:** migrations only add to the schema, so older code keeps working. D1 Time Travel can restore an earlier point.
- **Everything:** deleting the Worker, the database, and the Access application removes EdgePilot from the account.

The diagnostic routes are removed when Phase 1 closes.
