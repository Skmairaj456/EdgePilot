import "./lib/zod-setup.ts";
import "./index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { EdgePilotApi } from "./api/client.ts";
import { App } from "./app/App.tsx";
import { applyPreferences, loadPreferences } from "./lib/preferences.ts";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

// Set the theme before the first paint.
applyPreferences(loadPreferences());

// Decided when building, so the normal build contains no demo records.
const api: EdgePilotApi =
  import.meta.env.MODE === "demo"
    ? (await import("./api/demo.ts")).createDemoApi()
    : (await import("./api/live.ts")).createLiveApi();

createRoot(root).render(
  <StrictMode>
    <App api={api} />
  </StrictMode>,
);
