import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLiveApi } from "../../src/client/api/live.ts";
import { App } from "../../src/client/app/App.tsx";
import { errorResponseSchema, type User } from "../../src/shared/api.ts";
import type * as contract from "../../src/shared/records.ts";
import { sendMessageSchema } from "../../src/shared/records.ts";
import { stepKeys } from "../../src/shared/stages.ts";

// The live client against a small fake server. Its replies have the types of the real contracts,
// and the Worker's own tests check the same contracts from the other side.

const NOW = Date.now();
const user: User = {
  email: "asha@example.com",
  displayName: "Asha Rao",
  jobTitle: "On-call engineer",
  preferences: {
    responseDetail: "standard",
    timezone: "UTC",
    techStack: ["PostgreSQL"],
    customContext: "We run in two regions.",
    askClarifications: true,
    usePastIncidents: true,
  },
};
const incident: contract.Incident = {
  id: "inc-a",
  number: 7,
  workspaceId: "w1",
  conversationId: "c1",
  title: "Checkout requests time out",
  description: "Checkout requests time out since noon.",
  status: "investigating",
  severity: null,
  category: null,
  affectedServices: [],
  resolutionNote: null,
  createdAt: NOW - 60_000,
  updatedAt: NOW,
  resolvedAt: null,
};
const run = (change: Partial<contract.Run> = {}): contract.Run => ({
  id: "run-a",
  incidentId: incident.id,
  runNumber: 1,
  status: "running",
  currentStep: "classification",
  steps: stepKeys.map((key) => ({
    key,
    status: "pending",
    attempt: 0,
    summary: null,
    startedAt: null,
    finishedAt: null,
    output: null,
  })),
  pendingQuestion: null,
  error: null,
  summary: null,
  createdAt: NOW - 50_000,
  finishedAt: null,
  incident,
  execution: null,
  ...change,
});
const cancelled = () => run({ status: "cancelled", currentStep: null, finishedAt: NOW });

type Reply = { status: number; body?: unknown };
const error = (status: number, code: string, message: string): Reply => ({
  status,
  body: errorResponseSchema.parse({ error: { code, message, requestId: "r1" } }),
});

let state: {
  user: User;
  run: contract.Run;
  evidence: contract.EvidenceItem[];
  messages: contract.Message[];
  override: ((method: string, path: string) => Reply | "offline" | undefined) | undefined;
};
let requests: { method: string; path: string; body: unknown }[];

function answer(method: string, path: string, body: unknown): Reply {
  const ok = (value: unknown): Reply => ({ status: 200, body: value });
  const route = `${method} ${path.split("?")[0]}`;
  switch (route) {
    case "GET /me":
      return ok(state.user);
    case "PATCH /me":
      return ok({ ...state.user, ...(body as object) });
    case "PATCH /me/preferences":
      return ok({ ...state.user, preferences: { ...state.user.preferences, ...(body as object) } });
    case "GET /workspaces":
      return ok({ items: [{ id: "w1", name: "My workspace", incidents: 1, active: 1 }] });
    case "GET /notifications":
      return ok({ items: [] } satisfies { items: contract.Notification[] });
    case "GET /incidents":
      return ok({ items: [incident], total: 1 } satisfies contract.Page<contract.Incident>);
    case "GET /incidents/inc-a":
      return ok({
        ...incident,
        evidence: state.evidence,
        investigations: [state.run],
        related: [],
      } satisfies contract.IncidentDetail);
    case "POST /incidents/inc-a/investigations":
      state.run = run({ id: "run-b", runNumber: 2, status: "queued", currentStep: null });
      return ok(state.run);
    case "GET /investigations/run-a":
    case "GET /investigations/run-b":
      return ok(state.run);
    case "POST /investigations/run-a/clarification":
      state.run = run();
      return ok(state.run);
    case "POST /investigations/run-a/cancel":
      state.run = cancelled();
      return ok(state.run);
    case "GET /conversations":
      return ok({ items: [], total: 0 });
    case "POST /conversations":
      return ok({ id: "c1", workspaceId: "w1", title: "Checkout", updatedAt: NOW });
    case "GET /conversations/c1":
      return ok({
        id: "c1",
        workspaceId: "w1",
        title: "Checkout",
        updatedAt: NOW,
        messages: state.messages,
        hasMore: false,
      } satisfies contract.Conversation);
    case "POST /conversations/c1/messages": {
      const { content } = sendMessageSchema.parse(body);
      const base = { incidentId: incident.id, investigationId: "run-a", createdAt: NOW };
      const message: contract.Message = {
        ...base,
        id: "m1",
        seq: 1,
        role: "user",
        kind: "text",
        content,
      };
      state.messages = [
        message,
        { ...base, id: "m2", seq: 2, role: "assistant", kind: "investigation", content: "Opened." },
      ];
      return ok({
        message,
        result: "investigation_started",
        investigationId: "run-a",
      } satisfies contract.SentMessage);
    }
  }
  return error(404, "not_found", "That does not exist.");
}

class FakeSocket extends EventTarget {
  static OPEN = 1;
  static latest: FakeSocket;
  readyState = 1;
  constructor(readonly url: string) {
    super();
    FakeSocket.latest = this;
  }
}

beforeEach(() => {
  requests = [];
  state = { user, run: run(), evidence: [], messages: [], override: undefined };
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    const path = url.replace("/api/v1", "");
    const body: unknown = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    requests.push({ method, path, body });
    const reply = state.override?.(method, path) ?? answer(method, path, body);
    if (reply === "offline") return Promise.reject(new TypeError("Failed to fetch"));
    return Promise.resolve(Response.json(reply.body, { status: reply.status }));
  });
});
afterEach(() => vi.unstubAllGlobals());

function openLive(path: string) {
  render(
    <App
      api={createLiveApi()}
      createRouter={(routes) => createMemoryRouter(routes, { initialEntries: [path] })}
    />,
  );
  return userEvent.setup();
}
const sent = (method: string, path: string) =>
  requests.filter((r) => r.method === method && r.path === path);

describe("live screens", () => {
  it("show the account and never claim to be a demo", async () => {
    openLive("/incidents");
    expect(await screen.findByRole("link", { name: /^INC-7: Checkout/ })).toBeTruthy();
    expect(screen.getByText("Not classified")).toBeTruthy();
    expect(screen.getByText("Asha Rao")).toBeTruthy();
    expect(screen.queryByText(/demo/i)).toBeNull();
    expect(requests.find((r) => r.path.startsWith("/incidents?"))?.path).toContain(
      "workspaceId=w1",
    );
  });

  it("ask people to sign in again when the session has ended", async () => {
    state.override = (_, path) =>
      path.startsWith("/incidents?") ? error(401, "unauthenticated", "Sign in.") : undefined;
    openLive("/incidents");
    expect(await screen.findByRole("button", { name: "Sign in again" })).toBeTruthy();
  });

  it("keep the last data and say so when the connection is lost", async () => {
    openLive("/incidents/inc-a");
    await screen.findByRole("tab", { name: "Overview" });
    state.override = () => "offline";
    act(() => {
      FakeSocket.latest.dispatchEvent(
        new MessageEvent("message", {
          data: JSON.stringify({ type: "changed", runId: "run-a", incidentId: "inc-a" }),
        }),
      );
    });
    expect(await screen.findByText(/^The connection was lost/)).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Overview" })).toBeTruthy();
  });

  it("reload when the server says that something changed", async () => {
    openLive("/workflows/run-a");
    await screen.findByRole("button", { name: "Cancel run" });
    state.run = cancelled();
    act(() => {
      FakeSocket.latest.dispatchEvent(
        new MessageEvent("message", {
          data: JSON.stringify({ type: "changed", runId: "run-a", incidentId: "inc-a" }),
        }),
      );
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Cancel run" })).toBeNull());
  });

  it("say when evidence was deleted", async () => {
    state.evidence = [
      { label: "E1", source: "user_report", sourceIncidentId: null, content: "", removed: true },
    ];
    openLive("/incidents/inc-a?tab=evidence");
    expect(await screen.findByText(/^This text was deleted together/)).toBeTruthy();
  });
});

describe("live actions", () => {
  it("send a report and show the investigation that it started", async () => {
    const person = openLive("/assistant");
    const box = await screen.findByRole("textbox", { name: "Message" });
    await person.type(box, "Checkout requests time out since noon{Enter}");
    const reply = await screen.findByRole("article", { name: "EdgePilot" });
    expect(await within(reply).findByText("Checkout requests time out")).toBeTruthy();
    expect(sent("POST", "/conversations")[0]?.body).toEqual({
      workspaceId: "w1",
      title: "Checkout requests time out since noon",
    });
  });

  it("explain a refusal, and send the same message ID again", async () => {
    state.override = (method, path) =>
      method === "POST" && path.endsWith("/messages")
        ? error(429, "daily_limit_reached", "Today's AI limit is used up.")
        : undefined;
    const person = openLive("/assistant/c1");
    const box = await screen.findByRole("textbox", { name: "Message" });
    await person.type(box, "It is still down{Enter}");
    expect(
      await screen.findByText(/^Today's AI limit is used up. Your text is still/),
    ).toBeTruthy();
    state.override = undefined;
    await person.click(screen.getByRole("button", { name: "Send message" }));
    await screen.findByRole("article", { name: "You" });
    const ids = sent("POST", "/conversations/c1/messages").map(
      (r) => sendMessageSchema.parse(r.body).clientMessageId,
    );
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  it("put an example in the box instead of sending it", async () => {
    const person = openLive("/assistant");
    await person.click(await screen.findByRole("button", { name: /^Payments failing/ }));
    const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
    expect(box.value).toMatch(/^All card payments fail/);
    expect(sent("POST", "/conversations")).toHaveLength(0);
  });

  it("answer the question of a paused run", async () => {
    state.run = run({ status: "waiting_for_input", pendingQuestion: "Which region?" });
    const person = openLive("/workflows/run-a");
    await person.type(await screen.findByRole("textbox", { name: "Your answer" }), "Only eu-west");
    await person.click(screen.getByRole("button", { name: "Send answer" }));
    await waitFor(() => expect(screen.queryByText("Which region?")).toBeNull());
    expect(sent("POST", "/investigations/run-a/clarification")[0]?.body).toEqual({
      answer: "Only eu-west",
    });
  });

  it("cancel a run, then start another", async () => {
    const person = openLive("/workflows/run-a");
    await person.click(await screen.findByRole("button", { name: "Cancel run" }));
    await person.click(await screen.findByRole("link", { name: "Open INC-7" }));
    await person.click(await screen.findByRole("button", { name: "Investigate again" }));
    await waitFor(() => expect(sent("POST", "/incidents/inc-a/investigations")).toHaveLength(1));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Investigate again" })).toBeNull(),
    );
  });

  it("save account settings on the server and not in the browser", async () => {
    const person = openLive("/settings/memory");
    const box = await screen.findByRole("textbox", { name: "Notes about your systems" });
    await person.type(box, " Ask Sam.");
    await person.click(screen.getByRole("button", { name: "Save notes" }));
    await screen.findByText("Notes saved");
    expect(sent("PATCH", "/me/preferences")[0]?.body).toEqual({
      customContext: "We run in two regions. Ask Sam.",
    });
    expect(localStorage.getItem("edgepilot.preferences")).not.toContain("regions");
  });

  it("undo a setting that could not be saved", async () => {
    const person = openLive("/settings/ai");
    const toggle = await screen.findByRole("switch", { name: "Ask when something is missing" });
    state.override = (method) =>
      method === "PATCH" ? error(500, "internal_error", "Something went wrong.") : undefined;
    await person.click(toggle);
    expect(await screen.findByText(/^That could not be saved/)).toBeTruthy();
    await waitFor(() =>
      expect(toggle.ariaChecked ?? toggle.getAttribute("aria-checked")).toBe("true"),
    );
  });
});
