import { DurableObject } from "cloudflare:workers";
import { type LiveEvent, SESSION_EXPIRED } from "../../shared/records.ts";

/**
 * One object for each user. It keeps the sockets of that user's open tabs and tells them when an
 * investigation changes. D1 stays the only record: a tab reloads from the API after each event, so
 * a lost event is never lost data. The object sleeps between events, while its sockets stay open.
 */
export class LiveRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  /** Only the Worker can reach this, and only after it has checked the user. */
  override async fetch(request: Request): Promise<Response> {
    const expiresAt = Number(request.headers.get("X-Expires-At"));
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ expiresAt });
    await this.closeExpired();
    return new Response(null, { status: 101, webSocket: client });
  }

  publish(event: LiveEvent): void {
    const text = JSON.stringify(event);
    for (const socket of this.ctx.getWebSockets()) {
      if (expiryOf(socket) > Date.now()) socket.send(text);
    }
  }

  override async alarm(): Promise<void> {
    await this.closeExpired();
  }

  override webSocketMessage(socket: WebSocket): void {
    // Tabs only listen. Pings are answered without waking the object.
    socket.close(1008, "This connection only sends events.");
  }

  override webSocketClose(socket: WebSocket): void {
    socket.close();
  }

  /** Closes sockets whose sign-in has ended, and wakes up again for the next one. */
  private async closeExpired(): Promise<void> {
    const now = Date.now();
    let next = Infinity;
    for (const socket of this.ctx.getWebSockets()) {
      const expiresAt = expiryOf(socket);
      if (expiresAt <= now) socket.close(SESSION_EXPIRED, "Session expired");
      else next = Math.min(next, expiresAt);
    }
    if (next < Infinity) await this.ctx.storage.setAlarm(next);
  }
}

const expiryOf = (socket: WebSocket) =>
  (socket.deserializeAttachment() as { expiresAt: number }).expiresAt;
