import type { ReactNode } from "react";

type Props = { title: string; description: ReactNode; children: ReactNode };
export function SettingsSection({ title, description, children }: Props) {
  return (
    <section className="max-w-2xl space-y-6">
      <div className="border-b border-line pb-4">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-1 text-fg-2">{description}</p>
      </div>
      {children}
    </section>
  );
}

/** A named choice with its control beside it, or below it on a narrow screen. */
export function SettingRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-3">
      <div className="min-w-0 max-w-sm">
        <p className="text-sm font-medium">{label}</p>
        <p className="mt-0.5 text-sm text-fg-3">{hint}</p>
      </div>
      {children}
    </div>
  );
}
