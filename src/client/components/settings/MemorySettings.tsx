import { useState } from "react";
import { usePreferences } from "../../app/preferences.tsx";
import { Button } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Field, inputClass, Switch } from "../ui/Fields.tsx";
import { useToast } from "../ui/Toasts.tsx";
import { SettingsSection } from "./SettingsSection.tsx";
import { TagInput } from "./TagInput.tsx";

export function MemorySettings() {
  const { preferences, update, save } = usePreferences();
  const toast = useToast();
  const [context, setContext] = useState(preferences.customContext);
  const [clearing, setClearing] = useState(false);
  const isEmpty = !preferences.techStack.length && !preferences.customContext;
  return (
    <SettingsSection
      title="Memory"
      description="What EdgePilot should know before every investigation. The model receives it as evidence, and you can see it in the incident."
    >
      <Switch
        label="Learn from resolved incidents"
        hint="Use what fixed earlier incidents as evidence in similar ones."
        checked={preferences.usePastIncidents}
        onChange={(usePastIncidents) => update({ usePastIncidents })}
      />
      <TagInput
        label="Technology you run"
        hint="Press Enter after each one, such as PostgreSQL or Kubernetes."
        tags={preferences.techStack}
        onChange={(techStack) => update({ techStack })}
      />
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save({ customContext: context.trim() }).then((stored) => {
            if (!stored) return;
            // The server hides secrets, so what it kept can differ.
            setContext(stored.customContext ?? "");
            toast("Notes saved");
          });
        }}
      >
        <Field
          label="Notes about your systems"
          hint={`Do not enter passwords or keys. ${context.length.toLocaleString("en")} of 2,000 characters.`}
        >
          {(ids) => (
            <textarea
              {...ids}
              rows={5}
              maxLength={2_000}
              value={context}
              onChange={(event) => setContext(event.target.value)}
              className={inputClass}
            />
          )}
        </Field>
        <Button
          type="submit"
          variant="primary"
          disabled={context.trim() === preferences.customContext}
        >
          Save notes
        </Button>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
        <p className="text-sm text-fg-3">Remove the saved technology list and notes.</p>
        <Button variant="danger" disabled={isEmpty} onClick={() => setClearing(true)}>
          Clear memory
        </Button>
      </div>
      {clearing && (
        <Dialog
          title="Clear memory?"
          onClose={() => setClearing(false)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setClearing(false)}>
                Keep it
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  update({ techStack: [], customContext: "" });
                  setContext("");
                  setClearing(false);
                  toast("Memory cleared");
                }}
              >
                Clear memory
              </Button>
            </>
          }
        >
          <p className="p-5 text-fg-2">
            Your technology list and notes will be deleted. This cannot be undone.
          </p>
        </Dialog>
      )}
    </SettingsSection>
  );
}
