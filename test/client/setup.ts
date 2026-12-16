import { cleanup, configure } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";

// Browser features that jsdom does not have. These keep the same visible result and nothing more.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
// axe asks for a canvas to look for icon fonts, and accepts that there is none.
HTMLCanvasElement.prototype.getContext = () => null;
Element.prototype.scrollIntoView = () => undefined;
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
window.matchMedia = (media) =>
  Object.assign(new EventTarget(), {
    media,
    matches: media === "(pointer: fine)",
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
  });

// Screens load data, and Markdown loads on demand, so a busy machine needs more than one second.
configure({ asyncUtilTimeout: 5_000 });

beforeEach(() => localStorage.clear());
afterEach(cleanup);
