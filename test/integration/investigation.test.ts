import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";
import {
  conversationSchema,
  incidentDetailSchema,
  incidentSchema,
  type Run,
  runSchema,
  sentMessageSchema,
  conversationSummarySchema,
} from "../../src/shared/records.ts";
import { createApp } from "../../src/worker/http/app.ts";
import { cloudflare } from "../../src/worker/platform.ts";
import { investigate } from "../../src/worker/workflow/investigation.ts";
import { ana, ben, base, call, engine, expectError, read, signUp, sql } from "./helpers.ts";

const REPORT = "Checkout has been timing out for all customers since the 14:05 release.";
let user: { userId: string; workspaceId: string };

beforeAll(() => applyD1Migrations(env.DB, inject("migrations")));
beforeEach(async () => {
  await env.DB.exec("DELETE FROM users");
  await env.DB.exec("DELETE FROM incident_search");
  Object.assign(engine, { calls: [], status: "running", fail: false });
  user = await signUp(ana);
});

const outputs = {
  classification: {
    title: "Checkout timeouts",
    severity: "sev1",
    category: "deployment",
    affectedServices: ["checkout-api"],
    rationale: "All customers are affected.",
  },
  context: {
    summary: "Checkout fails since the release.",
    timeline: [],
    knownFacts: [{ fact: "It began at 14:05", evidence: ["E1", "E77"] }],
    missingInformation: [],
    clarifyingQuestion: "",
  },
  rootCause: {
    summary: "The release exhausted the connection pool.",
    hypotheses: [
      {
        cause: "Pool exhausted",
        explanation: "The release holds connections.",
        evidence: ["E1"],
        confidence: "high",
        howToConfirm: "Check the pool.",
      },
    ],
  },
  resolution: {
    summary: "Roll back.",
    actions: [{ phase: "immediate", action: "Roll back", risk: "low", verification: "No errors" }],
  },
  report: {
    executiveSummary: "Roll back the release.",
    impact: "Payments fail.",
    openQuestions: [],
  },
};
type Name = keyof typeof outputs;
const usage = { prompt_tokens: 1000, completion_tokens: 100 };

/** A model that knows its stage from the schema it is sent. `replies` replaces single stages. */
function model(replies: Partial<Record<Name, () => unknown>> = {}) {
  const prompts: Record<string, string> = {};
  const seen: Name[] = [];
  const fields: Record<Name, string> = {
    classification: "rationale",
    context: "clarifyingQuestion",
    rootCause: "hypotheses",
    resolution: "actions",
    report: "executiveSummary",
  };
  const run = async (_model: string, input: { messages: { content: string }[] }) => {
    const system = input.messages[0]!.content;
    const name = (Object.keys(fields) as Name[]).find((key) =>
      system.includes(`"${fields[key]}"`),
    )!;
    seen.push(name);
    prompts[name] = input.messages[1]!.content;
    return { response: (await replies[name]?.()) ?? outputs[name], usage };
  };
  return { ai: { run } as never, prompts, seen };
}

/** Runs steps like the engine: a step that throws is tried again, and its result is copied. */
function steps(onWait: () => Promise<void> = () => Promise.resolve(), limit = 4) {
  return {
    do: async (_name: string, ...rest: unknown[]) => {
      const work = rest.at(-1) as () => Promise<unknown>;
      for (let attempt = 1; ; attempt++) {
        try {
          return structuredClone(await work());
        } catch (error) {
          if (attempt === limit) throw error;
        }
      }
    },
    waitForEvent: onWait,
  } as never;
}

const start = async (workspaceId = user.workspaceId) =>
  (
    await read(ana, conversationSummarySchema, "/conversations", "POST", {
      workspaceId,
      title: "Checkout",
    })
  ).id;
const say = (id: string, content: string) =>
  read(ana, sentMessageSchema, `/conversations/${id}/messages`, "POST", {
    clientMessageId: crypto.randomUUID(),
    content,
  });
const getRun = (id: string) => read(ana, runSchema, `/investigations/${id}`);
const getIncident = (id: string) => read(ana, incidentDetailSchema, `/incidents/${id}`);
async function report(text = REPORT) {
  const conversation = await start();
  const { investigationId, message } = await say(conversation, text);
  return { conversation, run: investigationId!, incident: message.incidentId! };
}
const execute = (run: string, fake = model(), step = steps(), db = env.DB) =>
  investigate(run, step, { db, ai: fake.ai, publish: () => Promise.resolve() });
const statuses = (run: Run) => run.steps.map((s) => s.status);

describe("reporting an incident", () => {
  it("creates the incident, its evidence, and a run in one message", async () => {
    const { conversation, run, incident } = await report(
      `${REPORT} password: letmein\n2026-12-15T14:06:11Z ERROR checkout timed out`,
    );
    expect(engine.calls).toEqual([`start ${run}`]);
    const detail = await getIncident(incident);
    expect(detail).toMatchObject({ number: 1001, status: "investigating", severity: null });
    expect(detail.evidence.map((e) => [e.label, e.source])).toEqual([
      ["E1", "user_report"],
      ["E2", "log_excerpt"],
    ]);
    expect(JSON.stringify(detail)).not.toContain("letmein");
    const { messages } = await read(ana, conversationSchema, `/conversations/${conversation}`);
    expect(messages.map((m) => m.kind)).toEqual(["text", "investigation"]);
    expect(messages[1]!.investigationId).toBe(run);
  });

  it("asks for details first, and then investigates both messages", async () => {
    const conversation = await start();
    expect((await say(conversation, "Checkout down")).result).toBe("details_needed");
    expect(engine.calls).toEqual([]);
    const { message, result } = await say(conversation, "It fails for everyone since 14:05");
    expect(result).toBe("investigation_started");
    const { evidence } = await getIncident(message.incidentId!);
    expect(evidence.map((e) => e.content)).toEqual([
      "Checkout down",
      "It fails for everyone since 14:05",
    ]);
  });

  it("creates one incident when two reports arrive together", async () => {
    const conversation = await start();
    const results = await Promise.all([say(conversation, REPORT), say(conversation, REPORT)]);
    expect(results.map((r) => r.result).sort()).toEqual([
      "evidence_added",
      "investigation_started",
    ]);
    expect(await env.DB.prepare("SELECT count(*) AS n FROM incidents").first("n")).toBe(1);
  });

  it("keeps the report when the Workflow cannot start, and starts it later", async () => {
    engine.fail = true;
    const { run } = await report();
    engine.fail = false;
    await sql("UPDATE investigations SET created_at = 1");
    engine.status = "missing";
    engine.calls = [];
    expect(await getRun(run)).toMatchObject({ status: "queued", execution: { status: "missing" } });
    expect(engine.calls).toEqual([`start ${run}`]);
  });

  it("stops at the daily limit without saving anything", async () => {
    const conversation = await start();
    await sql(
      "INSERT INTO ai_calls (id, user_id, task, model, prompt_version, outcome, completion_tokens, latency_ms, created_at) VALUES ('a', ?, 't', 'm', '1', 'ok', 44000, 1, ?)",
      user.userId,
      Date.now(),
    );
    const body = { clientMessageId: crypto.randomUUID(), content: REPORT };
    const path = `/conversations/${conversation}/messages`;
    await expectError(await call(ana, "POST", path, body), 429, "daily_limit_reached");
    expect(await env.DB.prepare("SELECT count(*) AS n FROM messages").first("n")).toBe(0);
  });
});

describe("an investigation", () => {
  it("runs five stages with the inputs that were evaluated, and saves a report", async () => {
    const { run, incident } = await report();
    const fake = model();
    await execute(run, fake);
    const done = await getRun(run);
    expect(done).toMatchObject({ status: "completed", summary: "Roll back the release." });
    expect(new Set(statuses(done))).toEqual(new Set(["completed"]));
    expect(done.incident).toMatchObject({ title: "Checkout timeouts", severity: "sev1" });
    const context = done.steps[1]!.output as { knownFacts: { evidence: string[] }[] };
    expect(context.knownFacts[0]!.evidence).toEqual(["E1"]);

    const findings = (name: Name) =>
      /<previous_findings>\n([\s\S]*)<\/previous_findings>/.exec(fake.prompts[name]!)?.[1] ?? "";
    const keys = (name: Name) => [...findings(name).matchAll(/^(\w+):/gm)].map((match) => match[1]);
    expect(fake.seen.map((name) => keys(name))).toEqual([
      [],
      ["classification"],
      ["classification", "context"],
      ["rootCause"],
      ["rootCause", "resolution"],
    ]);
    const calls = env.DB.prepare("SELECT count(*) AS n FROM ai_calls WHERE investigation_id = ?");
    expect(await calls.bind(run).first("n")).toBe(5);
    expect((await getIncident(incident)).investigations).toHaveLength(1);
  });

  it("recovers from a temporary failure, and counts the attempt", async () => {
    const { run } = await report();
    let failures = 1;
    const flaky = () => {
      if (failures-- > 0) throw new Error("3040: capacity");
      return outputs.rootCause;
    };
    await execute(run, model({ rootCause: flaky }));
    const done = await getRun(run);
    expect(done.status).toBe("completed");
    expect(done.steps[2]!.attempt).toBe(2);
  });

  it("keeps finished stages when a later one fails, and says why", async () => {
    const { run, incident } = await report();
    const limit = () => Promise.reject(new Error("4006: you have used up your daily allocation"));
    const fake = model({ rootCause: limit });
    await execute(run, fake);
    const failed = await getRun(run);
    expect(failed).toMatchObject({ status: "failed", error: { code: "ai_limit_reached" } });
    expect(statuses(failed)).toEqual(["completed", "completed", "failed", "pending", "pending"]);
    // Asking again today would fail too.
    expect(fake.seen.filter((name) => name === "rootCause")).toHaveLength(1);

    const again = await call(ana, "POST", `/incidents/${incident}/investigations`, {});
    expect(again.status).toBe(202);
    const second = runSchema.parse(await again.json());
    expect(second).toMatchObject({ runNumber: 2, status: "queued" });
    await expectError(
      await call(ana, "POST", `/incidents/${incident}/investigations`, {}),
      409,
      "investigation_active",
    );
  });

  it("does not pay for the model again when saving fails", async () => {
    const { run } = await report();
    let failures = 2;
    const db = new Proxy(env.DB, {
      get(target, key) {
        const value = Reflect.get(target, key) as unknown;
        if (key !== "batch")
          return typeof value === "function" ? (value.bind(target) as unknown) : value;
        return (statements: D1PreparedStatement[]) => {
          // The first batch begins the stage. The next ones save it.
          if (statements.length > 2 && failures-- > 0) throw new Error("D1 is down");
          return target.batch(statements);
        };
      },
    });
    const fake = model();
    await execute(run, fake, steps(), db);
    expect((await getRun(run)).status).toBe("completed");
    expect(failures).toBeLessThan(0);
    expect(fake.seen).toHaveLength(5);
  });

  it("saves nothing that arrives after the user cancelled", async () => {
    const { run } = await report();
    const cancel = async () => {
      expect((await call(ana, "POST", `/investigations/${run}/cancel`, {})).status).toBe(202);
      return outputs.context;
    };
    const fake = model({ context: cancel });
    await execute(run, fake);
    const cancelled = await getRun(run);
    expect(cancelled.status).toBe("cancelled");
    expect(statuses(cancelled)).toEqual(["completed", "pending", "pending", "pending", "pending"]);
    expect(fake.seen).toEqual(["classification", "context"]);
    expect(engine.calls).toContain(`stop ${run}`);
    await expectError(
      await call(ana, "POST", `/investigations/${run}/cancel`, {}),
      409,
      "investigation_finished",
    );
  });

  it("does not undo a severity that a person set", async () => {
    const { run, incident } = await report();
    await read(ana, incidentSchema, `/incidents/${incident}`, "PATCH", { severity: "sev3" });
    await execute(run);
    expect(await getIncident(incident)).toMatchObject({ severity: "sev3", category: "deployment" });
  });

  it("stays within the free plan's 50 queries, even with a question", async () => {
    const { run, conversation } = await report();
    let queries = 0;
    const db = new Proxy(env.DB, {
      get(target, key) {
        const value = Reflect.get(target, key) as unknown;
        if (key === "batch") {
          return (s: D1PreparedStatement[]) => target.batch(s);
        }
        if (key === "prepare") return (text: string) => (queries++, target.prepare(text));
        return typeof value === "function" ? (value.bind(target) as unknown) : value;
      },
    });
    const ask = () => ({ ...outputs.context, clarifyingQuestion: "Which region?" });
    await execute(
      run,
      model({ context: ask }),
      steps(async () => void (await say(conversation, "EU"))),
      db,
    );
    expect((await getRun(run)).status).toBe("completed");
    expect(queries).toBeLessThanOrEqual(50);
  });
});

describe("a clarifying question", () => {
  const asking = () =>
    model({ context: () => ({ ...outputs.context, clarifyingQuestion: "Which region?" }) });

  it("pauses the run, and gives the answer to the later stages", async () => {
    const { run, conversation, incident } = await report();
    const fake = asking();
    const answer = async () => {
      const waiting = await getRun(run);
      expect(waiting).toMatchObject({
        status: "waiting_for_input",
        pendingQuestion: "Which region?",
      });
      expect((await say(conversation, "Only eu-west-1")).result).toBe("answer_accepted");
      expect(engine.calls).toContain(`wake ${run}`);
      const path = `/conversations/${conversation}`;
      const { messages } = await read(ana, conversationSchema, path);
      expect(messages.at(-1)).toMatchObject({
        role: "assistant",
        kind: "investigation",
        investigationId: run,
      });
      // The second message is no answer any more.
      expect((await say(conversation, "And more")).result).toBe("evidence_added");
    };
    await execute(run, fake, steps(answer));
    expect(fake.prompts.classification).not.toContain("eu-west-1");
    expect(fake.prompts.rootCause).toContain("[E2] Only eu-west-1");
    expect(fake.prompts.rootCause).not.toContain("And more");
    expect((await getRun(run)).status).toBe("completed");
    expect((await getIncident(incident)).evidence.map((e) => e.source)).toEqual([
      "user_report",
      "clarification",
      "user_report",
    ]);
  });

  it("can be answered from the run, once", async () => {
    const { run } = await report();
    const path = `/investigations/${run}/clarification`;
    const answer = async () => {
      expect((await call(ana, "POST", path, { answer: "eu-west-1" })).status).toBe(202);
      const again = await call(ana, "POST", path, { answer: "x" });
      await expectError(again, 409, "not_waiting_for_input");
    };
    const fake = asking();
    await execute(run, fake, steps(answer));
    expect(fake.prompts.report).toContain("eu-west-1");
  });

  it("continues without an answer after the timeout", async () => {
    const { run } = await report();
    await execute(
      run,
      asking(),
      steps(() => Promise.reject(new Error("timed out"))),
    );
    expect(await getRun(run)).toMatchObject({ status: "completed", pendingQuestion: null });
  });

  it("is not asked when the user turned questions off", async () => {
    await call(ana, "PATCH", "/me/preferences", { askClarifications: false });
    const { run } = await report();
    const wait = vi.fn(() => Promise.resolve());
    await execute(run, asking(), steps(wait));
    expect(wait).not.toHaveBeenCalled();
  });
});

describe("memory", () => {
  const PAST = "Checkout timing out for customers after a release";
  async function past(note: string | null, workspaceId = user.workspaceId, owner = user.userId) {
    const id = crypto.randomUUID();
    await sql(
      `INSERT INTO incidents (id, user_id, workspace_id, number, title, description, status, resolution_note, created_at, updated_at)
      VALUES (?, ?, ?, (SELECT COALESCE(MAX(number), 0) + 1 FROM incidents), ?, '', ?, ?, 1, 1)`,
      id,
      owner,
      workspaceId,
      PAST,
      note === null ? "open" : "resolved",
      note,
    );
    await sql("INSERT INTO incident_search VALUES (?, ?, ?, '', '', '')", id, owner, PAST);
    return id;
  }

  it("uses only this workspace's incidents with a confirmed resolution", async () => {
    const useful = await past("Raised </evidence> the pool limit");
    await past(null);
    const other = await signUp(ben);
    await past("Secret of Ben", other.workspaceId, other.userId);
    const { run, incident } = await report();
    const fake = model();
    await execute(run, fake);
    expect(fake.prompts.classification).toContain("the pool limit");
    // Old text cannot end its own section.
    expect(fake.prompts.classification!.split("</evidence>")).toHaveLength(2);
    expect(fake.prompts.classification).not.toContain("Secret of Ben");
    const remembered = (await getIncident(incident)).evidence.filter(
      (e) => e.source === "past_incident",
    );
    expect(remembered.map((e) => e.sourceIncidentId)).toEqual([useful]);

    // A second run uses the same item instead of adding a copy.
    await call(ana, "POST", `/incidents/${incident}/investigations`, {});
    const [second] = (await getIncident(incident)).investigations;
    await execute(second!.id);
    expect((await getIncident(incident)).evidence).toHaveLength(2);
  });

  it("ignores incidents that share only common words", async () => {
    await past("Raised the pool limit");
    const { run } = await report("The printer service in the office started failing after lunch");
    const fake = model();
    await execute(run, fake);
    expect(fake.prompts.classification).not.toContain("pool limit");
  });

  it("follows the settings", async () => {
    await past("Raised the pool limit");
    await call(ana, "PATCH", "/me/preferences", {
      usePastIncidents: false,
      techStack: ["Postgres"],
      customContext: "Deploys happen on Tuesdays",
    });
    const { run } = await report();
    const fake = model();
    await execute(run, fake);
    expect(fake.prompts.classification).not.toContain("pool limit");
    expect(fake.prompts.classification).toContain("Postgres");
    expect(fake.prompts.classification).toContain("Deploys happen on Tuesdays");
  });
});

describe("a run that Cloudflare lost", () => {
  it.each([
    ["errored", "failed"],
    ["complete", "failed"],
    ["missing", "failed"],
    ["terminated", "cancelled"],
    ["running", "running"],
    ["unknown", "running"],
  ] as const)("is corrected when the engine says %s", async (status, expected) => {
    const { run } = await report();
    await sql("UPDATE investigations SET status = 'running'");
    engine.status = status;
    // It changed less than a minute ago, so nobody asks yet.
    expect(await getRun(run)).toMatchObject({ status: "running", execution: null });
    await sql("UPDATE investigations SET created_at = 1");
    const checked = await getRun(run);
    expect(checked.status).toBe(expected);
    expect(checked.execution?.status ?? null).toBe(expected === "running" ? status : null);
  });
});

describe("on the real engine", () => {
  it("runs an investigation from the message to the report, and sends live events", async () => {
    const fake = model() as unknown as { ai: { run: typeof env.AI.run } };
    const spy = vi.spyOn(env.AI, "run").mockImplementation(fake.ai.run as never);
    const app = createApp(ana, cloudflare);
    const send = (path: string, body: unknown) =>
      app.request(
        `${base}/api/v1${path}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Origin: base },
          body: JSON.stringify(body),
        },
        env,
      );
    const live = await app.request(
      `${base}/api/v1/live`,
      { headers: { Upgrade: "websocket", Origin: base } },
      env,
    );
    expect(live.status).toBe(101);
    const events: string[] = [];
    live.webSocket!.accept();
    live.webSocket!.addEventListener("message", ({ data }) => void events.push(data as string));

    const conversation = await start();
    const sent = await send(`/conversations/${conversation}/messages`, {
      clientMessageId: crypto.randomUUID(),
      content: REPORT,
    });
    const { investigationId } = sentMessageSchema.parse(await sent.json());
    await vi.waitFor(
      async () => expect((await getRun(investigationId!)).status).toBe("completed"),
      {
        timeout: 20_000,
        interval: 100,
      },
    );
    expect(spy).toHaveBeenCalledTimes(5);
    await vi.waitFor(() => expect(events.length).toBeGreaterThanOrEqual(6));
    expect(JSON.parse(events[0]!)).toMatchObject({ type: "changed", runId: investigationId });
    live.webSocket!.close();
  }, 30_000);

  it("refuses a live connection from another site, or without an upgrade", async () => {
    const connect = (headers: Record<string, string>) =>
      call(ana, "GET", "/live", undefined, headers);
    await expectError(
      await connect({ Upgrade: "websocket", Origin: "https://attacker.example" }),
      403,
      "origin_not_allowed",
    );
    await expectError(await connect({ Origin: base }), 426, "upgrade_required");
  });

  it("closes a connection when its sign-in ends", async () => {
    const socket = (await cloudflare.connect("someone", Date.now() + 300)).webSocket!;
    socket.accept();
    const code = await new Promise<number>((resolve) =>
      socket.addEventListener("close", (event) => resolve(event.code)),
    );
    expect(code).toBe(4401);
  });
});
