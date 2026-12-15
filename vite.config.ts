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
}));
