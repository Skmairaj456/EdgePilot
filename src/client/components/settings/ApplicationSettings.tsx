import { useState } from "react";
import { usePreferences } from "../../app/preferences.tsx";
import { dateTime } from "../../lib/format.ts";
import { defaults } from "../../lib/preferences.ts";
import { Button } from "../ui/Button.tsx";
import { inputClass, Segmented, Switch } from "../ui/Fields.tsx";
import { useToast } from "../ui/Toasts.tsx";
import { SettingRow, SettingsSection } from "./SettingsSection.tsx";

const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
const zones = [...new Set(["UTC", local, ...Intl.supportedValuesOf("timeZone")])];

export function ApplicationSettings() {
  const { preferences, update } = usePreferences();
  const toast = useToast();
  const [now] = useState(() => Date.now());
  return (
    <SettingsSection
      title="Application"
      description="Appearance and dates. Changes apply at once and are saved in this browser."
    >
      <div className="divide-y divide-line">
        <SettingRow label="Theme" hint="Dark is the default.">
          <Segmented
            label="Theme"
            value={preferences.theme}
            options={[
              { value: "dark", label: "Dark" },
              { value: "light", label: "Light" },
              { value: "system", label: "Match system" },
            ]}
            onChange={(theme) => update({ theme })}
          />
        </SettingRow>
        <SettingRow label="List density" hint="Compact fits more rows on the screen.">
          <Segmented
            label="List density"
            value={preferences.density}
            options={[
              { value: "comfortable", label: "Comfortable" },
              { value: "compact", label: "Compact" },
            ]}
            onChange={(density) => update({ density })}
          />
        </SettingRow>
        <SettingRow
          label="Time zone"
          hint={`Times look like this: ${dateTime(now, preferences.timezone)}`}
        >
          <select
            aria-label="Time zone"
            value={preferences.timezone}
            onChange={(event) => update({ timezone: event.target.value })}
            className={`${inputClass} sm:max-w-56`}
          >
            {zones.map((zone) => (
              <option key={zone}>{zone}</option>
            ))}
          </select>
        </SettingRow>
        <Switch
          label="Reduce motion"
          hint="Turn off animation, even if your system allows it."
          checked={preferences.reduceMotion}
          onChange={(reduceMotion) => update({ reduceMotion })}
        />
        <SettingRow
          label="Reset appearance"
          hint="Restore the theme, density, time zone, and motion settings."
        >
          <Button
            onClick={() => {
              const { theme, density, timezone, reduceMotion } = defaults();
              update({ theme, density, timezone, reduceMotion });
              toast("Appearance reset");
            }}
          >
            Reset
          </Button>
        </SettingRow>
      </div>
    </SettingsSection>
  );
}
