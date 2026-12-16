import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { open } from "./render.tsx";

const rows = () => screen.queryAllByRole("link", { name: /^INC-\d+:/ });

describe("shell", () => {
  it("navigates from the sidebar and marks the current page", async () => {
    const { user, address } = await open("/");
    const nav = screen.getByRole("navigation", { name: "Main" });
    await user.click(within(nav).getByRole("link", { name: "Incidents" }));
    expect(address()).toBe("/incidents");
    await waitFor(() =>
      expect(within(nav).getByRole("link", { current: "page" }).textContent).toBe("Incidents"),
    );
  });

  it("opens search with Ctrl+K and goes to the chosen result", async () => {
    const { user, address } = await open("/");
    await user.keyboard("{Control>}k{/Control}");
    await user.type(await screen.findByRole("combobox"), "connection pool");
    await screen.findByRole("option", { name: /Connection pool exhaustion/ });
    await user.keyboard("{Enter}");
    expect(address()).toBe("/knowledge/connection-pool-exhaustion");
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("changes and remembers the theme", async () => {
    const { user } = await open("/settings/profile");
    await user.click(screen.getByRole("button", { name: "Theme" }));
    await user.click(screen.getByRole("menuitemradio", { name: "Light" }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem("edgepilot.preferences")).toContain('"theme":"light"');
  });

  it("shows only the chosen workspace's incidents", async () => {
    const { user, address } = await open("/incidents");
    await screen.findByRole("link", { name: /^INC-1048/ });
    await user.click(screen.getByRole("button", { name: /^Workspace/ }));
    await user.click(screen.getByRole("menuitemradio", { name: /Northwind Data/ }));
    expect(address()).toBe("/");
    await waitFor(() => expect(screen.queryByRole("link", { name: /^INC-1048/ })).toBeNull());
    expect(rows().length).toBeGreaterThan(0);
  });

  it("supports arrow keys and Escape in menus, and returns focus", async () => {
    const { user } = await open("/settings/profile");
    const button = screen.getByRole("button", { name: "Theme" });
    button.focus();
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toBe("Dark");
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement?.textContent).toBe("Light");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});

describe("incident list", () => {
  it("filters, keeps the filters in the address, and clears them", async () => {
    const { user, address } = await open("/incidents");
    await waitFor(() => expect(rows()).toHaveLength(10));
    await user.click(screen.getByRole("button", { name: "Severity" }));
    await user.click(screen.getByRole("menuitemcheckbox", { name: "Sev 1" }));
    await user.click(screen.getByRole("menuitemcheckbox", { name: "Sev 2" }));
    expect(address()).toBe("/incidents?severity=sev1%2Csev2");
    await user.type(screen.getByRole("searchbox", { name: "Search incidents" }), "no such thing");
    expect(await screen.findByText("No incidents match")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(address()).toBe("/incidents");
    await waitFor(() => expect(rows()).toHaveLength(10));
  });

  it("moves between pages", async () => {
    const { user } = await open("/incidents");
    await screen.findByText("1 to 10 of 14");
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("11 to 14 of 14")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Next" }).disabled).toBe(true);
  });
});

describe("incident detail", () => {
  it("needs a note before it resolves an incident", async () => {
    const { user, api } = await open("/incidents/INC-1045");
    await user.click(await screen.findByRole("button", { name: "Resolve" }));
    const note = screen.getByRole("textbox", { name: "What fixed it?" });
    expect(document.activeElement).toBe(note);
    await user.click(screen.getByRole("button", { name: "Resolve incident" }));
    expect(screen.getByText(/^Say what fixed it/)).toBeTruthy();
    expect((await api.getIncident("INC-1045")).status).toBe("mitigated");

    await user.type(note, "Moved search back to v11");
    await user.click(screen.getByRole("button", { name: "Resolve incident" }));
    expect(await screen.findByText("Moved search back to v11")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Resolve" })).toBeNull();
    expect((await api.getIncident("INC-1045")).status).toBe("resolved");
  });

  it("opens the evidence behind a claim", async () => {
    const { user } = await open("/incidents/INC-1045");
    await user.click((await screen.findAllByRole("button", { name: "Show evidence E2" }))[0]!);
    const dialog = screen.getByRole("dialog", { name: "Evidence E2" });
    expect(within(dialog).getByText("Log excerpt")).toBeTruthy();
  });

  it("moves between tabs with the arrow keys", async () => {
    const { user, address } = await open("/incidents/INC-1045");
    (await screen.findByRole("tab", { name: "Overview" })).focus();
    await user.keyboard("{ArrowRight}");
    expect(address()).toBe("/incidents/INC-1045?tab=investigation");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Investigation" }));
  });
});

describe("assistant", () => {
  it("adds a line with Shift+Enter and sends with Enter", async () => {
    const { user, address } = await open("/assistant");
    const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
    await user.type(box, "Login is slow{Shift>}{Enter}{/Shift}since noon");
    expect(box.value).toBe("Login is slow\nsince noon");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(address()).toMatch(/^\/assistant\/local-/));
    expect(await screen.findByText(/this message was not sent to an AI model/)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Login is slow" })).toBeTruthy();
  });

  it("does not send blank messages", async () => {
    const { user, address } = await open("/assistant");
    await user.type(screen.getByRole("textbox", { name: "Message" }), "   {Enter}");
    expect(address()).toBe("/assistant");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Send message" }).disabled).toBe(
      true,
    );
  });

  it("keeps the text when sending fails", async () => {
    const { user } = await open("/assistant", {
      sendMessage: () => Promise.reject(new Error("offline")),
    });
    await user.type(screen.getByRole("textbox", { name: "Message" }), "Please keep me{Enter}");
    await screen.findByText(/The message was not sent/);
    const box = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Message" });
    await waitFor(() => expect(box.isConnected && box.value).toBe("Please keep me"));
  });

  it("answers a sample prompt with all five stages, labelled as a sample", async () => {
    const { user } = await open("/assistant");
    await user.click(screen.getByRole("button", { name: /^Payments failing/ }));
    const reply = await screen.findByRole("article", { name: "EdgePilot" });
    expect(await within(reply).findByText("Sample result")).toBeTruthy();
    for (const stage of [
      "Incident classification",
      "Context findings",
      "Root cause analysis",
      "Resolution plan",
      "Final report",
    ]) {
      expect(within(reply).getByText(stage)).toBeTruthy();
    }
  });

  it("asks before deleting a conversation", async () => {
    const { user, address } = await open("/assistant/sample-search");
    await user.click(await screen.findByRole("button", { name: "Delete Search latency doubled" }));
    await user.click(screen.getByRole("button", { name: "Delete conversation" }));
    await waitFor(() => expect(address()).toBe("/assistant"));
    expect(screen.queryByRole("link", { name: /Search latency doubled/ })).toBeNull();
  });
});

describe("settings", () => {
  it("saves the profile and shows it in the sidebar", async () => {
    const { user } = await open("/settings/profile");
    const name = screen.getByRole("textbox", { name: "Display name" });
    await user.clear(name);
    expect(screen.getByText("Enter a name.")).toBeTruthy();
    await user.type(name, "Asha Rao");
    await user.click(screen.getByRole("button", { name: "Save profile" }));
    const sidebar = screen.getByRole("complementary", { name: "Sidebar" });
    expect(within(sidebar).getByText("Asha Rao")).toBeTruthy();
  });

  it("hides notifications of a kind that is switched off", async () => {
    const { user } = await open("/settings/notifications");
    await screen.findByRole("button", { name: "Notifications, 3 unread" });
    await user.click(screen.getByRole("switch", { name: "Critical incidents" }));
    expect(await screen.findByRole("button", { name: "Notifications, 2 unread" })).toBeTruthy();
  });

  it("adds, removes, and clears remembered technology", async () => {
    const { user } = await open("/settings/memory");
    const box = screen.getByRole("textbox", { name: "Technology you run" });
    await user.type(box, "PostgreSQL{Enter}postgresql{Enter}Kafka,");
    expect(screen.getAllByRole("button", { name: /^Remove / })).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Remove Kafka" }));
    await user.click(screen.getByRole("button", { name: "Clear memory" }));
    const dialog = screen.getByRole("dialog", { name: "Clear memory?" });
    await user.click(within(dialog).getByRole("button", { name: "Clear memory" }));
    expect(screen.queryByRole("button", { name: /^Remove / })).toBeNull();
  });
});
