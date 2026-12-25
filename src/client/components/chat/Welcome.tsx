import { useApi } from "../../api/context.ts";
import { samplePrompts } from "../../lib/sample-prompts.ts";

/** Shown before the first message. */
export function Welcome({
  disabled,
  onPick,
}: {
  disabled: boolean;
  onPick: (prompt: string) => void;
}) {
  const { source } = useApi();
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="m-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        <h2 className="text-2xl font-semibold tracking-tight">What is going wrong?</h2>
        <p className="mt-2 max-w-prose text-fg-2">
          Say what you see, when it began, and what changed. Pasted errors and logs help most: every
          conclusion points back to the evidence you give.
        </p>
        <h3 className="mt-8 text-sm text-fg-3">
          {source === "demo" ? "Sample prompts with prepared results" : "Examples to start from"}
        </h3>
        <ul className="mt-2 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2">
          {samplePrompts.map(({ label, prompt }) => (
            <li key={label} className="bg-panel">
              <button
                type="button"
                disabled={disabled}
                onClick={() => onPick(prompt)}
                className="h-full w-full p-4 text-left outline-offset-[-2px] transition-colors hover:bg-raised"
              >
                <span className="block text-sm font-medium">{label}</span>
                <span className="mt-1 block text-sm text-fg-3">{prompt}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
