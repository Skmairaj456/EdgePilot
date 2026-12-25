import {
  type Notification,
  type Overview,
  severitySchema,
  type Status,
} from "../../shared/records.ts";
import { dayStarts } from "../days.ts";
import { IN_OWN_WORKSPACE, requireWorkspace } from "./workspaces.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ranges = { "14d": { buckets: 14, days: 1 }, "8w": { buckets: 8, days: 7 } };

/** Metrics for a period that ends today, compared with the period of the same length before it. */
export async function getOverview(
  db: D1Database,
  userId: string,
  { workspaceId, range }: { workspaceId: string; range: keyof typeof ranges },
  timeZone: string,
  now = Date.now(),
): Promise<Overview> {
  await requireWorkspace(db, userId, workspaceId);
  const { buckets, days } = ranges[range];
  const length = buckets * days;
  const starts = dayStarts(now, timeZone, 2 * length);
  const volume = Array.from({ length: buckets }, (_, i) => ({
    start: starts[length + i * days]!,
    end: starts[length + (i + 1) * days]!,
  }));
  // Parameters: 1 workspace, 2 start of the previous period, 3 start of this one, 4 its end.
  const period = [workspaceId, starts[0]!, starts[length]!, starts[2 * length]!];
  const select = (sql: string) => db.prepare(sql).bind(...period);

  const [totals, rates, counts, severities, categories, steps] = await db.batch([
    select(
      `SELECT count(CASE WHEN status <> 'resolved' THEN 1 END) AS active,
        count(CASE WHEN resolved_at >= ?3 AND resolved_at < ?4 THEN 1 END) AS resolved,
        count(CASE WHEN resolved_at >= ?2 AND resolved_at < ?3 THEN 1 END) AS resolvedBefore,
        avg(CASE WHEN resolved_at >= ?3 AND resolved_at < ?4 THEN resolved_at - created_at END) AS duration,
        avg(CASE WHEN resolved_at >= ?2 AND resolved_at < ?3 THEN resolved_at - created_at END) AS durationBefore
      FROM incidents WHERE workspace_id = ?1`,
    ),
    // Cancelled runs were stopped by a person, so they count neither way.
    select(
      `SELECT avg(CASE WHEN run.created_at >= ?3 THEN run.status = 'completed' END) AS success,
        avg(CASE WHEN run.created_at < ?3 THEN run.status = 'completed' END) AS successBefore
      FROM investigations AS run JOIN incidents ON incidents.id = incident_id
      WHERE workspace_id = ?1 AND run.created_at >= ?2 AND run.created_at < ?4
        AND run.status IN ('completed', 'failed')`,
    ),
    db
      .prepare(
        `SELECT count(incidents.id) AS count FROM json_each(?2) AS bucket
        LEFT JOIN incidents ON workspace_id = ?1
          AND created_at >= bucket.value ->> '$.start' AND created_at < bucket.value ->> '$.end'
        GROUP BY bucket.key ORDER BY bucket.key`,
      )
      .bind(workspaceId, JSON.stringify(volume)),
    select(
      `SELECT severity, count(*) AS count FROM incidents
      WHERE workspace_id = ?1 AND created_at >= ?3 AND created_at < ?4 AND severity IS NOT NULL
      GROUP BY severity`,
    ),
    select(
      `SELECT category, count(*) AS count FROM incidents
      WHERE workspace_id = ?1 AND created_at >= ?3 AND created_at < ?4 AND category IS NOT NULL
      GROUP BY category ORDER BY count DESC, category`,
    ),
    select(
      `SELECT count(CASE WHEN step.status = 'completed' THEN 1 END) AS completed,
        count(CASE WHEN step.status = 'failed' THEN 1 END) AS failed,
        count(CASE WHEN step.status = 'running' THEN 1 END) AS running
      FROM investigation_steps AS step JOIN investigations AS run ON run.id = investigation_id
        JOIN incidents ON incidents.id = incident_id
      WHERE workspace_id = ?1 AND run.created_at >= ?3 AND run.created_at < ?4`,
    ),
  ]);
  const total = totals!.results[0] as {
    active: number;
    resolved: number;
    resolvedBefore: number;
    duration: number | null;
    durationBefore: number | null;
  };
  const rate = rates!.results[0] as { success: number | null; successBefore: number | null };
  const bySeverity = severities!.results as Overview["bySeverity"];
  return {
    // The earlier number is unknown, because status changes are not recorded.
    activeIncidents: { value: total.active, previous: null },
    resolvedIncidents: { value: total.resolved, previous: total.resolvedBefore },
    averageResolutionMs: { value: total.duration, previous: total.durationBefore },
    successRate: { value: rate.success, previous: rate.successBefore },
    volume: volume.map((bucket, i) => ({
      ...bucket,
      count: (counts!.results as { count: number }[])[i]!.count,
    })),
    bySeverity: severitySchema.options.map((severity) => ({
      severity,
      count: bySeverity.find((row) => row.severity === severity)?.count ?? 0,
    })),
    byCategory: categories!.results as Overview["byCategory"],
    steps: steps!.results[0] as Overview["steps"],
  };
}

function judge(total: number, failed: number): "operational" | "degraded" | "down" | "unknown" {
  if (!total) return "unknown";
  if (!failed) return "operational";
  return failed === total ? "down" : "degraded";
}
const details = {
  operational: "No problems in the last hour.",
  degraded: "Some requests failed in the last hour.",
  down: "Every request failed in the last hour.",
  unknown: "Not used in the last hour.",
};

/**
 * Judges each service by how it worked for EdgePilot. It covers all users, so it returns no counts.
 * It never calls the model, because each check would use up the AI allocation.
 */
export async function getStatus(db: D1Database, now = Date.now()): Promise<Status> {
  const row = (await db
    .prepare(
      `SELECT (SELECT count(*) FROM ai_calls WHERE created_at >= ?1) AS calls,
        (SELECT count(*) FROM ai_calls WHERE created_at >= ?1 AND outcome = 'failed') AS failedCalls,
        (SELECT count(*) FROM investigations WHERE finished_at >= ?1 AND status IN ('completed','failed')) AS runs,
        (SELECT count(*) FROM investigations WHERE finished_at >= ?1 AND status = 'failed'
          AND error_code IN ('execution_stopped','internal_error')) AS failedRuns`,
    )
    .bind(now - HOUR)
    .first<{ calls: number; failedCalls: number; runs: number; failedRuns: number }>())!;
  const ai = judge(row.calls, row.failedCalls);
  // A run that failed because of the model says nothing about Workflows.
  const workflow = judge(row.runs, row.failedRuns);
  return {
    items: [
      { id: "ai", status: ai, detail: details[ai] },
      // This answer was read from it.
      { id: "database", status: "operational", detail: "Responding." },
      { id: "workflow", status: workflow, detail: details[workflow] },
    ],
    checkedAt: now,
  };
}

/** Recent events in all of the user's workspaces, worked out from incidents and runs. */
export async function listNotifications(
  db: D1Database,
  userId: string,
  now = Date.now(),
): Promise<Notification[]> {
  const { results } = await db
    .prepare(
      `WITH own AS (SELECT *, 'INC-' || number || ': ' AS label FROM incidents WHERE ${IN_OWN_WORKSPACE}),
      events AS (
        SELECT 'severe:' || id AS id, 'severe' AS kind, 'Sev 1 incident opened' AS title,
          label || title AS detail, '/incidents/' || id AS href,
          -- It becomes severe when it is classified, not when it is reported.
          COALESCE((SELECT MIN(step.finished_at) FROM investigation_steps AS step
            JOIN investigations AS run ON run.id = investigation_id
            WHERE run.incident_id = own.id AND step_key = 'classification' AND step.status = 'completed'), created_at) AS at
        FROM own WHERE severity = 'sev1'
        UNION ALL
        SELECT 'needsInput:' || run.id, 'needsInput', 'An investigation needs your answer',
          label || COALESCE(pending_question, own.title), '/workflows/' || run.id,
          COALESCE((SELECT MAX(finished_at) FROM investigation_steps WHERE investigation_id = run.id), run.created_at)
        FROM own JOIN investigations AS run ON run.incident_id = own.id WHERE run.status = 'waiting_for_input'
        UNION ALL
        SELECT 'failed:' || run.id, 'failed', 'Investigation failed',
          label || COALESCE(error_message, own.title), '/workflows/' || run.id, finished_at
        FROM own JOIN investigations AS run ON run.incident_id = own.id WHERE run.status = 'failed'
        UNION ALL
        SELECT 'reportReady:' || run.id, 'reportReady', 'Report ready',
          label || own.title, '/incidents/' || own.id || '?tab=investigation', finished_at
        FROM own JOIN investigations AS run ON run.incident_id = own.id WHERE run.status = 'completed'
      )
      SELECT *, at <= (SELECT notifications_read_at FROM users WHERE id = ?1) AS read
      FROM events WHERE at >= ?2 ORDER BY at DESC, id LIMIT 30`,
    )
    .bind(userId, now - 14 * DAY)
    .all<Omit<Notification, "read"> & { read: number }>();
  return results.map((row) => ({ ...row, read: row.read === 1 }));
}

/** Never moves back, and never past the present, so that future events stay unread. */
export async function readNotifications(
  db: D1Database,
  userId: string,
  before: number,
): Promise<void> {
  await db
    .prepare(
      "UPDATE users SET notifications_read_at = MAX(notifications_read_at, MIN(?, ?)) WHERE id = ?",
    )
    .bind(before, Date.now(), userId)
    .run();
}
