import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSettings } from "../data/defaults";
import { SettingsView } from "./SettingsView";

describe("SettingsView navigation", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it("scrolls to the selected settings section", async () => {
    await act(async () => root.render(
      <SettingsView
        settings={defaultSettings}
        servers={[]}
        onSettingsChange={vi.fn()}
        onRemoveServer={vi.fn()}
        onNotify={vi.fn()}
      />
    ));

    const connectionsButton = Array.from(container.querySelectorAll<HTMLButtonElement>(".settings-nav > button"))
      .find((button) => button.textContent?.includes("Подключения"));
    expect(connectionsButton).toBeDefined();
    await act(async () => connectionsButton?.click());
    expect(document.getElementById("settings-connections")?.scrollIntoView).toHaveBeenCalled();
  });
});
