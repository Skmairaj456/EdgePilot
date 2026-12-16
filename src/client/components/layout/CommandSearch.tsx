import { ArrowRight, BookOpen, type LucideIcon, Siren, Workflow } from "lucide-react";
import { useId, useState } from "react";
import { useNavigate } from "react-router";
import { useResource } from "../../api/context.ts";
import { usePreferences } from "../../app/preferences.tsx";
import { matches } from "../../lib/analytics.ts";
import { cx } from "../../lib/cx.ts";
import { runStatusLabel, severityLabel, statusLabel } from "../../lib/format.ts";
import { Dialog } from "../ui/Dialog.tsx";
import { primaryNav, settingsNav } from "./navigation.ts";

type Result = {
  id: string;
  group: string;
  label: string;
  hint?: string;
  to: string;
  icon: LucideIcon;
};

export function CommandSearch({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const navigate = useNavigate();
  const listId = useId();
  const { workspaceId } = usePreferences().preferences;
  const { data } = useResource(`search:${workspaceId}`, async (api) => {
    const [incidents, runs, articles] = await Promise.all([
      api.listIncidents({ workspaceId, pageSize: 200 }),
      api.listInvestigations({ workspaceId }),
      api.listArticles(),
    ]);
    return { incidents: incidents.items, runs, articles };
  });

  const limit = query ? 5 : 3;
  const results: Result[] = [
    ...(data?.incidents ?? [])
      .filter((i) => matches(query, i.id, i.title, ...i.affectedServices))
      .slice(0, limit)
      .map((i) => ({
        id: i.id,
        group: "Incidents",
        label: i.title,
        hint: `${i.id} · ${severityLabel[i.severity]} · ${statusLabel[i.status]}`,
        to: `/incidents/${i.id}`,
        icon: Siren,
      })),
    ...(query ? (data?.runs ?? []) : [])
      .filter((r) => matches(query, r.id, r.incident.title))
      .slice(0, 3)
      .map((r) => ({
        id: r.id,
        group: "Workflow runs",
        label: r.incident.title,
        hint: `${r.id} · ${runStatusLabel[r.status]}`,
        to: `/workflows/${r.id}`,
        icon: Workflow,
      })),
    ...(query ? (data?.articles ?? []) : [])
      .filter((a) => matches(query, a.title, a.summary, ...a.services))
      .slice(0, 4)
      .map((a) => ({
        id: a.slug,
        group: "Knowledge base",
        label: a.title,
        to: `/knowledge/${a.slug}`,
        icon: BookOpen,
      })),
    ...[...primaryNav, settingsNav]
      .filter((n) => matches(query, n.label))
      .map((n) => ({ id: n.to, group: "Go to", label: n.label, to: n.to, icon: n.icon })),
  ];
  const selected = Math.min(active, results.length - 1);
  const open = (result: Result | undefined) => {
    if (!result) return;
    onClose();
    void navigate(result.to);
  };

  return (
    <Dialog title="Search EdgePilot" hideTitle onClose={onClose} layout="search">
      <input
        data-autofocus
        role="combobox"
        aria-label="Search incidents, runs, articles, and pages"
        aria-expanded="true"
        aria-controls={listId}
        aria-activedescendant={results[selected] ? `${listId}-${selected}` : undefined}
        placeholder="Search incidents, runs, articles, and pages"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
          if (move && results.length) {
            event.preventDefault();
            const next = (selected + move + results.length) % results.length;
            setActive(next);
            document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: "nearest" });
          } else if (event.key === "Enter") open(results[selected]);
        }}
        className="sticky top-0 z-10 h-12 w-full border-b border-line bg-panel px-4 text-lg outline-none placeholder:text-fg-3"
      />
      <div id={listId} role="listbox" aria-label="Results" className="p-1.5">
        {results.map((result, i) => (
          <div key={result.id}>
            {results[i - 1]?.group !== result.group && (
              <p aria-hidden="true" className="px-2.5 pt-2.5 pb-1 text-xs text-fg-3">
                {result.group}
              </p>
            )}
            <div
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === selected}
              onPointerMove={() => setActive(i)}
              onClick={() => open(result)}
              className={cx(
                "flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2",
                i === selected && "bg-hover",
              )}
            >
              <result.icon aria-hidden="true" className="size-4 shrink-0 text-fg-3" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{result.label}</span>
                {result.hint && <span className="block text-xs text-fg-3">{result.hint}</span>}
              </span>
              {i === selected && <ArrowRight aria-hidden="true" className="size-3.5 text-fg-3" />}
            </div>
          </div>
        ))}
      </div>
      {!results.length && (
        <p role="status" className="px-4 pt-4 pb-8 text-center text-sm text-fg-3">
          Nothing matches “{query}”.
        </p>
      )}
    </Dialog>
  );
}
