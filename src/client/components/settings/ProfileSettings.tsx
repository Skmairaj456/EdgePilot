import { useState } from "react";
import { usePreferences } from "../../app/preferences.tsx";
import { Button } from "../ui/Button.tsx";
import { Field, inputClass } from "../ui/Fields.tsx";
import { useToast } from "../ui/Toasts.tsx";
import { SettingsSection } from "./SettingsSection.tsx";

export function ProfileSettings() {
  const { preferences, update } = usePreferences();
  const toast = useToast();
  const [name, setName] = useState(preferences.displayName);
  const [role, setRole] = useState(preferences.role);
  const missing = name.trim() === "";
  const unchanged = name === preferences.displayName && role === preferences.role;
  return (
    <SettingsSection
      title="Profile"
      description="How you appear in EdgePilot. Sign-in is not connected yet, so this is a demo profile."
    >
      <form
        noValidate
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (missing) return;
          update({ displayName: name.trim(), role: role.trim() });
          setName(name.trim());
          setRole(role.trim());
          toast("Profile saved in this browser");
        }}
      >
        <Field label="Display name" error={missing ? "Enter a name." : null}>
          {(ids) => (
            <input
              {...ids}
              value={name}
              maxLength={60}
              autoComplete="off"
              aria-invalid={missing}
              onChange={(event) => setName(event.target.value)}
              className={inputClass}
            />
          )}
        </Field>
        <Field label="Role or team">
          {(ids) => (
            <input
              {...ids}
              value={role}
              maxLength={60}
              autoComplete="off"
              onChange={(event) => setRole(event.target.value)}
              className={inputClass}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" disabled={missing || unchanged}>
          Save profile
        </Button>
      </form>
    </SettingsSection>
  );
}
