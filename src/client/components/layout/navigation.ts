import {
  BookOpen,
  History,
  LayoutDashboard,
  type LucideIcon,
  MessageSquareText,
  Settings,
  Siren,
  Workflow,
} from "lucide-react";

export type NavItem = { to: string; label: string; icon: LucideIcon };
export const primaryNav: NavItem[] = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/incidents", label: "Incidents", icon: Siren },
  { to: "/assistant", label: "AI Assistant", icon: MessageSquareText },
  { to: "/history", label: "Investigation History", icon: History },
  { to: "/knowledge", label: "Knowledge Base", icon: BookOpen },
  { to: "/workflows", label: "Workflow Monitor", icon: Workflow },
];
export const settingsNav: NavItem = { to: "/settings", label: "Settings", icon: Settings };
