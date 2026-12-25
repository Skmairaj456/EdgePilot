import { z } from "zod";

// An unknown zone makes every date on the page throw, so it must not be loaded from storage.
function isTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return true;
  } catch {
    return false;
  }
}

// The first group belongs to the account and is saved on the server. The second stays in this
// browser. The demo has no account, so it keeps everything in the browser.
export const preferencesSchema = z.object({
  responseDetail: z.enum(["brief", "standard", "detailed"]).catch("standard"),
  timezone: z.string().refine(isTimeZone).catch("UTC"),
  techStack: z.array(z.string().max(40)).max(30).catch([]),
  customContext: z.string().max(2_000).catch(""),
  askClarifications: z.boolean().catch(true),
  usePastIncidents: z.boolean().catch(true),
  displayName: z.string().max(60).catch("Demo engineer"),
  role: z.string().max(60).catch("Platform engineering"),

  workspaceId: z.string().catch("platform"),
  theme: z.enum(["dark", "light", "system"]).catch("dark"),
  density: z.enum(["comfortable", "compact"]).catch("comfortable"),
  reduceMotion: z.boolean().catch(false),
  sidebarCollapsed: z.boolean().catch(false),
  notify: z
    .object({
      severe: z.boolean(),
      reportReady: z.boolean(),
      needsInput: z.boolean(),
      failed: z.boolean(),
    })
    .catch({ severe: true, reportReady: true, needsInput: true, failed: true }),
});
export type Preferences = z.infer<typeof preferencesSchema>;

const browserOnly = preferencesSchema.pick({
  workspaceId: true,
  theme: true,
  density: true,
  reduceMotion: true,
  sidebarCollapsed: true,
  notify: true,
});
const KEY = "edgepilot.preferences";
export const defaults = (): Preferences => preferencesSchema.parse({});

export function loadPreferences(): Preferences {
  try {
    return preferencesSchema.parse(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    return defaults();
  }
}

export function savePreferences(preferences: Preferences, hasAccount = false) {
  // Notes about someone's systems should not stay behind on a shared computer.
  const stored = hasAccount ? browserOnly.parse(preferences) : preferences;
  try {
    localStorage.setItem(KEY, JSON.stringify(stored));
  } catch {
    // Storage can be full or blocked. The preferences still apply until the page is closed.
  }
}

export function resolveTheme(theme: Preferences["theme"]): "dark" | "light" {
  if (theme !== "system") return theme;
  return matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function applyPreferences(preferences: Preferences) {
  const { dataset } = document.documentElement;
  dataset.theme = resolveTheme(preferences.theme);
  dataset.density = preferences.density;
  dataset.motion = preferences.reduceMotion ? "reduced" : "full";
}
