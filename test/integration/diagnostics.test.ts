import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { Identity } from "../../src/worker/auth/access.ts";
import { createApp } from "../../src/worker/http/app.ts";

const base = "https://edgepilot.test";
const path = "/api/v1/diagnostics";
const upgrade = { Upgrade: "websocket", Origin: base };

const signedInApp = (identity?: Partial<Identity>) => {
  const user = { email: "engineer@example.com", expiresAt: Date.now() + 60_000, ...identity };
  return createApp(() => Promise.resolve(user));
};

function nextEvent(socket: WebSocket, type: "message" | "close") {
  return new Promise<MessageEvent & CloseEvent>((resolve) =>
    socket.addEventListener(type, (event) => resolve(event as MessageEvent & CloseEvent), {
      once: true,
    }),
  );
}

async function connect(identity?: Partial<Identity>) {
  const response = await signedInApp(identity).request(`${base}${path}/live`, { headers: upgrade });
  expect(response.status).toBe(101);
  const socket = response.webSocket!;
  const ready = nextEvent(socket, "message");
  socket.accept();
  return { socket, ready: JSON.parse((await ready).data as string) as { type: string } };
}

describe("diagnostics", () => {
  it.each(["/live", "/cpu/baseline"])("%s rejects requests without Access", async (route) => {
    const response = await exports.default.fetch(`${base}${path}${route}`, {
      headers: { ...upgrade, "Cf-Access-Jwt-Assertion": "forged" },
    });
    expect(response.status).toBe(401);
  });

  it("echoes over a WebSocket", async () => {
    const { socket, ready } = await connect();
    expect(ready.type).toBe("ready");
    const reply = nextEvent(socket, "message");
    socket.send("ping");
    expect(JSON.parse((await reply).data as string)).toEqual({ type: "echo", data: "ping" });
    socket.close();
  });

  it("closes the socket once the session has expired", async () => {
    const { socket } = await connect({ expiresAt: Date.now() - 1 });
    const closed = nextEvent(socket, "close");
    socket.send("ping");
    expect((await closed).code).toBe(4401);
  });

  it("rejects other origins and plain requests", async () => {
    const app = signedInApp();
    const crossSite = { ...upgrade, Origin: "https://attacker.example" };
    expect((await app.request(`${base}${path}/live`, { headers: crossSite })).status).toBe(403);
    const plain = { Origin: base };
    expect((await app.request(`${base}${path}/live`, { headers: plain })).status).toBe(426);
  });

  it.each(["baseline", "prompt", "validate"])("runs the %s CPU workload", async (name) => {
    const response = await signedInApp().request(`${base}${path}/cpu/${name}?repeat=999`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ workload: name, repeat: 20 });
  });

  it("rejects unknown workloads", async () => {
    const response = await signedInApp().request(`${base}${path}/cpu/constructor`);
    expect(response.status).toBe(404);
  });
});
