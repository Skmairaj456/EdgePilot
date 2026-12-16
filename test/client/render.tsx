import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter } from "react-router";
import type { EdgePilotApi } from "../../src/client/api/client.ts";
import { createDemoApi } from "../../src/client/api/demo.ts";
import { App } from "../../src/client/app/App.tsx";

/** Renders the whole application at a path, with demo data and no reply delay. */
export async function open(path: string, change: Partial<EdgePilotApi> = {}) {
  const api = { ...createDemoApi(undefined, 0), ...change };
  let router: ReturnType<typeof createMemoryRouter> | undefined;
  const view = render(
    <App
      api={api}
      createRouter={(routes) => (router = createMemoryRouter(routes, { initialEntries: [path] }))}
    />,
  );
  await screen.findByRole("heading", { level: 1 });
  const address = () => {
    const { pathname, search } = router!.state.location;
    return pathname + search;
  };
  return { ...view, api, address, user: userEvent.setup() };
}
