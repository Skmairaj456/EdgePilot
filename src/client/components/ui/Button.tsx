import type { LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { Link, type LinkProps } from "react-router";
import { cx } from "../../lib/cx.ts";
import { Tooltip } from "./Tooltip.tsx";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Look = { variant?: Variant; icon?: LucideIcon };

const base =
  "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:h-10";
const variants: Record<Variant, string> = {
  primary: "bg-fg text-canvas hover:bg-fg-2",
  secondary: "border border-line-strong bg-raised text-fg hover:bg-hover",
  ghost: "text-fg-2 hover:bg-hover hover:text-fg",
  danger: "border border-sev1/40 text-sev1 hover:bg-sev1/10",
};

export function Button({
  variant = "secondary",
  icon: Icon,
  className,
  children,
  ...props
}: ComponentProps<"button"> & Look) {
  return (
    <button type="button" className={cx(base, variants[variant], className)} {...props}>
      {Icon && <Icon aria-hidden="true" className="size-3.5" />}
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = "secondary",
  icon: Icon,
  className,
  children,
  ...props
}: LinkProps & Look) {
  return (
    <Link className={cx(base, variants[variant], className)} {...props}>
      {Icon && <Icon aria-hidden="true" className="size-3.5" />}
      {children}
    </Link>
  );
}

type IconButtonProps = Omit<ComponentProps<"button">, "children"> & {
  label: string;
  icon: LucideIcon;
  side?: "top" | "bottom" | "right";
};

export function IconButton({ label, icon: Icon, side, className, ...props }: IconButtonProps) {
  return (
    <Tooltip content={label} side={side}>
      <button
        type="button"
        aria-label={label}
        className={cx(
          "grid size-8 shrink-0 place-items-center rounded-md text-fg-3 transition-colors hover:bg-hover hover:text-fg pointer-coarse:size-10",
          className,
        )}
        {...props}
      >
        <Icon aria-hidden="true" className="size-4" />
      </button>
    </Tooltip>
  );
}
