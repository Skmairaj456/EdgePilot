import { Menu as MenuIcon, Monitor, Moon, Search, Sun } from "lucide-react";
import { type ReactNode, useEffect } from "react";
import { Link } from "react-router";
import { useApi, useConnectionLost } from "../../api/context.ts";
import { usePreferences } from "../../app/preferences.tsx";
import { cx } from "../../lib/cx.ts";
import { IconButton } from "../ui/Button.tsx";
import { DemoTag } from "../ui/Indicators.tsx";
import { Menu } from "../ui/Menu.tsx";
import { Notifications } from "./Notifications.tsx";
import { useShell } from "./shell.ts";
import { UserMenu } from "./UserMenu.tsx";

const themes = [
  { value: "dark", label: "Dark", icon: Moon },
  { value: "light", label: "Light", icon: Sun },
  { value: "system", label: "Match system", icon: Monitor },
] as const;

function ThemeMenu() {
  const { preferences, update } = usePreferences();
  const Icon = themes.find((t) => t.value === preferences.theme)!.icon;
  return (
    <Menu
      label="Theme"
      align="end"
      triggerClass="grid size-8 place-items-center rounded-md text-fg-3 hover:bg-hover hover:text-fg pointer-coarse:size-10"
      trigger={<Icon aria-hidden="true" className="size-4" />}
      items={themes.map(({ value, label, icon }) => ({
        label,
        icon,
        checked: preferences.theme === value,
        onSelect: () => update({ theme: value }),
      }))}
    />
  );
}

type Props = {
  title: string;
  /** Parent pages, shown before the title. */
  crumbs?: { to: string; label: string }[];
  actions?: ReactNode;
  /** Fills the height without padding, for screens that manage their own scrolling. */
  full?: boolean;
  children: ReactNode;
};

/** A screen: the top bar with its title and breadcrumbs, then the content. */
export function Page({ title, crumbs, actions, full, children }: Props) {
  const { openSearch, openNavigation } = useShell();
  const { source } = useApi();
  const lost = useConnectionLost();
  useEffect(() => {
    document.title = `${title} · EdgePilot`;
  }, [title]);

  return (
    <div className="flex h-dvh min-w-0 flex-1 flex-col">
      <header className="shrink-0 border-b border-line">
        <div className="flex h-14 items-center gap-1 px-3 sm:px-5">
          <IconButton
            label="Open navigation"
            icon={MenuIcon}
            side="bottom"
            className="lg:hidden"
            onClick={openNavigation}
          />
          <div className="flex min-w-0 flex-1 items-center gap-2 pl-1 lg:pl-0">
            {crumbs && (
              <nav aria-label="Breadcrumb" className="hidden shrink-0 sm:block">
                <ol className="flex gap-2 text-sm">
                  {crumbs.map((crumb) => (
                    <li key={crumb.to} className="flex gap-2">
                      <Link to={crumb.to} className="rounded-sm text-fg-3 hover:text-fg">
                        {crumb.label}
                      </Link>
                      <span aria-hidden="true" className="text-line-strong">
                        /
                      </span>
                    </li>
                  ))}
                </ol>
              </nav>
            )}
            <h1 className="truncate font-semibold">{title}</h1>
            {source === "demo" && (
              <span className="ml-1 hidden sm:block">
                <DemoTag />
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={openSearch}
            className="hidden h-8 w-56 items-center gap-2 rounded-md border border-line bg-panel px-2.5 text-sm text-fg-3 hover:border-line-strong hover:text-fg-2 md:flex"
          >
            <Search aria-hidden="true" className="size-3.5" />
            <span className="flex-1 text-left">Search</span>
            <kbd className="font-mono text-xs">Ctrl K</kbd>
          </button>
          <IconButton
            label="Search"
            icon={Search}
            side="bottom"
            className="md:hidden"
            onClick={openSearch}
          />
          <Notifications />
          <ThemeMenu />
          <UserMenu />
        </div>
        {lost && (
          <p role="alert" className="border-t border-line px-4 py-1.5 text-xs text-sev3 sm:px-5">
            The connection was lost. This is the last known state, and it may be out of date.
          </p>
        )}
        {source === "demo" && (
          <p className="border-t border-line px-4 py-1.5 text-xs text-fg-3 sm:hidden">
            Demo data. No AI model produced it.
          </p>
        )}
      </header>
      <main id="content" className={cx("min-h-0 flex-1", !full && "overflow-y-auto")}>
        {full ? (
          children
        ) : (
          <div className="mx-auto max-w-[1320px] space-y-5 px-4 py-5 sm:px-6">
            {crumbs && (
              // The bar cuts long titles on narrow screens, so the whole title is repeated here.
              <p aria-hidden="true" className="text-xl font-semibold lg:hidden">
                {title}
              </p>
            )}
            {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
            {children}
          </div>
        )}
      </main>
    </div>
  );
}
