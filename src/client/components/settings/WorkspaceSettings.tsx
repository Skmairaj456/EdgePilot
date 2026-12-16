import { useResource } from "../../api/context.ts";
import { usePreferences } from "../../app/preferences.tsx";
import { plural } from "../../lib/format.ts";
import { Load } from "../ui/States.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

export function WorkspaceSettings() {
  const { preferences, update } = usePreferences();
  const resource = useResource("workspaces:counts", async (api) =>
    Promise.all(
      (await api.listWorkspaces()).map(async (workspace) => {
        const query = { workspaceId: workspace.id, pageSize: 1 };
        const [all, resolved] = await Promise.all([
          api.listIncidents(query),
          api.listIncidents({ ...query, status: ["resolved"] }),
        ]);
        return { ...workspace, incidents: all.total, active: all.total - resolved.total };
      }),
    ),
  );
  return (
    <SettingsSection
      title="Workspace"
      description="Each workspace has its own incidents, investigations, and metrics. Conversations and articles are shared."
    >
      <Load resource={resource}>
        {(workspaces) => (
          <div
            role="radiogroup"
            aria-label="Active workspace"
            className="divide-y divide-line overflow-hidden rounded-lg border border-line"
          >
            {workspaces.map((w) => (
              <label
                key={w.id}
                className="flex cursor-pointer items-center gap-4 bg-panel p-4 hover:bg-raised has-focus-visible:outline-2 has-focus-visible:outline-offset-[-2px] has-focus-visible:outline-accent"
              >
                <input
                  type="radio"
                  name="workspace"
                  checked={w.id === preferences.workspaceId}
                  onChange={() => update({ workspaceId: w.id })}
                  className="size-4 accent-accent outline-none"
                />
                <span>
                  <span className="block font-medium">{w.name}</span>
                  <span className="block text-sm text-fg-3">
                    {w.detail}. {plural(w.incidents, "incident")}, {w.active} active.
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
      </Load>
    </SettingsSection>
  );
}
