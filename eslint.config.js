import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

const forbid = (group, message) => ({
  "no-restricted-imports": ["error", { patterns: [{ group, message }] }],
});

const aiOnly = {
  selector: "MemberExpression[property.name='AI']",
  message: "Only src/worker/ai and the Workflow may use the AI binding.",
};
const sqlOnly = {
  selector: "CallExpression[callee.property.name='prepare']",
  message: "Only src/worker/db may run SQL, so that ownership checks stay in one place.",
};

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
    rules: { "no-restricted-syntax": ["error", aiOnly, sqlOnly] },
  },
  // A later block replaces the rule above, so each folder lists what still applies to it.
  // The Workflow hands the binding to src/worker/ai.
  {
    files: ["src/worker/{ai,workflow}/**/*.ts"],
    rules: { "no-restricted-syntax": ["error", sqlOnly] },
  },
  { files: ["src/worker/db/**/*.ts"], rules: { "no-restricted-syntax": ["error", aiOnly] } },
]);
