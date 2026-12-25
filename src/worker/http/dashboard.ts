import { Hono } from "hono";
import { overviewQuerySchema, readNotificationsSchema } from "../../shared/records.ts";
import { getOverview, getStatus, listNotifications, readNotifications } from "../db/dashboard.ts";
import { readBody, readQuery, type SessionEnv } from "./session.ts";

export const dashboardRoutes = new Hono<SessionEnv>()
  .get("/overview", async (c) => {
    const { id, preferences } = c.get("account");
    const query = readQuery(c, overviewQuerySchema);
    return c.json(await getOverview(c.env.DB, id, query, preferences.timezone));
  })
  .get("/status", async (c) => c.json(await getStatus(c.env.DB)))
  .get("/notifications", async (c) =>
    c.json({ items: await listNotifications(c.env.DB, c.get("account").id) }),
  )
  .post("/notifications/read", async (c) => {
    const { before } = await readBody(c, readNotificationsSchema);
    await readNotifications(c.env.DB, c.get("account").id, before);
    return c.body(null, 204);
  });
