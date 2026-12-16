import { usePreferences } from "../../app/preferences.tsx";
import type { Preferences } from "../../lib/preferences.ts";
import { Switch } from "../ui/Fields.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

const options: { key: keyof Preferences["notify"]; label: string; hint: string }[] = [
  {
    key: "severe",
    label: "Critical incidents",
    hint: "When a Sev 1 incident is opened.",
  },
  {
    key: "needsInput",
    label: "Questions for you",
    hint: "When an investigation is paused until you answer.",
  },
  { key: "reportReady", label: "Finished reports", hint: "When an investigation completes." },
  { key: "failed", label: "Failed investigations", hint: "When an investigation stops early." },
];

export function NotificationSettings() {
  const { preferences, update } = usePreferences();
  return (
    <SettingsSection
      title="Notifications"
      description="Choose what appears under the bell. EdgePilot does not send email or push messages."
    >
      <div className="divide-y divide-line">
        {options.map(({ key, label, hint }) => (
          <Switch
            key={key}
            label={label}
            hint={hint}
            checked={preferences.notify[key]}
            onChange={(checked) => update({ notify: { ...preferences.notify, [key]: checked } })}
          />
        ))}
      </div>
    </SettingsSection>
  );
}
