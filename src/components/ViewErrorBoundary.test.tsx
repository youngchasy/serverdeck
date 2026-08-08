import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewErrorBoundary } from "./ViewErrorBoundary";

function BrokenView(): never {
  throw new Error("Ошибка тестового раздела");
}

describe("ViewErrorBoundary", () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  it("keeps a recovery interface visible when a view crashes", async () => {
    await act(async () => root.render(
      <ViewErrorBoundary resetKey="terminal:server" onRecover={vi.fn()}>
        <BrokenView />
      </ViewErrorBoundary>
    ));
    expect(container.textContent).toContain("Интерфейс остался доступен");
    expect(container.textContent).toContain("Ошибка тестового раздела");
  });
});
