import { exports } from "cloudflare:workers";
import type { LiveEvent } from "../shared/records.ts";

/** What Cloudflare reports about a run. "missing" means that it has no such instance. */
export type EngineStatus = InstanceStatus["status"] | "missing";

/** The Workflow and the Durable Object, behind an interface so that tests can replace them. */
export interface Platform {
  /** Starting a run that already exists changes nothing. */
  startRun(id: string): Promise<void>;
  wakeRun(id: string): Promise<void>;
  stopRun(id: string): Promise<void>;
  runStatus(id: string): Promise<EngineStatus>;
  publish(userId: string, event: LiveEvent): Promise<void>;
  connect(userId: string, expiresAt: number): Promise<Response>;
}

export const ANSWER_EVENT = "answer";
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const room = (userId: string) => exports.LiveRoom.getByName(userId);

export const cloudflare: Platform = {
  async startRun(id) {
    try {
      await exports.InvestigationWorkflow.create({ id, params: { investigationId: id } });
    } catch (error) {
      if (!messageOf(error).includes("already_exists")) throw error;
    }
  },
  async wakeRun(id) {
    const instance = await exports.InvestigationWorkflow.get(id);
    await instance.sendEvent({ type: ANSWER_EVENT, payload: {} });
  },
  async stopRun(id) {
    const instance = await exports.InvestigationWorkflow.get(id);
    await instance.terminate();
  },
  async runStatus(id) {
    try {
      const instance = await exports.InvestigationWorkflow.get(id);
      return (await instance.status()).status;
    } catch (error) {
      return messageOf(error).includes("not_found") ? "missing" : "unknown";
    }
  },
  async publish(userId, event) {
    await room(userId).publish(event);
  },
  connect: (userId, expiresAt) =>
    room(userId).fetch("https://room/", {
      headers: { Upgrade: "websocket", "X-Expires-At": String(expiresAt) },
    }),
};

/** For actions that are already saved in the database. Losing one only delays the screen. */
export async function bestEffort(action: string, work: Promise<unknown>): Promise<void> {
  try {
    await work;
  } catch (error) {
    console.warn({ event: "platform_failed", action, error: (error as Error)?.name });
  }
}
