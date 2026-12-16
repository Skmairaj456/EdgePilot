import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => ({
  test: {
    projects: [
      {
        test: { name: "unit", include: ["test/unit/**/*.test.ts"], environment: "node" },
      },
      {
        // Runs inside workerd. Remote bindings are off, so tests can never call the live model.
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
