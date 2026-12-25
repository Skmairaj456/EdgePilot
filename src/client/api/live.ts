import type { z } from "zod";
import {
  errorResponseSchema,
  type UpdatePreferences,
  type UpdateUser,
  userSchema,
  workspaceListSchema,
} from "../../shared/api.ts";
import * as contract from "../../shared/records.ts";
import { articles } from "../demo/articles.ts";
import { buildTimeline } from "../lib/timeline.ts";
import { ApiError, type EdgePilotApi } from "./client.ts";
import type { Incident, Investigation, InvestigationWithIncident, Message } from "./types.ts";

// The real API. Every reply is checked against the schema that the Worker's tests use.

const TICK = 3_000;
const SLOW = 5; // With a live connection, polling is only a safety net, every fifth tick.
const MAX_RUNS = 10;
const isActive = (status: Investigation["status"]) =>
  status === "queued" || status === "running" || status === "waiting_for_input";

const toIncident = (incident: contract.Incident): Incident => ({
  ...incident,
  ref: `INC-${incident.number}`,
});
const withoutOutputs = (run: contract.RunSummary): Investigation => ({
  ...run,
  steps: run.steps.map((step) => ({ ...step, output: null })),
});
const toRun = ({ incident, ...run }: contract.Run): InvestigationWithIncident => ({
  ...run,
  incident: toIncident(incident),
});
const toMessage = (message: contract.Message): Message => ({
  ...message,
  // Only this kind shows the incident card. Other messages merely belong to the incident.
  incidentId: message.kind === "investigation" ? message.incidentId : null,
});

const serviceNames = { ai: "AI service", database: "Database", workflow: "Workflows" };

export function createLiveApi(): EdgePilotApi {
  let version = 0;
  let lost = false;
  const listeners = new Set<() => void>();
  const connectionListeners = new Set<() => void>();
  const changed = () => {
    version++;
    for (const listener of listeners) listener();
  };
  const setLost = (value: boolean) => {
    if (lost === value) return;
    lost = value;
    for (const listener of connectionListeners) listener();
  };

  // Unfinished runs on the current screen. While there are any, the screen is kept up to date.
  let active = new Set<string>();
  let beforeTick = active;
  const track = <T extends { id: string; status: Investigation["status"] }>(run: T): T => {
    if (isActive(run.status)) active.add(run.id);
    else active.delete(run.id);
    return run;
  };

  async function request<T extends z.ZodType>(
    schema: T | null,
    path: string,
    method = "GET",
    body?: unknown,
  ): Promise<z.output<T>> {
    let response: Response;
    try {
      response = await fetch(`/api/v1${path}`, {
        method,
        // An expired Cloudflare Access session answers with a redirect to its sign-in page.
        redirect: "manual",
        ...(body !== undefined && {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      });
    } catch {
      setLost(true);
      // Keep trying to refresh, or an interruption would end the updates.
      for (const id of beforeTick) active.add(id);
      throw new ApiError("offline", "EdgePilot could not be reached.");
    }
    setLost(false);
    if (response.type === "opaqueredirect") {
      throw new ApiError("unauthenticated", "Your session has ended.");
    }
    if (!response.ok) {
      const parsed = errorResponseSchema.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw new ApiError("internal_error", "Something went wrong.");
      throw new ApiError(parsed.data.error.code, parsed.data.error.message);
    }
    return (schema ? schema.parse(await response.json()) : undefined) as z.output<T>;
  }
  const change = async <T extends z.ZodType>(
    schema: T | null,
    path: string,
    method: string,
    body?: unknown,
  ) => {
    const result = await request(schema, path, method, body);
    changed();
    return result;
  };
  const query = (values: Record<string, string | number | string[] | undefined>) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(values)) {
      for (const item of Array.isArray(value) ? value : [value]) {
        if (item !== undefined && item !== "") params.append(key, String(item));
      }
    }
    return params.toString();
  };

  let socket: WebSocket | null = null;
  let failures = 0;
  function connect() {
    socket = new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/v1/live`);
    socket.addEventListener("open", () => {
      // Something may have changed while there was no connection.
      if (failures) changed();
      failures = 0;
    });
    // The event only says that something changed. The data always comes from the API.
    socket.addEventListener("message", ({ data }) => {
      if (contract.liveEventSchema.safeParse(JSON.parse(String(data))).success) changed();
    });
    socket.addEventListener("close", ({ code }) => {
      socket = null;
      // Signing in again reloads the page.
      if (code === contract.SESSION_EXPIRED) return;
      setTimeout(connect, Math.min(60_000, 1_000 * 2 ** failures++));
    });
  }
  let ticks = 0;
  function tick() {
    ticks++;
    if (document.hidden || !active.size) return;
    if (socket?.readyState === WebSocket.OPEN && ticks % SLOW) return;
    // Runs that are still on screen and unfinished are added again by the reload.
    beforeTick = active;
    active = new Set();
    changed();
  }

  // The ID of a message that failed, so that sending it again cannot store it twice.
  const unsent = new Map<string, string>();
  let newest = 0;

  const getRun = async (id: string) =>
    track(toRun(await request(contract.runSchema, `/investigations/${id}`)));

  return {
    source: "live",
    subscribe(listener) {
      if (!ticks && !socket) {
        ticks = 1;
        connect();
        setInterval(tick, TICK);
      }
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    version: () => version,
    connection: {
      subscribe(listener) {
        connectionListeners.add(listener);
        return () => connectionListeners.delete(listener);
      },
      isLost: () => lost,
    },

    getUser: () => request(userSchema, "/me"),
    saveUser: (changes: UpdateUser) => request(userSchema, "/me", "PATCH", changes),
    savePreferences: (changes: UpdatePreferences) =>
      request(userSchema, "/me/preferences", "PATCH", changes),
    listWorkspaces: async () => {
      const { items } = await request(workspaceListSchema, "/workspaces");
      return items.map(({ id, name, active: open }) => ({
        id,
        name,
        detail: `${open} active`,
      }));
    },
    getOverview: (workspaceId, range) =>
      request(contract.overviewSchema, `/overview?${query({ workspaceId, range })}`),
    listServiceHealth: async () => {
      const { items } = await request(contract.statusSchema, "/status");
      return items.map((item) => ({ ...item, name: serviceNames[item.id] }));
    },

    listIncidents: async (filter) => {
      const page = await request(contract.incidentPageSchema, `/incidents?${query(filter)}`);
      return { items: page.items.map(toIncident), total: page.total };
    },
    getIncident: async (id) => {
      const detail = await request(contract.incidentDetailSchema, `/incidents/${id}`);
      const incident = toIncident(detail);
      const investigations = await Promise.all(
        detail.investigations.map(async (run, i) => {
          track(run);
          // Older runs than these keep their status, but not their results.
          return i < MAX_RUNS ? getRun(run.id) : withoutOutputs(run);
        }),
      );
      return {
        ...incident,
        evidence: detail.evidence,
        related: detail.related.map(toIncident),
        investigations,
        timeline: buildTimeline({ incident, investigations }),
      };
    },
    updateIncident: async (id, patch) => {
      await change(contract.incidentSchema, `/incidents/${id}`, "PATCH", patch);
    },

    listInvestigations: async (filter) => {
      const path = `/investigations?${query({ pageSize: 100, ...filter })}`;
      const { items } = await request(contract.runPageSchema, path);
      return items.map(({ incident, ...run }) => ({
        ...track(withoutOutputs(run)),
        incident: toIncident(incident),
      }));
    },
    getInvestigation: getRun,
    startInvestigation: async (incidentId) => {
      const path = `/incidents/${incidentId}/investigations`;
      return (await change(contract.runSchema, path, "POST", {})).id;
    },
    cancelInvestigation: async (id) => {
      await change(contract.runSchema, `/investigations/${id}/cancel`, "POST", {});
    },
    answerQuestion: async (id, answer) => {
      const path = `/investigations/${id}/clarification`;
      await change(contract.runSchema, path, "POST", { answer });
    },

    listConversations: async (workspaceId) => {
      const path = `/conversations?${query({ workspaceId, pageSize: 100 })}`;
      return (await request(contract.conversationPageSchema, path)).items;
    },
    getConversation: async (id) => {
      const conversation = await request(contract.conversationSchema, `/conversations/${id}`);
      let { messages, hasMore } = conversation;
      while (hasMore) {
        const path = `/conversations/${id}/messages?${query({ before: messages[0]!.seq, limit: 100 })}`;
        const earlier = await request(contract.messagePageSchema, path);
        messages = [...earlier.items, ...messages];
        hasMore = earlier.hasMore;
      }
      return { ...conversation, messages: messages.map(toMessage) };
    },
    createConversation: (workspaceId, title) =>
      change(contract.conversationSummarySchema, "/conversations", "POST", { workspaceId, title }),
    deleteConversation: async (id) => {
      await change(null, `/conversations/${id}`, "DELETE");
    },
    sendMessage: async (id, content) => {
      const key = `${id} ${content}`;
      const clientMessageId = unsent.get(key) ?? crypto.randomUUID();
      unsent.set(key, clientMessageId);
      const path = `/conversations/${id}/messages`;
      await change(contract.sentMessageSchema, path, "POST", { clientMessageId, content });
      unsent.delete(key);
    },

    // Sample content that ships with the application. The screens say so.
    listArticles: () =>
      Promise.resolve(
        articles.map(({ daysAgo, ...a }) => ({
          ...a,
          updatedAt: Date.now() - daysAgo * 86_400_000,
        })),
      ),
    getArticle: (slug) => {
      const article = articles.find((a) => a.slug === slug);
      if (!article)
        return Promise.reject(new ApiError("not_found", "That article does not exist."));
      const { daysAgo, ...rest } = article;
      return Promise.resolve({ ...rest, updatedAt: Date.now() - daysAgo * 86_400_000 });
    },

    listNotifications: async () => {
      const { items } = await request(contract.notificationListSchema, "/notifications");
      newest = Math.max(0, ...items.map((item) => item.at));
      return items;
    },
    markNotificationsRead: async () => {
      await change(null, "/notifications/read", "POST", { before: newest });
    },
  };
}
