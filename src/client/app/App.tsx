import { useState } from "react";
import { createBrowserRouter, type RouteObject, RouterProvider } from "react-router";
import type { EdgePilotApi } from "../api/client.ts";
import { ApiContext } from "../api/context.ts";
import { ToastProvider } from "../components/ui/Toasts.tsx";
import { PreferencesProvider } from "./preferences.tsx";
import { routes } from "./routes.tsx";

type Props = {
  api: EdgePilotApi;
  createRouter?: (routes: RouteObject[]) => ReturnType<typeof createBrowserRouter>;
};

export function App({ api, createRouter = createBrowserRouter }: Props) {
  const [router] = useState(() => createRouter(routes));
  return (
    <ApiContext value={api}>
      <PreferencesProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </PreferencesProvider>
    </ApiContext>
  );
}
