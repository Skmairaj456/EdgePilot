import { BrainCircuit, Settings, UserRound } from "lucide-react";
import { useNavigate } from "react-router";
import { usePreferences } from "../../app/preferences.tsx";
import { Menu } from "../ui/Menu.tsx";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((word) => word.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase() || "?";

export function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-7 shrink-0 place-items-center rounded-full bg-accent/10 text-xs font-semibold text-accent"
    >
      {initials(name)}
    </span>
  );
}

/** `full` shows the name beside the avatar, as in the open sidebar. */
export function UserMenu({ full, up }: { full?: boolean; up?: boolean }) {
  const { preferences } = usePreferences();
  const navigate = useNavigate();
  const { displayName, role } = preferences;
  return (
    <Menu
      label="Your account"
      align={up ? "start" : "end"}
      up={up}
      triggerClass={
        full
          ? "flex w-full items-center gap-2.5 rounded-md p-1.5 text-left hover:bg-hover"
          : "grid size-8 place-items-center rounded-full hover:opacity-80 pointer-coarse:size-10"
      }
      trigger={
        <>
          <Avatar name={displayName} />
          {full && (
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{displayName}</span>
              <span className="block truncate text-xs text-fg-3">{role}</span>
            </span>
          )}
        </>
      }
      header={
        <>
          <p className="text-sm font-medium">{displayName}</p>
          <p className="text-xs text-fg-3">Demo profile. Sign-in is not connected yet.</p>
        </>
      }
      items={[
        { label: "Profile", icon: UserRound, onSelect: () => void navigate("/settings/profile") },
        {
          label: "Memory",
          icon: BrainCircuit,
          onSelect: () => void navigate("/settings/memory"),
        },
        {
          label: "Preferences",
          icon: Settings,
          onSelect: () => void navigate("/settings/application"),
        },
      ]}
    />
  );
}
