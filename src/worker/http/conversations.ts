import { Hono } from "hono";
import {
  conversationQuerySchema,
  createConversationSchema,
  messageQuerySchema,
  sendMessageSchema,
} from "../../shared/records.ts";
import * as conversations from "../db/conversations.ts";
import { submitMessage } from "../db/submissions.ts";
import { bestEffort } from "../platform.ts";
import { readBody, readQuery, type SessionEnv } from "./session.ts";

export const conversationRoutes = new Hono<SessionEnv>()
  .get("/conversations", async (c) => {
    const query = readQuery(c, conversationQuerySchema);
    return c.json(await conversations.listConversations(c.env.DB, c.get("account").id, query));
  })
  .post("/conversations", async (c) => {
    const input = await readBody(c, createConversationSchema);
    const created = await conversations.createConversation(c.env.DB, c.get("account").id, input);
    return c.json(created, 201);
  })
  .get("/conversations/:id", async (c) => {
    const id = c.req.param("id");
    return c.json(await conversations.getConversation(c.env.DB, c.get("account").id, id));
  })
  .delete("/conversations/:id", async (c) => {
    const userId = c.get("account").id;
    const stopped = await conversations.deleteConversation(c.env.DB, userId, c.req.param("id"));
    for (const run of stopped) await bestEffort("stop", c.get("platform").stopRun(run));
    return c.body(null, 204);
  })
  .get("/conversations/:id/messages", async (c) => {
    const query = readQuery(c, messageQuerySchema);
    const id = c.req.param("id");
    return c.json(await conversations.listMessages(c.env.DB, c.get("account").id, id, query));
  })
  .post("/conversations/:id/messages", async (c) => {
    const input = await readBody(c, sendMessageSchema);
    const id = c.req.param("id");
    const sent = await submitMessage(c.env.DB, c.get("account").id, id, input);
    const { result, investigationId } = sent;
    const platform = c.get("platform");
    // Both are safe to repeat. If starting fails, reading the run later starts it again.
    if (investigationId && result === "investigation_started") {
      await bestEffort("start", platform.startRun(investigationId));
    }
    if (investigationId && result === "answer_accepted") {
      await bestEffort("wake", platform.wakeRun(investigationId));
    }
    return c.json(sent, 202);
  });
