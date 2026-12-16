import { Check, type LucideIcon } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { cx } from "../../lib/cx.ts";

export type MenuItem = {
  label: string;
  hint?: string;
  icon?: LucideIcon;
  /** Set for options that can be on or off. */
  checked?: boolean;
  danger?: boolean;
  onSelect: () => void;
};
type Props = {
  label: string;
  trigger: ReactNode;
  triggerClass?: string;
  items: MenuItem[];
  header?: ReactNode;
  align?: "start" | "end";
  up?: boolean;
  /** Keep the menu open so that several options can be chosen. */
  multiple?: boolean;
};

export function Menu({
  label,
  trigger,
  triggerClass,
  items,
  header,
  align = "start",
  up,
  multiple,
}: Props) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const buttons = list.current?.querySelectorAll<HTMLElement>("[role^=menuitem]");
    const chosen = [...(buttons ?? [])].find((b) => b.ariaChecked === "true");
    (chosen ?? buttons?.[0])?.focus();
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const dismiss = () => {
    setOpen(false);
    button.current?.focus();
  };

  function onKeyDown(event: React.KeyboardEvent) {
    const buttons = [...(list.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
    const index = buttons.indexOf(document.activeElement as HTMLElement);
    const go = {
      ArrowDown: index + 1,
      ArrowUp: index - 1 + buttons.length,
      Home: 0,
      End: buttons.length - 1,
    }[event.key];
    if (go !== undefined) {
      event.preventDefault();
      buttons[go % buttons.length]?.focus();
    } else if (event.key === "Escape") {
      event.stopPropagation();
      event.preventDefault();
      dismiss();
    } else if (event.key === "Tab") setOpen(false);
  }

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={triggerClass}
      >
        {trigger}
      </button>
      {open && (
        <div
          className={cx(
            "absolute z-40 max-h-96 w-max min-w-52 max-w-72 animate-rise overflow-y-auto rounded-lg border border-line-strong bg-panel p-1 shadow-pop",
            align === "end" ? "right-0" : "left-0",
            up ? "bottom-full mb-1.5" : "top-full mt-1.5",
          )}
        >
          {header && <div className="border-b border-line px-2.5 pt-1.5 pb-2.5">{header}</div>}
          <div ref={list} id={id} role="menu" aria-label={label} onKeyDown={onKeyDown}>
            {items.map(({ icon: Icon, ...item }) => (
              <button
                key={item.label}
                type="button"
                tabIndex={-1}
                role={
                  item.checked === undefined
                    ? "menuitem"
                    : multiple
                      ? "menuitemcheckbox"
                      : "menuitemradio"
                }
                aria-checked={item.checked}
                onClick={() => {
                  item.onSelect();
                  if (!multiple) dismiss();
                }}
                className={cx(
                  "flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm outline-none hover:bg-hover focus-visible:bg-hover pointer-coarse:py-2.5",
                  item.danger ? "text-sev1" : "text-fg",
                )}
              >
                {Icon && <Icon aria-hidden="true" className="size-4 shrink-0 text-fg-3" />}
                <span className="min-w-0 flex-1">
                  <span className="block">{item.label}</span>
                  {item.hint && <span className="block text-xs text-fg-3">{item.hint}</span>}
                </span>
                {item.checked && (
                  <Check aria-hidden="true" className="size-4 shrink-0 text-accent" />
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
