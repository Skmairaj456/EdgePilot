import type { ErrorCode, UpdatePreferences, UpdateUser, User } from "../../shared/api.ts";
import type {
  Article,
  Conversation,
  ConversationSummary,
  Incident,
  IncidentDetail,
  IncidentPatch,
  IncidentQuery,
  InvestigationQuery,
  InvestigationWithIncident,
  Notification,
  Overview,
  Page,
  Range,
  ServiceHealth,
  Workspace,
} from "./types.ts";

// Everything the interface needs from a backend. Screens depend on this and on nothing else. There
// are two implementations: live.ts calls the Worker, and demo.ts holds sample data in memory.
export interface EdgePilotApi {
  /** Shown throughout the interface, so demo data is never mistaken for real data. */
  readonly source: "demo" | "live";
  /** Called after any change, so open screens can reload. Live events use the same hook. */
  subscribe(this: void, listener: () => void): () => void;
  version(this: void): number;
  /** Whether the last request failed to reach the server. */
  readonly connection: {
    subscribe(this: void, listener: () => void): () => void;
    isLost(this: void): boolean;
  };

  /** Null in the demo, which has no account. */
  getUser(): Promise<User | null>;
  saveUser(changes: UpdateUser): Promise<User>;
  savePreferences(changes: UpdatePreferences): Promise<User>;

  listWorkspaces(): Promise<Workspace[]>;
  getOverview(workspaceId: string, range: Range): Promise<Overview>;
  listServiceHealth(): Promise<ServiceHealth[]>;

  listIncidents(query: IncidentQuery): Promise<Page<Incident>>;
  getIncident(id: string): Promise<IncidentDetail>;
  updateIncident(id: string, patch: IncidentPatch): Promise<void>;

  listInvestigations(query: InvestigationQuery): Promise<InvestigationWithIncident[]>;
  getInvestigation(id: string): Promise<InvestigationWithIncident>;
  /** Returns the ID of the new run. */
  startInvestigation(incidentId: string): Promise<string>;
  cancelInvestigation(id: string): Promise<void>;
  answerQuestion(id: string, answer: string): Promise<void>;

  listConversations(workspaceId: string): Promise<ConversationSummary[]>;
  getConversation(id: string): Promise<Conversation>;
  createConversation(workspaceId: string, title: string): Promise<ConversationSummary>;
  deleteConversation(id: string): Promise<void>;
  sendMessage(conversationId: string, content: string): Promise<void>;

  listArticles(): Promise<Article[]>;
  getArticle(slug: string): Promise<Article>;

  listNotifications(): Promise<Notification[]>;
  markNotificationsRead(): Promise<void>;
}

export class ApiError extends Error {
  readonly code: ErrorCode | "offline";
  constructor(code: ApiError["code"], message: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
  }
}

/** The server's messages are written for users. Anything else gets the fallback. */
export const errorText = (error: unknown, fallback: string): string =>
  error instanceof ApiError ? error.message : fallback;
