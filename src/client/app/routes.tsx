import { lazy } from "react";
import { Navigate, type RouteObject } from "react-router";
import { AppShell } from "../components/layout/AppShell.tsx";
import { ErrorPage } from "../pages/ErrorPage.tsx";
import { NotFoundPage } from "../pages/NotFoundPage.tsx";
import { OverviewPage } from "../pages/OverviewPage.tsx";

// Every screen except the first loads on demand. AppShell has the Suspense boundary.
const ArticlePage = lazy(() => import("../pages/ArticlePage.tsx"));
const AssistantPage = lazy(() => import("../pages/AssistantPage.tsx"));
const HistoryPage = lazy(() => import("../pages/HistoryPage.tsx"));
const IncidentPage = lazy(() => import("../pages/IncidentPage.tsx"));
const IncidentsPage = lazy(() => import("../pages/IncidentsPage.tsx"));
const KnowledgePage = lazy(() => import("../pages/KnowledgePage.tsx"));
const SettingsPage = lazy(() => import("../pages/SettingsPage.tsx"));
const WorkflowPage = lazy(() => import("../pages/WorkflowPage.tsx"));
const WorkflowsPage = lazy(() => import("../pages/WorkflowsPage.tsx"));

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    errorElement: <ErrorPage />,
    children: [
      { index: true, element: <OverviewPage /> },
      { path: "incidents", element: <IncidentsPage /> },
      { path: "incidents/:id", element: <IncidentPage /> },
      { path: "assistant/:conversationId?", element: <AssistantPage /> },
      { path: "history", element: <HistoryPage /> },
      { path: "knowledge", element: <KnowledgePage /> },
      { path: "knowledge/:slug", element: <ArticlePage /> },
      { path: "workflows", element: <WorkflowsPage /> },
      { path: "workflows/:id", element: <WorkflowPage /> },
      { path: "settings", element: <Navigate to="/settings/profile" replace /> },
      { path: "settings/:section", element: <SettingsPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];
