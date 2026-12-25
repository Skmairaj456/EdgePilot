import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };

// Names the local simulated database, so that migrations and the development server use the same one.
// It is not a real database. Only production mode may be deployed.
const LOCAL_DATABASE = "10ca1000-0000-4000-8000-000000000001";

export default defineConfig(({ mode }) => ({
  worker: {
    name: "edgepilot",
    entrypoint,
    compatibilityDate: "2026-12-15",
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    exports: {
      InvestigationWorkflow: exports.workflow({ name: "edgepilot-investigation" }),
      LiveRoom: exports.durableObject({ storage: "sqlite" }),
    },
    env: {
      // Workers AI has no local version. The test tooling needs this set explicitly to reach it.
      AI: bindings.ai({ dev: { remote: true } }),
      // Created once with `cf d1 create`. Its ID replaces `undefined` before the first deployment.
      DB: bindings.d1({
        name: "edgepilot",
        id: mode === "production" ? undefined : LOCAL_DATABASE,
      }),
      // Changes per user each minute. The namespace is any number unique within the account.
      WRITE_LIMITER: bindings.rateLimit({ namespace: "1001", simple: { limit: 60, period: 60 } }),
      // From the Access application. These are identifiers, not secrets. While they are empty, every
      // protected route returns 401.
      ACCESS_TEAM_DOMAIN: bindings.text(""),
      ACCESS_AUD: bindings.text(""),
    },
    // Hostname-based Access does not cover preview URLs, so they stay off.
    previewUrls: false,
    observability: { enabled: true },
  },
}));
