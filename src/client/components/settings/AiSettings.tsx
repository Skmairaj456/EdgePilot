import { usePreferences } from "../../app/preferences.tsx";
import { Segmented, Switch } from "../ui/Fields.tsx";
import { SettingRow, SettingsSection } from "./SettingsSection.tsx";

const detailHint = {
  brief: "Opens the root cause. Other stages stay closed until you open them.",
  standard: "Opens the root cause and the resolution plan.",
  detailed: "Opens every stage, including classification and evidence.",
};

export function AiSettings() {
  const { preferences, update } = usePreferences();
  return (
    <SettingsSection
      title="AI configuration"
      description="How investigations are shown and run. No AI model is connected to this interface yet."
    >
      <div className="divide-y divide-line">
        <SettingRow label="Detail shown first" hint={detailHint[preferences.responseDetail]}>
          <Segmented
            label="Detail shown first"
            value={preferences.responseDetail}
            options={[
              { value: "brief", label: "Brief" },
              { value: "standard", label: "Standard" },
              { value: "detailed", label: "Detailed" },
            ]}
            onChange={(responseDetail) => update({ responseDetail })}
          />
        </SettingRow>
        <Switch
          label="Ask when something is missing"
          hint="An investigation may pause to ask you one question. Applies once the assistant is connected."
          checked={preferences.askClarifications}
          onChange={(askClarifications) => update({ askClarifications })}
        />
        <SettingRow
          label="Model"
          hint="Chosen on the server. It cannot be changed here, and no key is ever shown or stored in the browser."
        >
          <p className="text-sm text-fg-2">Llama 3.3 70B on Workers AI</p>
        </SettingRow>
      </div>
    </SettingsSection>
  );
}
