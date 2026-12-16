import "./lib/zod-setup.ts";
import "./index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createDemoApi } from "./api/demo.ts";
import { App } from "./app/App.tsx";
import { applyPreferences, loadPreferences } from "./lib/preferences.ts";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

// Set the theme before the first paint.
applyPreferences(loadPreferences());

createRoot(root).render(
  <StrictMode>
    <App api={createDemoApi()} />
  </StrictMode>,
);
