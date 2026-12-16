import type { ReactNode } from "react";
import { cx } from "../../lib/cx.ts";

type Tab<T extends string> = { value: T; label: string; count?: number };
type Props<T extends string> = {
  label: string;
  tabs: Tab<T>[];
  value: T;
  onChange: (value: T) => void;
  children: ReactNode;
};

export function Tabs<T extends string>({ label, tabs, value, onChange, children }: Props<T>) {
  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex((tab) => tab.value === value);
    const go = { ArrowRight: index + 1, ArrowLeft: index - 1 + tabs.length, Home: 0, End: -1 }[
      event.key
    ];
    if (go === undefined) return;
    event.preventDefault();
    const next = go === -1 ? tabs.length - 1 : go % tabs.length;
    onChange(tabs[next]!.value);
    event.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")[next]?.focus();
  }
  return (
    <div>
      <div className="overflow-x-auto border-b border-line">
        <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex w-max gap-5">
          {tabs.map((tab) => {
            const selected = tab.value === value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                id={`tab-${tab.value}`}
                aria-selected={selected}
                aria-controls={`panel-${tab.value}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => onChange(tab.value)}
                className={cx(
                  "border-b-2 pt-1 pb-2.5 text-sm font-medium outline-offset-[-2px] transition-colors",
                  selected
                    ? "border-accent text-fg"
                    : "border-transparent text-fg-3 hover:text-fg-2",
                )}
              >
                {tab.label}
                {tab.count !== undefined && (
                  <span className="ml-1.5 font-mono text-xs text-fg-3">{tab.count}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div
        role="tabpanel"
        id={`panel-${value}`}
        aria-labelledby={`tab-${value}`}
        tabIndex={0}
        className="pt-5 outline-offset-4"
      >
        {children}
      </div>
    </div>
  );
}
