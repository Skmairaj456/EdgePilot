import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/worker/index.ts" with { type: "cf-worker" };

// D1, the Durable Object, and the Workflow are added in the phase that first uses them.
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
      AI: bindings.ai(),
    },
    observability: { enabled: true },
  },
});
