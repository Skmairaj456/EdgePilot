import { ArrowUp } from "lucide-react";
import { type FormEvent, useId } from "react";
import { cx } from "../../lib/cx.ts";

// The limit in the message contract, ARCHITECTURE.md section 9.
const MAX_LENGTH = 20_000;

type Props = {
  text: string;
  onChange: (text: string) => void;
  busy: boolean;
  note: string;
  onSend: () => void;
};

export function Composer({ text, onChange, busy, note, onSend }: Props) {
  const noteId = useId();
  const tooLong = text.length > MAX_LENGTH;
  const canSend = text.trim() !== "" && !tooLong && !busy;

  function send(event?: FormEvent) {
    event?.preventDefault();
    if (canSend) onSend();
  }

  return (
    <form onSubmit={send} className="mx-auto w-full max-w-3xl px-4 pt-2 pb-3 sm:px-6">
      <div className="flex items-end gap-2 rounded-lg border border-line-strong bg-panel p-2 transition-colors focus-within:border-accent">
        <textarea
          aria-label="Message"
          aria-describedby={noteId}
          aria-invalid={tooLong}
          rows={1}
          autoFocus={matchMedia("(pointer: fine)").matches}
          placeholder="Describe the incident, or paste an error or log"
          value={text}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            // While an input method is composing, Enter confirms a word.
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              send();
            }
          }}
          className="field-sizing-content max-h-[40dvh] min-h-8 min-w-0 flex-1 resize-none bg-transparent px-2 py-1 text-lg outline-none placeholder:text-fg-3 sm:text-base"
        />
        <button
          type="submit"
          aria-label="Send message"
          disabled={!canSend}
          className="grid size-8 shrink-0 place-items-center rounded-md bg-accent text-accent-ink transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:bg-raised disabled:text-fg-3 pointer-coarse:size-10"
        >
          <ArrowUp aria-hidden="true" className="size-4" />
        </button>
      </div>
      <p id={noteId} className={cx("mt-2 px-1 text-xs", tooLong ? "text-sev1" : "text-fg-3")}>
        {tooLong
          ? `${(text.length - MAX_LENGTH).toLocaleString("en")} characters over the limit. Keep only the relevant log lines.`
          : note}
        {!tooLong && (
          <span className="max-sm:hidden pointer-coarse:hidden"> Shift + Enter adds a line.</span>
        )}
      </p>
    </form>
  );
}
