import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { DEVELOPMENT_EMAIL } from "./src/worker/auth/development.ts";

/** Fails the build if the local sign-in, which checks nothing, is still in it. */
const rejectDevelopmentIdentity: Plugin = {
  name: "reject-development-identity",
  apply: "build",
  generateBundle(_options, bundle) {
    for (const file of Object.values(bundle)) {
      if (file.type === "chunk" && file.code.includes(DEVELOPMENT_EMAIL)) {
        this.error(`${file.fileName} contains the development identity.`);
      }
    }
  },
};

export default defineConfig(({ mode, command, isPreview }) => ({
  // Not import.meta.env.DEV, because that is also true in a build that runs with NODE_ENV=development.
  define: { __LOCAL_DEV__: JSON.stringify(command === "serve" && !isPreview) },
  plugins: [
    rejectDevelopmentIdentity,
    react(),
    tailwindcss(),
    // Workers AI has no local version, so it needs a Cloudflare sign-in. Offline mode runs
    // everything else, and AI calls fail with an error.
    cloudflare({ remoteBindings: mode !== "offline" && mode !== "demo" }),
  ],
  environments: {
    client: {
      build: {
        // The Content-Security-Policy blocks data: URLs, so small fonts must stay separate files.
        assetsInlineLimit: 0,
        // Framework code changes rarely, so browsers can keep it when the application changes.
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
                {
                  // Holds Zod together with its setup, so that the setup runs before any schema.
                  name: "zod",
                  test: /node_modules[\\/]zod[\\/]|zod-setup/,
                },
                {
                  name: "framework",
                  test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/,
                },
              ],
            },
          },
        },
      },
    },
  },
}));
