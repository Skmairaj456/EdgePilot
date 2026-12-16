import { type ReactNode, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Side = "top" | "bottom" | "right";
type Props = { content: ReactNode; side?: Side; disabled?: boolean; children: ReactNode };

/**
 * Shows extra text on hover and keyboard focus. It never holds the only copy of something
 * important, so it is hidden from assistive technology: the trigger carries its own label.
 */
export function Tooltip({ content, side = "top", disabled, children }: Props) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);

  const show = () => {
    const box = anchor.current?.firstElementChild?.getBoundingClientRect();
    if (!box || disabled) return;
    const middle = Math.min(Math.max(box.left + box.width / 2, 96), window.innerWidth - 96);
    if (side === "right") setPlace({ left: box.right + 8, top: box.top + box.height / 2 });
    else setPlace({ left: middle, top: side === "top" ? box.top - 6 : box.bottom + 6 });
  };
  const hide = () => setPlace(null);
  const shift = {
    top: "-translate-x-1/2 -translate-y-full",
    bottom: "-translate-x-1/2",
    right: "-translate-y-1/2",
  }[side];

  return (
    <span
      ref={anchor}
      className="contents"
      onPointerEnter={(event) => event.pointerType !== "touch" && show()}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(event) => event.target.matches(":focus-visible") && show()}
      onBlur={hide}
      onKeyDown={(event) => event.key === "Escape" && hide()}
    >
      {children}
      {place &&
        createPortal(
          <span
            aria-hidden="true"
            style={place}
            className={`pointer-events-none fixed z-50 w-max max-w-64 animate-fade rounded-md border border-line-strong bg-raised px-2 py-1 text-xs text-fg shadow-pop ${shift}`}
          >
            {content}
          </span>,
          document.body,
        )}
    </span>
  );
}
