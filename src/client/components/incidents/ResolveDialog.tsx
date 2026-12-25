import { useState } from "react";
import { useApi } from "../../api/context.ts";
import type { Incident } from "../../api/types.ts";
import { Button } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Field, inputClass } from "../ui/Fields.tsx";
import { useToast } from "../ui/Toasts.tsx";

export function ResolveDialog({ incident, onClose }: { incident: Incident; onClose: () => void }) {
  const api = useApi();
  const toast = useToast();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!note.trim()) return setError("Say what fixed it, so the next person can find it.");
    try {
      await api.updateIncident(incident.id, { status: "resolved", resolutionNote: note.trim() });
      toast(
        `${incident.ref} resolved${api.source === "demo" ? ". Demo changes last until you reload." : ""}`,
      );
      onClose();
    } catch {
      setError("The incident could not be updated. Nothing was changed.");
    }
  }

  return (
    <Dialog
      title={`Resolve ${incident.ref}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="resolve">
            Resolve incident
          </Button>
        </>
      }
    >
      <form id="resolve" noValidate onSubmit={(event) => void submit(event)} className="p-5">
        <Field
          label="What fixed it?"
          hint="EdgePilot uses this when a similar incident happens."
          error={error}
        >
          {(ids) => (
            <textarea
              {...ids}
              data-autofocus
              rows={4}
              maxLength={1_000}
              value={note}
              aria-invalid={error !== null}
              onChange={(event) => {
                setNote(event.target.value);
                setError(null);
              }}
              className={inputClass}
            />
          )}
        </Field>
      </form>
    </Dialog>
  );
}
