import type { ComponentType } from "react";
import { Navigate, NavLink, useParams } from "react-router";
import { Page } from "../components/layout/Page.tsx";
import { AiSettings } from "../components/settings/AiSettings.tsx";
import { ApplicationSettings } from "../components/settings/ApplicationSettings.tsx";
import { MemorySettings } from "../components/settings/MemorySettings.tsx";
import { NotificationSettings } from "../components/settings/NotificationSettings.tsx";
import { ProfileSettings } from "../components/settings/ProfileSettings.tsx";
import { WorkspaceSettings } from "../components/settings/WorkspaceSettings.tsx";
import { cx } from "../lib/cx.ts";

const sections: { slug: string; label: string; Content: ComponentType }[] = [
  { slug: "profile", label: "Profile", Content: ProfileSettings },
  { slug: "workspace", label: "Workspace", Content: WorkspaceSettings },
  { slug: "ai", label: "AI configuration", Content: AiSettings },
  { slug: "notifications", label: "Notifications", Content: NotificationSettings },
  { slug: "memory", label: "Memory", Content: MemorySettings },
  { slug: "application", label: "Application", Content: ApplicationSettings },
];

export default function SettingsPage() {
  const { section } = useParams();
  const current = sections.find((s) => s.slug === section);
  if (!current) return <Navigate to="/settings/profile" replace />;
  return (
    <Page title="Settings">
      <div className="gap-12 lg:grid lg:grid-cols-[11rem_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="-mx-4 overflow-x-auto px-4 max-lg:mb-6">
          <ul className="flex gap-0.5 lg:flex-col">
            {sections.map(({ slug, label }) => (
              <li key={slug}>
                <NavLink
                  to={`/settings/${slug}`}
                  className={({ isActive }) =>
                    cx(
                      "block rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors pointer-coarse:py-2.5",
                      isActive
                        ? "bg-hover font-medium text-fg"
                        : "text-fg-2 hover:bg-raised hover:text-fg",
                    )
                  }
                >
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <current.Content />
      </div>
    </Page>
  );
}
