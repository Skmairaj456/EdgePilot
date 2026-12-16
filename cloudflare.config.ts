import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };

// The Durable Object and the Workflow are added in the phase that first uses them.
export default defineConfig({
  worker: {
    name: "edgepilot",
    entrypoint,
    compatibilityDate: "2026-12-15",
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    env: {
      // Workers AI has no local version. The test tooling needs this set explicitly to reach it.
      AI: bindings.ai({ dev: { remote: true } }),
      // Created once with `cf d1 create`. Its ID is added here before the first deployment.
      DB: bindings.d1({ name: "edgepilot" }),
      // From the Access application. These are identifiers, not secrets. While they are empty, every
      // protected route returns 401.
      ACCESS_TEAM_DOMAIN: bindings.text(""),
      ACCESS_AUD: bindings.text(""),
    },
    // Hostname-based Access does not cover preview URLs, so they stay off.
    previewUrls: false,
    observability: { enabled: true },
  },
});
