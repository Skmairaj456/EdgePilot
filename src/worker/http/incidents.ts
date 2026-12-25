import { Hono } from "hono";
import {
  answerSchema,
  incidentQuerySchema,
  runQuerySchema,
  updateIncidentSchema,
} from "../../shared/records.ts";
import { getIncident, listIncidents, updateIncident } from "../db/incidents.ts";
import { getRun, listRuns } from "../db/runs.ts";
import { cancelRun, findOwnRun, startAnotherRun, submitMessage } from "../db/submissions.ts";
import { bestEffort } from "../platform.ts";
import { ApiError } from "./errors.ts";
import { readRun } from "./runs.ts";
import { readBody, readQuery, type SessionEnv } from "./session.ts";

/** Incidents and their investigations. */
export const incidentRoutes = new Hono<SessionEnv>()
  .get("/incidents", async (c) => {
    const query = readQuery(c, incidentQuerySchema);
    return c.json(await listIncidents(c.env.DB, c.get("account").id, query));
  })
  .get("/incidents/:id", async (c) =>
    c.json(await getIncident(c.env.DB, c.get("account").id, c.req.param("id"))),
  )
  .patch("/incidents/:id", async (c) => {
    const changes = await readBody(c, updateIncidentSchema);
    const id = c.req.param("id");
    return c.json(await updateIncident(c.env.DB, c.get("account").id, id, changes));
  })
  .get("/investigations", async (c) => {
    const query = readQuery(c, runQuerySchema);
    return c.json(await listRuns(c.env.DB, c.get("account").id, query));
  })
  .get("/investigations/:id", async (c) =>
    c.json(await readRun(c.env.DB, c.get("platform"), c.get("account").id, c.req.param("id"))),
  )
  .post("/incidents/:id/investigations", async (c) => {
    const userId = c.get("account").id;
    const runId = await startAnotherRun(c.env.DB, userId, c.req.param("id"));
    await bestEffort("start", c.get("platform").startRun(runId));
    return c.json(await getRun(c.env.DB, userId, runId), 202);
  })
  .post("/investigations/:id/cancel", async (c) => {
    const userId = c.get("account").id;
    const id = c.req.param("id");
    await cancelRun(c.env.DB, userId, id);
    await bestEffort("stop", c.get("platform").stopRun(id));
    return c.json(await getRun(c.env.DB, userId, id), 202);
  })
  .post("/investigations/:id/clarification", async (c) => {
    const { answer } = await readBody(c, answerSchema);
    const userId = c.get("account").id;
    const id = c.req.param("id");
    const run = await findOwnRun(c.env.DB, userId, id);
    if (run.status !== "waiting_for_input" || !run.conversation_id) {
      throw new ApiError(
        "not_waiting_for_input",
        "That investigation is not waiting for an answer.",
      );
    }
    // An answer here is a message in the conversation, so both ways of answering behave the same.
    const message = { clientMessageId: crypto.randomUUID(), content: answer };
    const sent = await submitMessage(c.env.DB, userId, run.conversation_id, message);
    if (sent.result === "answer_accepted") await bestEffort("wake", c.get("platform").wakeRun(id));
    return c.json(await getRun(c.env.DB, userId, id), 202);
  });
