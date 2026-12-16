import { Suspense, useEffect, useMemo, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { Dialog } from "../ui/Dialog.tsx";
import { CommandSearch } from "./CommandSearch.tsx";
import { ShellContext } from "./shell.ts";
import { Sidebar, SidebarContent } from "./Sidebar.tsx";

export function AppShell() {
  const { pathname } = useLocation();
  const [searching, setSearching] = useState(false);
  // Remembers the page where the drawer was opened, so that navigating closes it.
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  const shell = useMemo(
    () => ({
      openSearch: () => setSearching(true),
      openNavigation: () => setDrawerPath(pathname),
    }),
    [pathname],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearching(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <ShellContext value={shell}>
      <a
        href="#content"
        className="sr-only z-50 rounded-md bg-fg px-3 py-2 text-canvas focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <div className="flex h-dvh overflow-hidden">
        <Sidebar />
        <Suspense fallback={<div className="flex-1" />}>
          <Outlet />
        </Suspense>
      </div>
      {drawerPath === pathname && (
        <Dialog title="Navigation" hideTitle onClose={() => setDrawerPath(null)} layout="drawer">
          <SidebarContent />
        </Dialog>
      )}
      {searching && <CommandSearch onClose={() => setSearching(false)} />}
    </ShellContext>
  );
}
