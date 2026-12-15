import { useEffect, useState } from "react";
import { fetchHealth } from "../lib/api.ts";

type Status = "checking" | "online" | "offline";

const statusText: Record<Status, string> = {
  checking: "Checking the API…",
  online: "API is online",
  offline: "API is unreachable",
};

const dotColor: Record<Status, string> = {
  checking: "bg-zinc-400",
  online: "bg-emerald-600",
  offline: "bg-red-600",
};

export function App() {
  const [status, setStatus] = useState<Status>("checking");

  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal)
      .then(() => setStatus("online"))
      .catch(() => {
        if (!controller.signal.aborted) setStatus("offline");
      });
    return () => controller.abort();
  }, []);

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-3 px-6 text-zinc-900">
      <h1 className="text-3xl font-semibold tracking-tight">EdgePilot</h1>
      <p className="text-zinc-600">
        Incident investigation is under construction. This page confirms that the app and its API
        are running.
      </p>
      <p role="status" className="flex items-center gap-2 text-sm">
        <span aria-hidden="true" className={`size-2 rounded-full ${dotColor[status]}`} />
        {statusText[status]}
      </p>
    </main>
  );
}
