import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { updatePreferencesSchema } from "../../shared/api.ts";
import { useApi } from "../api/context.ts";
import { useToast } from "../components/ui/Toasts.tsx";
import { applyPreferences, type Preferences, savePreferences } from "../lib/preferences.ts";
import { fromUser, type Session } from "./session.ts";

type Value = {
  preferences: Preferences;
  /** Null in the demo. */
  email: string | null;
  /** Applies at once. A failure is undone and reported. */
  update: (patch: Partial<Preferences>) => void;
  /** The same, and returns what was stored, or null after a failure. */
  save: (patch: Partial<Preferences>) => Promise<Partial<Preferences> | null>;
};
const PreferencesContext = createContext<Value | null>(null);

export function usePreferences(): Value {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error("PreferencesProvider is missing");
  return value;
}

export function PreferencesProvider({
  session,
  children,
}: {
  session: Session;
  children: ReactNode;
}) {
  const api = useApi();
  const toast = useToast();
  const [preferences, setPreferences] = useState(session.preferences);
  const { email } = session;

  const save = useCallback(
    async (patch: Partial<Preferences>) => {
      let before: Preferences | undefined;
      setPreferences((current) => {
        before = current;
        return { ...current, ...patch };
      });
      // Appearance stays in this browser. The rest belongs to the account.
      const settings = Object.fromEntries(
        Object.entries(patch).filter(([key]) => key in updatePreferencesSchema.shape),
      );
      const { displayName, role } = patch;
      if (email === null) return patch;
      try {
        let stored: Partial<Preferences> = {};
        if (displayName !== undefined || role !== undefined) {
          stored = fromUser(await api.saveUser({ displayName, jobTitle: role }));
        }
        if (Object.keys(settings).length) stored = fromUser(await api.savePreferences(settings));
        // The server may have hidden a secret, so show what it kept.
        const kept = Object.fromEntries(
          Object.entries(stored).filter(([key]) => key in patch),
        ) as Partial<Preferences>;
        setPreferences((current) => ({ ...current, ...kept }));
        return { ...patch, ...kept };
      } catch {
        setPreferences((current) => ({
          ...current,
          ...Object.fromEntries(
            Object.keys(patch).map((key) => [key, before?.[key as keyof Preferences]]),
          ),
        }));
        toast("That could not be saved. Nothing was changed.");
        return null;
      }
    },
    [api, email, toast],
  );
  const update = useCallback((patch: Partial<Preferences>) => void save(patch), [save]);

  useEffect(() => {
    applyPreferences(preferences);
    savePreferences(preferences, email !== null);
    if (preferences.theme !== "system") return;
    const query = matchMedia("(prefers-color-scheme: light)");
    const follow = () => applyPreferences(preferences);
    query.addEventListener("change", follow);
    return () => query.removeEventListener("change", follow);
  }, [preferences, email]);

  return (
    <PreferencesContext value={{ preferences, email, update, save }}>{children}</PreferencesContext>
  );
}
