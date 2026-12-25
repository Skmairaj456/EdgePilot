import type { Incident } from "../../shared/records.ts";

export type IncidentRow = {
  id: string;
  number: number;
  workspace_id: string;
  conversation_id: string | null;
  title: string;
  description: string;
  status: Incident["status"];
  severity: Incident["severity"];
  category: Incident["category"];
  affected_services: string;
  resolution_note: string | null;
  created_at: number;
  updated_at: number;
  resolved_at: number | null;
};

const LIST_DESCRIPTION = 300;
const MAX_WORDS = 20;

export const toIncident = (row: IncidentRow): Incident => ({
  id: row.id,
  number: row.number,
  workspaceId: row.workspace_id,
  conversationId: row.conversation_id,
  title: row.title,
  description: row.description,
  status: row.status,
  severity: row.severity,
  category: row.category,
  affectedServices: JSON.parse(row.affected_services) as string[],
  resolutionNote: row.resolution_note,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  resolvedAt: row.resolved_at,
});

/** For lists, which show a line or two. */
export const toListedIncident = (row: IncidentRow): Incident => ({
  ...toIncident(row),
  description: row.description.slice(0, LIST_DESCRIPTION),
});

/** Distinct words in lower case. The default splits on spaces, so "checkout-api" stays whole. */
export const searchWords = (text: string, pattern = /\S+/g): string[] =>
  [...new Set(text.toLowerCase().match(pattern))].slice(0, MAX_WORDS);
