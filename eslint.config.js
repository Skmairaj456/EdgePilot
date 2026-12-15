import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

const forbid = (group, message) => ({
  "no-restricted-imports": ["error", { patterns: [{ group, message }] }],
});

export default defineConfig([
  globalIgnores([".cloudflare/", "dist/", "coverage/"]),
  js.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        project: ["./tsconfig.worker.json", "./tsconfig.client.json", "./tsconfig.node.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: { "@typescript-eslint/consistent-type-imports": "error" },
  },
  {
    files: ["src/client/**/*.{ts,tsx}"],
    extends: [reactHooks.configs.flat.recommended],
    rules: forbid(["**/worker/**"], "The client must not import Worker code. Use src/shared."),
  },
  {
    files: ["src/shared/**/*.ts"],
    rules: forbid(["**/worker/**", "**/client/**"], "Shared code must not depend on either side."),
  },
  {
    files: ["src/worker/**/*.ts"],
    rules: forbid(["**/client/**"], "The Worker must not import client code."),
  },
  {
    files: ["src/worker/**/*.ts"],
    ignores: ["src/worker/ai/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "MemberExpression[property.name='AI']",
          message: "Only src/worker/ai may use the AI binding.",
        },
      ],
    },
  },
]);
