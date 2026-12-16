import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    // Workers AI has no local version, so it needs a Cloudflare sign-in. Offline mode runs
    // everything else, and AI calls fail with an error.
    cloudflare({ remoteBindings: mode !== "offline" }),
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
