import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "../../lib/cx.ts";

type Props = {
  title?: ReactNode;
  note?: ReactNode;
  action?: ReactNode;
  /** Set to false when the content draws its own edges, such as a table. */
  padded?: boolean;
  className?: string;
  children: ReactNode;
};

export function Panel({ title, note, action, padded = true, className, children }: Props) {
  return (
    <section
      className={cx("flex min-w-0 flex-col rounded-lg border border-line bg-panel", className)}
    >
      {title && (
        <div className="flex min-h-11 items-center justify-between gap-3 px-4 pt-2.5">
          <div className="flex flex-wrap items-baseline gap-x-2.5">
            <h2 className="text-base font-semibold">{title}</h2>
            {note && <span className="text-xs text-fg-3">{note}</span>}
          </div>
          {action}
        </div>
      )}
      <div className={cx("min-h-0 flex-1", padded && (title ? "px-4 pt-2 pb-4" : "p-4"))}>
        {children}
      </div>
    </section>
  );
}

type DisclosureProps = {
  summary: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  children: ReactNode;
};
export function Disclosure({ summary, defaultOpen, className, children }: DisclosureProps) {
  return (
    <details open={defaultOpen} className={className}>
      <summary className="flex list-none items-center gap-2 rounded-md [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden="true"
          className="size-3.5 shrink-0 text-fg-3 transition-transform [details[open]>summary>&]:rotate-90"
        />
        <span className="min-w-0 flex-1">{summary}</span>
      </summary>
      {children}
    </details>
  );
}
