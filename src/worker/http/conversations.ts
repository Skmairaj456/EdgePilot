import { Hono } from "hono";
import {
  conversationQuerySchema,
  createConversationSchema,
  messageQuerySchema,
  sendMessageSchema,
  type SentMessage,
} from "../../shared/records.ts";
import * as conversations from "../db/conversations.ts";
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
    await conversations.deleteConversation(c.env.DB, c.get("account").id, c.req.param("id"));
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
    const message = await conversations.saveMessage(c.env.DB, c.get("account").id, id, input);
    // Starting an investigation is not built yet, so a message is only ever saved.
    return c.json({ message, result: "saved" } satisfies SentMessage, 202);
  });
