import type {
  Conversation,
  Message,
  Notification,
  ServiceHealth,
  Workspace,
} from "../api/types.ts";

// Hand-written sample conversations. No model produced these replies.

const MINUTE = 60_000;
type Line = [Message["role"], Message["kind"], string, incidentId?: string];

const build = (
  id: string,
  title: string,
  minutesAgo: number,
  now: number,
  lines: Line[],
): Conversation => {
  const start = now - minutesAgo * MINUTE;
  return {
    id,
    title,
    sample: true,
    updatedAt: start + (lines.length - 1) * MINUTE,
    messages: lines.map(([role, kind, content, incidentId], i) => ({
      id: `${id}-${i + 1}`,
      role,
      kind,
      content,
      incidentId: incidentId ?? null,
      createdAt: start + i * MINUTE,
    })),
  };
};

export const buildConversations = (now: number): Conversation[] => [
  build("sample-checkout", "Checkout timeouts after 4.18", 9, now, [
    [
      "user",
      "text",
      "Checkout started timing out a few minutes after we released 4.18. Around a third of payment attempts fail.\n\n```\nERROR checkout-api TimeoutError acquiring connection pool=orders size=10 waiting=214\n```",
    ],
    [
      "assistant",
      "investigation",
      "This looks like a critical incident, so it was opened as **INC-1048**. Two of the five stages are complete in this sample.",
      "INC-1048",
    ],
  ]),
  build("sample-webhooks", "Partner not receiving webhooks", 84, now, [
    ["user", "text", "One partner has had no webhooks since this morning. Others look fine."],
    [
      "assistant",
      "clarification",
      "When can the partner renew the certificate? The answer decides how long to keep retrying.",
      "INC-1047",
    ],
  ]),
  build("sample-export", "Revenue export stuck", 310, now, [
    ["user", "text", "The finance export did not finish. Rows have not moved for hours."],
    [
      "assistant",
      "error",
      "The investigation stopped because the model did not respond after three attempts. The first two stages were kept.",
      "INC-1046",
    ],
  ]),
  build("sample-search", "Search latency doubled", 655, now, [
    ["user", "text", "Search feels slow since last night. p95 went from 180 ms to over 400 ms."],
    [
      "assistant",
      "investigation",
      "The most likely cause is the index rebuild: the new index has 418 segments, and the old one had 24. Sending traffic back to the old index is the safest first step.",
      "INC-1045",
    ],
    ["user", "text", "What should we check before switching back?"],
    [
      "assistant",
      "text",
      "Check three things first:\n\n1. **The old index still exists** and has not been cleaned up.\n2. **How far behind it is.** Products added since the rebuild will be missing until it catches up.\n3. **Room for the load.** The replicas holding v11 need to serve all traffic.\n\nAfter switching, p95 should return below 200 ms within a few minutes. The playbook *Slow search after an index rebuild* has the commands.",
    ],
  ]),
];

export const samplePrompts = [
  {
    incidentId: "INC-1044",
    label: "Suspicious admin activity",
    prompt: "Three admin accounts were created overnight by an engineer who was asleep. What now?",
  },
  {
    incidentId: "INC-1039",
    label: "Growing pipeline lag",
    prompt: "Our event pipeline is 40 minutes behind and the gap is growing. Only partition 7.",
  },
  {
    incidentId: "INC-1032",
    label: "Payments failing",
    prompt: "All card payments fail and we did not change anything today.",
  },
  {
    incidentId: "INC-1037",
    label: "Intermittent 502s",
    prompt: "The customer portal returns a 502 for a few seconds, several times an hour.",
  },
];

export const buildNotifications = (now: number): Notification[] => [
  {
    id: "n1",
    kind: "severe",
    title: "Sev 1 incident opened",
    detail: "INC-1048: Checkout requests time out after the 4.18 release",
    href: "/incidents/INC-1048",
    at: now - 9 * MINUTE,
    read: false,
  },
  {
    id: "n2",
    kind: "needsInput",
    title: "An investigation needs your answer",
    detail: "INC-1047: When can the partner renew the certificate?",
    href: "/workflows/run-1047-1",
    at: now - 83 * MINUTE,
    read: false,
  },
  {
    id: "n3",
    kind: "failed",
    title: "Investigation failed",
    detail: "INC-1046: The model did not respond after three attempts",
    href: "/workflows/run-1046-1",
    at: now - 309 * MINUTE,
    read: false,
  },
  {
    id: "n4",
    kind: "reportReady",
    title: "Report ready",
    detail: "INC-1045: Search latency doubled after the index rebuild",
    href: "/incidents/INC-1045?tab=investigation",
    at: now - 655 * MINUTE,
    read: true,
  },
];

export const serviceHealth: ServiceHealth[] = [
  { id: "ai", name: "AI service", detail: "Simulated. No model is connected.", status: "degraded" },
  {
    id: "database",
    name: "Database",
    detail: "Simulated. No database is connected.",
    status: "operational",
  },
  {
    id: "workflow",
    name: "Workflows",
    detail: "Simulated. No workflow is running.",
    status: "operational",
  },
];

export const workspaces: Workspace[] = [
  { id: "platform", name: "Northwind Platform", detail: "Demo workspace" },
  { id: "data", name: "Northwind Data", detail: "Demo workspace" },
];
