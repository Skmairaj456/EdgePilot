import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import {
  applyPreferences,
  loadPreferences,
  type Preferences,
  savePreferences,
} from "../lib/preferences.ts";

type Value = { preferences: Preferences; update: (patch: Partial<Preferences>) => void };
const PreferencesContext = createContext<Value | null>(null);

export function usePreferences(): Value {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error("PreferencesProvider is missing");
  return value;
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(loadPreferences);
  const update = useCallback(
    (patch: Partial<Preferences>) => setPreferences((current) => ({ ...current, ...patch })),
    [],
  );

  useEffect(() => {
    applyPreferences(preferences);
    savePreferences(preferences);
    if (preferences.theme !== "system") return;
    const query = matchMedia("(prefers-color-scheme: light)");
    const follow = () => applyPreferences(preferences);
    query.addEventListener("change", follow);
    return () => query.removeEventListener("change", follow);
  }, [preferences]);

  return <PreferencesContext value={{ preferences, update }}>{children}</PreferencesContext>;
}
