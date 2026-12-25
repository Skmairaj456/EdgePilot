import { Hono } from "hono";
import { incidentQuerySchema, runQuerySchema, updateIncidentSchema } from "../../shared/records.ts";
import { getIncident, listIncidents, updateIncident } from "../db/incidents.ts";
import { getRun, listRuns } from "../db/runs.ts";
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
    c.json(await getRun(c.env.DB, c.get("account").id, c.req.param("id"))),
  );
