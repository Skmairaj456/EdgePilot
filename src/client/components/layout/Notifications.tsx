import { Bell } from "lucide-react";
import { useNavigate } from "react-router";
import { useApi, useResource } from "../../api/context.ts";
import { usePreferences } from "../../app/preferences.tsx";
import { ago } from "../../lib/format.ts";
import { Menu } from "../ui/Menu.tsx";

export function Notifications() {
  const api = useApi();
  const navigate = useNavigate();
  const { notify } = usePreferences().preferences;
  const { data: all = [] } = useResource("notifications", (a) => a.listNotifications());
  const data = all.filter((n) => notify[n.kind]);
  const unread = data.filter((n) => !n.read).length;
  return (
    <Menu
      label={unread ? `Notifications, ${unread} unread` : "Notifications"}
      align="end"
      triggerClass="relative grid size-8 place-items-center rounded-md text-fg-3 hover:bg-hover hover:text-fg pointer-coarse:size-10"
      trigger={
        <>
          <Bell aria-hidden="true" className="size-4" />
          {unread > 0 && (
            <span className="absolute top-[calc(50%-11px)] left-1/2 size-2 rounded-full border-2 border-canvas bg-accent box-content" />
          )}
        </>
      }
      header={
        <>
          <p className="text-sm font-medium">Notifications</p>
          {!data.length && <p className="mt-1 text-sm text-fg-3">Nothing new.</p>}
        </>
      }
      items={[
        ...data.map((n) => ({
          label: n.read ? n.title : `${n.title} (new)`,
          hint: `${n.detail} · ${ago(n.at)}`,
          onSelect: () => void navigate(n.href),
        })),
        ...(unread
          ? [{ label: "Mark all as read", onSelect: () => void api.markNotificationsRead() }]
          : []),
        {
          label: "Notification settings",
          onSelect: () => void navigate("/settings/notifications"),
        },
      ]}
    />
  );
}
