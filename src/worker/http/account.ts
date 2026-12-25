import { Hono } from "hono";
import {
  createWorkspaceSchema,
  updatePreferencesSchema,
  updateUserSchema,
  type User,
  type Workspace,
} from "../../shared/api.ts";
import { type Account, updatePreferences, updateProfile } from "../db/users.ts";
import { createWorkspace, listWorkspaces, renameWorkspace } from "../db/workspaces.ts";
import { readBody, type SessionEnv } from "./session.ts";

const toUser = ({ email, displayName, jobTitle, preferences }: Account): User => ({
  email,
  displayName,
  jobTitle,
  preferences,
});

/** Profile, preferences, and workspaces. Every function called here is limited to one user. */
export const accountRoutes = new Hono<SessionEnv>()
  .get("/me", (c) => c.json(toUser(c.get("account"))))
  .patch("/me", async (c) => {
    const changes = await readBody(c, updateUserSchema);
    return c.json(toUser(await updateProfile(c.env.DB, c.get("account"), changes)));
  })
  .patch("/me/preferences", async (c) => {
    const changes = await readBody(c, updatePreferencesSchema);
    return c.json(toUser(await updatePreferences(c.env.DB, c.get("account"), changes)));
  })
  .get("/workspaces", async (c) =>
    c.json({
      items: await listWorkspaces(c.env.DB, c.get("account").id),
    } satisfies { items: Workspace[] }),
  )
  .post("/workspaces", async (c) => {
    const { name } = await readBody(c, createWorkspaceSchema);
    return c.json(await createWorkspace(c.env.DB, c.get("account").id, name), 201);
  })
  .patch("/workspaces/:id", async (c) => {
    const { name } = await readBody(c, createWorkspaceSchema);
    return c.json(await renameWorkspace(c.env.DB, c.get("account").id, c.req.param("id"), name));
  });
