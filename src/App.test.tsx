import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

describe("ServerDeck shell", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn().mockImplementation(() => ({
        matches: true,
        media: "(prefers-color-scheme: dark)",
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      }))
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it("starts without demo servers and offers a real connection", async () => {
    await act(async () => root.render(<App />));
    expect(container.textContent).toContain("Добавьте первый сервер");
    expect(container.textContent).toContain("Добавить сервер");
    expect(container.textContent).not.toContain("Edge Gateway");
  });

  it("opens the notification center from the bell button", async () => {
    await act(async () => root.render(<App />));
    const bell = container.querySelector<HTMLButtonElement>(".notification-button");
    expect(bell).not.toBeNull();
    await act(async () => bell?.click());
    expect(container.textContent).toContain("ЦЕНТР ДЕЙСТВИЙ");
    expect(container.textContent).toContain("Новых событий нет");
  });
});
