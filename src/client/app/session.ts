import type { User } from "../../shared/api.ts";
import type { EdgePilotApi } from "../api/client.ts";
import { loadPreferences, type Preferences } from "../lib/preferences.ts";

/** What the application needs before the first screen. `email` is null in the demo. */
export type Session = { email: string | null; preferences: Preferences };

export const fromUser = ({ displayName, jobTitle, preferences }: User): Partial<Preferences> => ({
  displayName,
  role: jobTitle,
  ...preferences,
});

export async function loadSession(api: EdgePilotApi): Promise<Session> {
  const stored = loadPreferences();
  const [user, workspaces] = await Promise.all([api.getUser(), api.listWorkspaces()]);
  const known = workspaces.some((w) => w.id === stored.workspaceId);
  return {
    email: user?.email ?? null,
    preferences: {
      ...stored,
      ...(user && fromUser(user)),
      workspaceId: known ? stored.workspaceId : (workspaces[0]?.id ?? stored.workspaceId),
    },
  };
}
