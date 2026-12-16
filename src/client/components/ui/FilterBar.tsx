import { ChevronDown, X } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "../../lib/cx.ts";
import type { Filters } from "../../lib/useFilters.ts";
import { Button } from "./Button.tsx";
import { SearchInput } from "./Fields.tsx";
import { Menu } from "./Menu.tsx";

const triggerClass =
  "inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-sm transition-colors hover:bg-hover pointer-coarse:h-10";

type FilterProps<T extends string> = {
  filters: Filters;
  name: string;
  label: string;
  options: readonly T[];
  labels: Record<T, string>;
};
/** Chooses any number of values for one field. */
export function FilterMenu<T extends string>(props: FilterProps<T>) {
  const { filters, name, label, options, labels } = props;
  const chosen = filters.list(name, options);
  const text =
    chosen.length === 0
      ? label
      : chosen.length === 1
        ? labels[chosen[0]!]
        : `${label}: ${chosen.length}`;
  return (
    <Menu
      label={chosen.length ? `${label}: ${chosen.map((c) => labels[c]).join(", ")}` : label}
      multiple
      triggerClass={cx(
        triggerClass,
        chosen.length ? "border-accent/60 text-fg" : "border-line-strong text-fg-2",
      )}
      trigger={
        <>
          {text}
          <ChevronDown aria-hidden="true" className="size-3.5 text-fg-3" />
        </>
      }
      items={options.map((value) => ({
        label: labels[value],
        checked: chosen.includes(value),
        onSelect: () => filters.toggle(name, value, options),
      }))}
    />
  );
}

type ChoiceProps<T extends string> = {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
};
/** Chooses exactly one value, such as a sort order. */
export function ChoiceMenu<T extends string>({ label, value, options, onChange }: ChoiceProps<T>) {
  const current = options.find((o) => o.value === value)?.label;
  return (
    <Menu
      label={`${label}: ${current}`}
      triggerClass={cx(triggerClass, "border-line-strong text-fg-2")}
      trigger={
        <>
          <span className="text-fg-3">{label}</span> {current}
          <ChevronDown aria-hidden="true" className="size-3.5 text-fg-3" />
        </>
      }
      items={options.map((o) => ({
        label: o.label,
        checked: o.value === value,
        onSelect: () => onChange(o.value),
      }))}
    />
  );
}

type BarProps = { filters: Filters; searchLabel: string; children?: ReactNode };
export function FilterBar({ filters, searchLabel, children }: BarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SearchInput
        label={searchLabel}
        value={filters.q}
        onChange={(value) => filters.set("q", value || null)}
        className="w-full sm:w-72"
      />
      {children}
      {filters.key && (
        <Button variant="ghost" icon={X} onClick={filters.clear}>
          Clear
        </Button>
      )}
    </div>
  );
}
