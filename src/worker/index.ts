import { env } from "cloudflare:workers";
import { createAccessVerifier } from "./auth/access.ts";
import { createDevelopmentVerifier } from "./auth/development.ts";
import { createApp } from "./http/app.ts";
import { cloudflare } from "./platform.ts";

export { LiveRoom } from "./live/room.ts";
export { InvestigationWorkflow } from "./workflow/investigation.ts";

const app = createApp(
  __LOCAL_DEV__
    ? createDevelopmentVerifier()
    : createAccessVerifier({ teamDomain: env.ACCESS_TEAM_DOMAIN, audience: env.ACCESS_AUD }),
  cloudflare,
);

// The type is written out because `Env` is inferred from cloudflare.config.ts, which imports this file.
const worker: ExportedHandler = {
  fetch: (request, _env, ctx) => app.fetch(request, env, ctx),
};
export default worker;
