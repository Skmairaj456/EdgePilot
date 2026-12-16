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

// Everything the interface needs from a backend. Screens depend on this and on nothing else, so the
// demo implementation can be replaced one method at a time as real routes are built.
export interface EdgePilotApi {
  /** Shown throughout the interface, so demo data is never mistaken for real data. */
  readonly source: "demo" | "live";
  /** Called after any change, so open screens can reload. Live events will use the same hook. */
  subscribe(this: void, listener: () => void): () => void;
  version(this: void): number;

  listWorkspaces(): Promise<Workspace[]>;
  getOverview(workspaceId: string, range: Range): Promise<Overview>;
  listServiceHealth(): Promise<ServiceHealth[]>;

  listIncidents(query: IncidentQuery): Promise<Page<Incident>>;
  getIncident(id: string): Promise<IncidentDetail>;
  updateIncident(id: string, patch: IncidentPatch): Promise<void>;

  listInvestigations(query: InvestigationQuery): Promise<InvestigationWithIncident[]>;
  getInvestigation(id: string): Promise<InvestigationWithIncident>;

  listConversations(): Promise<ConversationSummary[]>;
  getConversation(id: string): Promise<Conversation>;
  createConversation(title: string): Promise<ConversationSummary>;
  deleteConversation(id: string): Promise<void>;
  sendMessage(conversationId: string, content: string): Promise<void>;

  listArticles(): Promise<Article[]>;
  getArticle(slug: string): Promise<Article>;

  listNotifications(): Promise<Notification[]>;
  markNotificationsRead(): Promise<void>;
}

export class ApiError extends Error {
  readonly code: "not_found" | "internal_error";
  constructor(code: ApiError["code"], message: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
  }
}
