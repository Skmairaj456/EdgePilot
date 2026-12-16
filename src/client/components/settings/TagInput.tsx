import { X } from "lucide-react";
import { useId, useState } from "react";
import { inputClass } from "../ui/Fields.tsx";

const MAX_TAGS = 30;

type Props = { label: string; hint: string; tags: string[]; onChange: (tags: string[]) => void };
export function TagInput({ label, hint, tags, onChange }: Props) {
  const [text, setText] = useState("");
  const id = useId();
  const full = tags.length >= MAX_TAGS;

  function add() {
    const tag = text.trim();
    setText("");
    if (tag && !tags.some((t) => t.toLowerCase() === tag.toLowerCase())) onChange([...tags, tag]);
  }

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {tags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <li
              key={tag}
              className="flex items-center rounded-sm border border-line bg-raised pl-2 text-sm"
            >
              {tag}
              <button
                type="button"
                aria-label={`Remove ${tag}`}
                onClick={() => onChange(tags.filter((t) => t !== tag))}
                className="grid size-6 place-items-center rounded-sm text-fg-3 hover:text-fg pointer-coarse:size-9"
              >
                <X aria-hidden="true" className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        id={id}
        aria-describedby={`${id}-hint`}
        value={text}
        maxLength={40}
        disabled={full}
        onChange={(event) => setText(event.target.value)}
        onBlur={add}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === ",") {
            event.preventDefault();
            add();
          }
        }}
        className={inputClass}
      />
      <p id={`${id}-hint`} className="text-xs text-fg-3">
        {full ? `That is the limit of ${MAX_TAGS}. Remove one to add another.` : hint}
      </p>
    </div>
  );
}
