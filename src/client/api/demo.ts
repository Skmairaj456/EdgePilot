/* eslint-disable @typescript-eslint/require-await -- async keeps the same failure behaviour as the real client */
import { articles } from "../demo/articles.ts";
import { buildRecords, type DemoRecord } from "../demo/build.ts";
import {
  buildConversations,
  buildNotifications,
  serviceHealth,
  workspaces,
} from "../demo/conversations.ts";
import { samplePrompts } from "../lib/sample-prompts.ts";
import { buildTimeline } from "../lib/timeline.ts";
import { buildOverview, matches, queryIncidents } from "../lib/analytics.ts";
import { ApiError, type EdgePilotApi } from "./client.ts";
import type { Message } from "./types.ts";

// Sample data in memory, for `npm run dev:demo`. It never contacts a server, and changes last until
// the page is reloaded.

const notConnected =
  "**This is demo mode, so this message was not sent to an AI model.** It stays in this browser tab until you reload.\n\nTo see what an investigation looks like, choose a sample prompt in a new conversation, or open one of the sample conversations.";
const sampleReply =
  "**Sample result.** This is a prepared example for a similar incident. No AI model was called, and nothing was investigated.";

const unavailable = () =>
  Promise.reject(new ApiError("not_found", "That is not available in the demo."));

export function createDemoApi(now = Date.now(), replyDelay = 500): EdgePilotApi {
  const records = new Map(buildRecords(now).map((r) => [r.incident.id, r]));
  const incidents = () => [...records.values()].map((r) => r.incident);
  let conversations = buildConversations(now);
  let notifications = buildNotifications(now);
  let version = 0;
  let nextId = 1;
  const listeners = new Set<() => void>();
  const changed = () => {
    version++;
    for (const listener of listeners) listener();
  };

  const found = <T>(value: T | undefined, what: string): T => {
    if (value === undefined) throw new ApiError("not_found", `That ${what} does not exist.`);
    return value;
  };
  const record = (id: string): DemoRecord => found(records.get(id), "incident");
  const runs = (workspaceId?: string) =>
    [...records.values()]
      .filter((r) => !workspaceId || r.incident.workspaceId === workspaceId)
      .flatMap((r) => r.investigations.map((run) => ({ ...run, incident: r.incident })))
      .sort((a, b) => b.createdAt - a.createdAt);
  const conversation = (id: string) =>
    found(
      conversations.find((c) => c.id === id),
      "conversation",
    );

  const append = (
    id: string,
    message: Pick<Message, "role" | "kind" | "content" | "incidentId">,
  ) => {
    const createdAt = Date.now();
    conversations = conversations.map((c) =>
      c.id === id
        ? {
            ...c,
            updatedAt: createdAt,
            messages: [...c.messages, { ...message, id: `local-${nextId++}`, createdAt }],
          }
        : c,
    );
    changed();
  };

  const api: EdgePilotApi = {
    source: "demo",
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    version: () => version,
    connection: { subscribe: () => () => undefined, isLost: () => false },

    getUser: async () => null,
    saveUser: unavailable,
    savePreferences: unavailable,
    startInvestigation: unavailable,
    cancelInvestigation: unavailable,
    answerQuestion: unavailable,

    listWorkspaces: async () => workspaces,
    getOverview: async (workspaceId, range) =>
      buildOverview(
        incidents().filter((i) => i.workspaceId === workspaceId),
        runs(workspaceId),
        range,
        now,
      ),
    listServiceHealth: async () => serviceHealth,

    listIncidents: async (query) => queryIncidents(incidents(), query),
    getIncident: async (id) => {
      const entry = record(id);
      const { incident } = entry;
      const related = incidents()
        .filter((i) => i.id !== id && i.workspaceId === incident.workspaceId)
        .map((i) => ({
          i,
          score:
            2 * i.affectedServices.filter((s) => incident.affectedServices.includes(s)).length +
            Number(i.category === incident.category),
        }))
        .filter(({ score }) => score > 0)
        .sort((a, b) => b.score - a.score || b.i.createdAt - a.i.createdAt)
        .slice(0, 4)
        .map(({ i }) => i);
      return {
        ...incident,
        evidence: entry.evidence,
        investigations: entry.investigations,
        timeline: buildTimeline(entry),
        related,
      };
    },
    updateIncident: async (id, patch) => {
      const entry = record(id);
      const updatedAt = Date.now();
      const status = patch.status ?? entry.incident.status;
      const incident = {
        ...entry.incident,
        ...patch,
        updatedAt,
        resolvedAt: status === "resolved" ? (entry.incident.resolvedAt ?? updatedAt) : null,
      };
      if (status !== "resolved") incident.resolutionNote = null;
      records.set(id, { ...entry, incident });
      changed();
    },

    listInvestigations: async ({
      workspaceId,
      q,
      status = [],
      severity = [],
      since = 0,
      pageSize,
    }) =>
      runs(workspaceId)
        .filter((r) => !status.length || status.includes(r.status))
        .filter(
          (r) =>
            !severity.length ||
            (r.incident.severity !== null && severity.includes(r.incident.severity)),
        )
        .filter((r) => r.createdAt >= since)
        .filter((r) =>
          matches(
            q,
            r.id,
            r.incident.id,
            r.incident.title,
            ...r.incident.affectedServices,
            ...r.steps.map((step) => step.summary ?? ""),
          ),
        )
        .slice(0, pageSize),
    getInvestigation: async (id) =>
      found(
        runs().find((r) => r.id === id),
        "workflow run",
      ),

    listConversations: async () =>
      conversations
        .map(({ id, title, updatedAt, sample }) => ({ id, title, updatedAt, sample }))
        .sort((a, b) => b.updatedAt - a.updatedAt),
    getConversation: async (id) => conversation(id),
    createConversation: async (_workspaceId, title) => {
      const created = { id: `local-${nextId++}`, title, updatedAt: Date.now(), messages: [] };
      conversations = [created, ...conversations];
      changed();
      return created;
    },
    deleteConversation: async (id) => {
      conversation(id);
      conversations = conversations.filter((c) => c.id !== id);
      changed();
    },
    sendMessage: async (id, content) => {
      conversation(id);
      append(id, { role: "user", kind: "text", content, incidentId: null });
      await new Promise((resolve) => setTimeout(resolve, replyDelay));
      const sample = samplePrompts.find((s) => s.prompt === content.trim());
      append(id, {
        role: "assistant",
        kind: sample ? "investigation" : "text",
        content: sample ? sampleReply : notConnected,
        incidentId: sample?.incidentId ?? null,
      });
    },

    listArticles: async () =>
      articles.map(({ daysAgo, ...a }) => ({ ...a, updatedAt: now - daysAgo * 86_400_000 })),
    getArticle: async (slug) =>
      found(
        (await api.listArticles()).find((a) => a.slug === slug),
        "article",
      ),

    listNotifications: async () => notifications,
    markNotificationsRead: async () => {
      notifications = notifications.map((n) => ({ ...n, read: true }));
      changed();
    },
  };
  return api;
}
