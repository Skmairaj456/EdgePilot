import type { Run } from "../../shared/records.ts";
import { failRun } from "../db/run-progress.ts";
import { getRun } from "../db/runs.ts";
import { cancelRun, findOwnRun } from "../db/submissions.ts";
import type { Platform } from "../platform.ts";

const QUIET = 60_000;
const isActive = (status: string) =>
  status === "queued" || status === "running" || status === "waiting_for_input";

/**
 * Reads a run. If an active one has not changed for a minute, asks Cloudflare whether it still
 * exists, and corrects the record if it does not. Otherwise a lost run would look active forever.
 */
export async function readRun(
  db: D1Database,
  platform: Platform,
  userId: string,
  id: string,
  now = Date.now(),
): Promise<Run> {
  const { status, checked_from } = await findOwnRun(db, userId, id);
  if (!isActive(status) || now - checked_from < QUIET) return getRun(db, userId, id);

  const engine = await platform.runStatus(id);
  if (engine === "missing" && status === "queued") {
    // Creating it failed the first time.
    await platform.startRun(id).catch(() => undefined);
  } else if (engine === "missing" || engine === "errored" || engine === "complete") {
    await failRun(db, id, "execution_stopped");
  } else if (engine === "terminated") {
    await cancelRun(db, userId, id).catch(() => undefined);
  }
  const run = await getRun(db, userId, id);
  return isActive(run.status) ? { ...run, execution: { status: engine, checkedAt: now } } : run;
}
