import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Calls the real, billed model through the Workers AI binding. Never run in CI.
export default defineConfig({
  plugins: [cloudflareTest({ config: true, remoteBindings: true })],
  test: {
    include: ["test/evals/**/*.eval.ts"],
    testTimeout: 300_000,
    silent: false, // The printed results are the point of this run.
    provide: { incidentLimit: Number(process.env.EVAL_INCIDENTS ?? 3) },
  },
});
