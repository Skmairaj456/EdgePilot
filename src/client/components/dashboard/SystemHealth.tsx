import { useEffect, useState } from "react";
import { useApi, useResource } from "../../api/context.ts";
import { fetchHealth } from "../../api/health.ts";
import type { ServiceHealth } from "../../api/types.ts";
import { cx } from "../../lib/cx.ts";
import { Panel } from "../ui/Panel.tsx";

const statusText = {
  operational: "Operational",
  degraded: "Degraded",
  down: "Down",
  unknown: "Unknown",
};
const dot = { operational: "bg-ok", degraded: "bg-sev3", down: "bg-sev1", unknown: "bg-fg-3" };

function Row(props: {
  name: string;
  detail: string;
  tone: string;
  text: string;
  hollow?: boolean;
}) {
  return (
    <li className="flex items-center justify-between gap-4 py-2.5 first:pt-1 last:pb-0">
      <div>
        <p className="text-sm font-medium">{props.name}</p>
        <p className="text-xs text-fg-3">{props.detail}</p>
      </div>
      <p className="flex items-center gap-2 text-sm text-fg-2">
        <span
          aria-hidden="true"
          className={cx("size-2 rounded-full", props.tone, props.hollow && "opacity-60")}
        />
        {props.text}
      </p>
    </li>
  );
}

/** Calls the Worker's own health route, also in the demo. */
function ApplicationRow() {
  const [state, setState] = useState<"checking" | "up" | "down">("checking");
  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal)
      .then(() => setState("up"))
      .catch(() => {
        if (!controller.signal.aborted) setState("down");
      });
    return () => controller.abort();
  }, []);
  const text = { checking: "Checking", up: "Responding", down: "Not responding" }[state];
  const tone = { checking: "bg-fg-3", up: "bg-ok", down: "bg-sev1" }[state];
  return <Row name="Application" detail="Real check of this app's API" tone={tone} text={text} />;
}

export function SystemHealth() {
  const { source } = useApi();
  const { data = [] } = useResource<ServiceHealth[]>("health", (api) => api.listServiceHealth());
  return (
    <Panel title="System health" note="Not a Cloudflare status page">
      <ul className="divide-y divide-line">
        <ApplicationRow />
        {data.map((s) => (
          <Row
            key={s.id}
            name={s.name}
            detail={s.detail}
            tone={dot[s.status]}
            text={statusText[s.status]}
            hollow={source === "demo"}
          />
        ))}
      </ul>
    </Panel>
  );
}
