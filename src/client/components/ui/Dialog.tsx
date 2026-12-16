import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { cx } from "../../lib/cx.ts";
import { IconButton } from "./Button.tsx";

const layouts = {
  normal: "m-auto w-[min(30rem,calc(100vw-2rem))] rounded-lg border",
  wide: "m-auto w-[min(38rem,calc(100vw-2rem))] rounded-lg border",
  search: "mx-auto mt-[12dvh] mb-auto w-[min(38rem,calc(100vw-2rem))] rounded-lg border",
  drawer: "m-0 h-dvh max-h-none w-72 border-r",
};

type Props = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  hideTitle?: boolean;
  layout?: keyof typeof layouts;
};

/** A native modal dialog: the browser traps focus, handles Escape, and restores focus on close. */
export function Dialog({ title, onClose, children, footer, hideTitle, layout = "normal" }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // React's autoFocus runs before the dialog is visible, so it has no effect here.
    dialog?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => event.target === ref.current && onClose()}
      className={cx(
        "border-line-strong p-0 text-fg shadow-pop",
        layout === "drawer" ? "bg-sidebar" : "bg-panel",
        layouts[layout],
      )}
    >
      <div className={cx("flex flex-col", layout === "drawer" ? "h-full" : "max-h-[85dvh]")}>
        <div
          className={cx(
            "flex items-center justify-between gap-4 border-b border-line py-2.5 pr-2.5 pl-5",
            hideTitle && "sr-only",
          )}
        >
          <h2 id={titleId} className="font-semibold">
            {title}
          </h2>
          {!hideTitle && <IconButton label="Close" icon={X} onClick={onClose} />}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && (
          <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>
        )}
      </div>
    </dialog>
  );
}
