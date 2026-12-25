import { CircleStop, RotateCw } from "lucide-react";
import { type FormEvent, useState } from "react";
import { errorText } from "../../api/client.ts";
import { useApi } from "../../api/context.ts";
import type { IncidentDetail, Investigation } from "../../api/types.ts";
import { isFinished } from "../../lib/runs.ts";
import { Button } from "../ui/Button.tsx";
import { Field, inputClass } from "../ui/Fields.tsx";
import { useToast } from "../ui/Toasts.tsx";

// Actions on a real run. The demo has no workflow, so it shows none of them.

/** Runs one action at a time, and shows why it failed. */
function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const act = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await work();
      toast(done);
      return true;
    } catch (error) {
      toast(errorText(error, "That did not work. Please try again."));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, act };
}

/** A new run with all the evidence so far. Only one run can be active. */
export function InvestigateAgain({
  incident,
  onStarted,
}: {
  incident: IncidentDetail;
  onStarted?: () => void;
}) {
  const api = useApi();
  const { busy, act } = useAction();
  const latest = incident.investigations[0];
  if (api.source === "demo" || (latest && !isFinished(latest))) return null;
  return (
    <Button
      icon={RotateCw}
      disabled={busy}
      onClick={() =>
        void act(() => api.startInvestigation(incident.id), "Investigation started").then(
          (ok) => ok && onStarted?.(),
        )
      }
    >
      Investigate again
    </Button>
  );
}

export function CancelRun({ run }: { run: Investigation }) {
  const api = useApi();
  const { busy, act } = useAction();
  if (api.source === "demo" || isFinished(run)) return null;
  return (
    <Button
      variant="danger"
      icon={CircleStop}
      disabled={busy}
      onClick={() => void act(() => api.cancelInvestigation(run.id), "Investigation cancelled")}
    >
      Cancel run
    </Button>
  );
}

/** The question that a paused run is waiting for, and a place to answer it. */
export function PendingQuestion({ run }: { run: Investigation }) {
  const api = useApi();
  const { busy, act } = useAction();
  const [answer, setAnswer] = useState("");
  if (!run.pendingQuestion) return null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (answer.trim()) void act(() => api.answerQuestion(run.id, answer.trim()), "Answer sent");
  };
  return (
    <div className="rounded-lg border border-sev3/40 bg-sev3/5 p-4">
      <p className="font-medium">Waiting for an answer</p>
      <p className="mt-1 text-fg-2">{run.pendingQuestion}</p>
      {api.source === "demo" ? (
        <p className="mt-2 text-sm text-fg-3">
          Answering is not available in the demo, because no workflow is running.
        </p>
      ) : (
        <form onSubmit={submit} className="mt-3 space-y-3">
          <Field
            label="Your answer"
            hint="Without an answer, the investigation continues after 10 minutes."
          >
            {(ids) => (
              <textarea
                {...ids}
                rows={2}
                maxLength={5_000}
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                className={inputClass}
              />
            )}
          </Field>
          <Button type="submit" variant="primary" disabled={busy || !answer.trim()}>
            Send answer
          </Button>
        </form>
      )}
    </div>
  );
}
