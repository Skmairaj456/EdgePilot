import { screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it, vi } from "vitest";
import { createDemoApi } from "../../src/client/api/demo.ts";
import { open } from "./render.tsx";

const paths: [string, string][] = [
  ["/", "Overview"],
  ["/incidents", "Incidents"],
  ["/incidents/INC-1045", "Search latency doubled after the index rebuild"],
  ["/incidents/INC-1045?tab=investigation", "Search latency doubled after the index rebuild"],
  ["/incidents/INC-1045?tab=evidence", "Search latency doubled after the index rebuild"],
  ["/incidents/INC-1045?tab=timeline", "Search latency doubled after the index rebuild"],
  ["/assistant", "AI Assistant"],
  ["/assistant/sample-checkout", "Checkout timeouts after 4.18"],
  ["/history", "Investigation History"],
  ["/knowledge", "Knowledge Base"],
  ["/knowledge/connection-pool-exhaustion", "Connection pool exhaustion"],
  ["/workflows", "Workflow Monitor"],
  ["/workflows/run-1047-1", "Webhook deliveries to one partner are failing"],
  ["/settings/profile", "Settings"],
  ["/settings/workspace", "Settings"],
  ["/settings/ai", "Settings"],
  ["/settings/notifications", "Settings"],
  ["/settings/memory", "Settings"],
  ["/settings/application", "Settings"],
  ["/nowhere", "Page not found"],
];

describe("every screen", () => {
  it.each(paths)(
    "%s renders, is marked as demo data, and has no axe violations",
    async (path, title) => {
      const errors = vi.spyOn(console, "error");
      const { container } = await open(path);
      await screen.findByRole("heading", { level: 1, name: title });
      await waitFor(() => expect(screen.queryByText("Loading")).toBeNull());
      expect(screen.getAllByText(/^Demo data/).length).toBeGreaterThan(0);
      expect(document.title).toBe(`${title} · EdgePilot`);

      // Contrast needs real layout. It was checked in a browser instead.
      const { violations } = await axe.run(container, {
        rules: { "color-contrast": { enabled: false } },
      });
      expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
      expect(errors).not.toHaveBeenCalled();
      errors.mockRestore();
    },
  );

  it("shows a way back when a record does not exist", async () => {
    await open("/incidents/INC-0");
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByRole("link", { name: "All incidents" })).toBeTruthy();
  });

  it("offers a retry after a failure, and recovers", async () => {
    let fail = true;
    const working = createDemoApi();
    const { user } = await open("/incidents", {
      listIncidents: (query) =>
        fail ? Promise.reject(new Error("offline")) : working.listIncidents(query),
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    fail = false;
    await user.click(retry);
    expect(await screen.findByRole("link", { name: /^INC-1048/ })).toBeTruthy();
  });
});

describe("system health", () => {
  it("separates the real check from the simulated rows", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await open("/");
    expect(await screen.findByText("Not responding")).toBeTruthy();
    expect(screen.getAllByText(/^Simulated\./)).toHaveLength(3);
    expect(screen.getByText("Not a Cloudflare status page")).toBeTruthy();
    vi.unstubAllGlobals();
  });
});
