import { useEffect, useState } from "react";
import { createBrowserRouter, type RouteObject, RouterProvider } from "react-router";
import type { EdgePilotApi } from "../api/client.ts";
import { ApiContext } from "../api/context.ts";
import { Load } from "../components/ui/States.tsx";
import { ToastProvider } from "../components/ui/Toasts.tsx";
import { PreferencesProvider } from "./preferences.tsx";
import { routes } from "./routes.tsx";
import { loadSession, type Session } from "./session.ts";

type Props = {
  api: EdgePilotApi;
  createRouter?: (routes: RouteObject[]) => ReturnType<typeof createBrowserRouter>;
};

export function App({ api, createRouter = createBrowserRouter }: Props) {
  const [router] = useState(() => createRouter(routes));
  const [attempt, setAttempt] = useState(0);
  const [session, setSession] = useState<{ data?: Session; error?: Error }>({});
  useEffect(() => {
    let current = true;
    loadSession(api).then(
      (data) => current && setSession({ data }),
      (error: unknown) =>
        current && setSession({ error: error instanceof Error ? error : new Error("Unknown") }),
    );
    return () => {
      current = false;
    };
  }, [api, attempt]);

  return (
    <ApiContext value={api}>
      <ToastProvider>
        <Load
          resource={{
            data: session.data,
            error: session.error,
            retry: () => setAttempt((n) => n + 1),
          }}
          skeleton={<></>}
        >
          {(data) => (
            <PreferencesProvider session={data}>
              <RouterProvider router={router} />
            </PreferencesProvider>
          )}
        </Load>
      </ToastProvider>
    </ApiContext>
  );
}
