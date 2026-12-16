import { ChevronsUpDown, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Link, NavLink, useNavigate } from "react-router";
import { useResource } from "../../api/context.ts";
import { usePreferences } from "../../app/preferences.tsx";
import { cx } from "../../lib/cx.ts";
import { IconButton } from "../ui/Button.tsx";
import { Menu } from "../ui/Menu.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import { LogoMark } from "./Logo.tsx";
import { type NavItem, primaryNav, settingsNav } from "./navigation.ts";
import { UserMenu } from "./UserMenu.tsx";

function WorkspaceMenu({ collapsed }: { collapsed: boolean }) {
  const { preferences, update } = usePreferences();
  const navigate = useNavigate();
  const { data = [] } = useResource("workspaces", (api) => api.listWorkspaces());
  const current = data.find((w) => w.id === preferences.workspaceId);
  const name = current?.name ?? "Workspace";
  return (
    <Menu
      label={`Workspace: ${name}`}
      triggerClass={cx(
        "flex w-full items-center gap-2.5 rounded-md border border-line bg-panel p-1.5 text-left hover:bg-hover",
        collapsed && "justify-center",
      )}
      trigger={
        <>
          <span
            aria-hidden="true"
            className="grid size-6 shrink-0 place-items-center rounded-sm bg-hover font-mono text-xs"
          >
            {name.split(" ").at(-1)?.charAt(0)}
          </span>
          {!collapsed && (
            <>
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
              <ChevronsUpDown aria-hidden="true" className="size-3.5 text-fg-3" />
            </>
          )}
        </>
      }
      items={data.map((workspace) => ({
        label: workspace.name,
        hint: workspace.detail,
        checked: workspace.id === preferences.workspaceId,
        onSelect: () => {
          update({ workspaceId: workspace.id });
          void navigate("/");
        },
      }))}
    />
  );
}

function NavRow({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const { icon: Icon, label, to } = item;
  return (
    <li>
      <Tooltip content={label} side="right" disabled={!collapsed}>
        <NavLink
          to={to}
          end={to === "/"}
          aria-label={collapsed ? label : undefined}
          className={({ isActive }) =>
            cx(
              "relative flex h-8 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors pointer-coarse:h-11",
              collapsed && "justify-center",
              isActive
                ? "bg-hover font-medium text-fg before:absolute before:inset-y-2 before:-left-3 before:w-[3px] before:rounded-r-sm before:bg-accent"
                : "text-fg-2 hover:bg-raised hover:text-fg",
            )
          }
        >
          <Icon aria-hidden="true" className="size-4 shrink-0" />
          {!collapsed && label}
        </NavLink>
      </Tooltip>
    </li>
  );
}

/** Used both as the fixed desktop sidebar and inside the mobile drawer. */
export function SidebarContent({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <Link
        to="/"
        aria-label="EdgePilot overview"
        className={cx("flex h-8 items-center gap-2.5 rounded-md", !collapsed && "px-1.5")}
      >
        <LogoMark className={cx("size-5", collapsed && "mx-auto")} />
        {!collapsed && <span className="text-lg font-semibold tracking-tight">EdgePilot</span>}
      </Link>
      <WorkspaceMenu collapsed={collapsed} />
      <nav aria-label="Main" className="flex-1">
        <ul className="space-y-0.5">
          {primaryNav.map((item) => (
            <NavRow key={item.to} item={item} collapsed={collapsed} />
          ))}
        </ul>
      </nav>
      <ul>
        <NavRow item={settingsNav} collapsed={collapsed} />
      </ul>
      <div className="border-t border-line pt-3">
        <UserMenu full={!collapsed} up />
      </div>
    </div>
  );
}

export function Sidebar() {
  const { preferences, update } = usePreferences();
  const collapsed = preferences.sidebarCollapsed;
  return (
    <aside
      aria-label="Sidebar"
      className={cx(
        "relative hidden h-dvh shrink-0 border-r border-line bg-sidebar transition-[width] duration-200 lg:block",
        collapsed ? "w-[61px]" : "w-60",
      )}
    >
      <SidebarContent collapsed={collapsed} />
      <div className={cx("absolute", collapsed ? "bottom-28 left-3.5" : "top-3 right-2")}>
        <IconButton
          label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          icon={collapsed ? PanelLeftOpen : PanelLeftClose}
          side={collapsed ? "right" : "bottom"}
          aria-expanded={!collapsed}
          onClick={() => update({ sidebarCollapsed: !collapsed })}
        />
      </div>
    </aside>
  );
}
