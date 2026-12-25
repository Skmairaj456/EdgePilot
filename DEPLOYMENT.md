# Deploying EdgePilot

**Status:** prepared, not deployed. The application works locally, and the production build passes. Every step below that changes the Cloudflare account needs approval first.

The first deployment answers two questions that cannot be answered locally:

1. Does a WebSocket connect through Cloudflare Access?
2. How much CPU time does a stage use? The free plan allows 10 ms for each Workflow step.

## What is deployed

| Resource | Name | Notes |
| --- | --- | --- |
| Worker with static assets | `edgepilot` | On `workers.dev`. Preview URLs are off, because Access on a hostname does not cover them. |
| D1 database | `edgepilot` | Schema from `migrations/` |
| Workers AI binding | `AI` | Used by the Workflow only |
| Workflow | `edgepilot-investigation` | One instance for each investigation |
| Durable Object | `LiveRoom` | One for each user |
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

   The Access settings are still empty, so the page loads but every API route except `/api/v1/health` returns 401.

5. **Create the Access application** in Zero Trust, under Access controls, Applications:
   - Type: self-hosted, for the exact `workers.dev` hostname. Do **not** use the Access tab on the Worker, because that kind of policy rejects WebSockets.
   - Policy: allow only the named email addresses.
   - Cookie settings: `HttpOnly` on and `SameSite` set to `Lax`.

6. **Record the team domain and audience tag** in `cloudflare.config.ts` as `ACCESS_TEAM_DOMAIN` (for example `team.cloudflareaccess.com`) and `ACCESS_AUD`. Then run `npm run check` and `npm run deploy` again.

## Checks after deployment

| Check | Expected |
| --- | --- |
| Open the site signed out | Redirect to the Access sign-in page |
| Open the site signed in | The overview, with your email in the account menu |
| Send a report in AI Assistant | The stages finish one after another without a reload |
| Look at `/api/v1/live` in the browser's network tools | Status 101, then a message for each change |
| Request `/api/v1/me` signed out | No data |

**If the WebSocket cannot connect through Access,** the application still works. It asks for changes every 3 seconds instead.

## Measuring CPU time

In Workers Logs, read `$workers.cpuTimeMs` for the Workflow's steps after a few investigations. Timers do not advance during computation on Workers, so the code cannot time itself. If a step comes near 10 ms, use the Workers Paid plan.

## Undoing a deployment

- **Code:** check out the last good commit and run `npm run deploy`.
- **Database:** migrations only add to the schema, so older code keeps working. D1 Time Travel can restore an earlier point.
- **Everything:** deleting the Worker, the database, and the Access application removes EdgePilot from the account.
