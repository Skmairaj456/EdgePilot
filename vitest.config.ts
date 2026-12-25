import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => ({
  test: {
    projects: [
      {
        test: { name: "unit", include: ["test/unit/**/*.test.ts"], environment: "node" },
      },
      {
        test: {
          name: "client",
          include: ["test/client/**/*.test.{ts,tsx}"],
          environment: "jsdom",
          setupFiles: ["test/client/setup.ts"],
          testTimeout: 20_000,
        },
      },
      {
        // Runs inside workerd. Remote bindings are off, so tests can never call the live model.
        // Tests exercise the production sign-in path.
        define: { __LOCAL_DEV__: "false" },
        plugins: [cloudflareTest({ config: true, remoteBindings: false })],
        test: {
          name: "integration",
          include: ["test/integration/**/*.test.ts"],
          provide: { migrations: await readD1Migrations("./migrations") },
        },
      },
    ],
  },
}));
