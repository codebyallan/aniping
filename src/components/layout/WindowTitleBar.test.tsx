import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { WindowTitleBar } from "@/components/layout/WindowTitleBar";
import { setLanguage, ui } from "@/i18n";
import { useWindowControls } from "@/hooks/useWindowControls";

interface ResizeEvent {
  event: string;
  id: number;
  windowLabel: string;
  payload: { width: number; height: number };
}
type ResizeHandler = (event: ResizeEvent) => void;

const windowMocks = vi.hoisted(() => ({
  isMaximized: vi.fn<() => Promise<boolean>>(),
  onResized: vi.fn<(handler: ResizeHandler) => Promise<() => void>>(),
  minimize: vi.fn<() => Promise<void>>(),
  toggleMaximize: vi.fn<() => Promise<void>>(),
  close: vi.fn<() => Promise<void>>(),
  startDragging: vi.fn<() => Promise<void>>(),
  resizeHandler: undefined as ResizeHandler | undefined,
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => windowMocks,
}));

function ConnectedWindowTitleBar() {
  const controls = useWindowControls();
  return (
    <WindowTitleBar
      title="AniPing"
      isMaximized={controls.isMaximized}
      onMinimize={controls.minimize}
      onToggleMaximize={controls.toggleMaximize}
      onClose={controls.close}
      onStartDragging={controls.startDragging}
    />
  );
}

describe("WindowTitleBar", () => {
  beforeEach(() => {
    windowMocks.isMaximized.mockReset().mockResolvedValue(false);
    windowMocks.onResized.mockReset().mockImplementation((handler) => {
      windowMocks.resizeHandler = handler;
      return Promise.resolve(vi.fn());
    });
    windowMocks.minimize.mockReset().mockResolvedValue(undefined);
    windowMocks.toggleMaximize.mockReset().mockResolvedValue(undefined);
    windowMocks.close.mockReset().mockResolvedValue(undefined);
    windowMocks.startDragging.mockReset().mockResolvedValue(undefined);
    windowMocks.resizeHandler = undefined;
  });

  it("calls the corresponding native action for each window control", async () => {
    const user = userEvent.setup();
    render(<ConnectedWindowTitleBar />);

    await user.click(screen.getByRole("button", { name: "Minimize" }));
    await user.click(screen.getByRole("button", { name: "Maximize" }));
    await user.click(screen.getByRole("button", { name: "Close" }));

    expect(windowMocks.minimize).toHaveBeenCalledOnce();
    expect(windowMocks.toggleMaximize).toHaveBeenCalledOnce();
    expect(windowMocks.close).toHaveBeenCalledOnce();
  });

  it("updates the maximize control after its action and external window resizing", async () => {
    const user = userEvent.setup();
    let maximized = false;
    windowMocks.isMaximized.mockImplementation(() => Promise.resolve(maximized));
    windowMocks.toggleMaximize.mockImplementation(() => {
      maximized = !maximized;
      return Promise.resolve();
    });
    render(<ConnectedWindowTitleBar />);

    const maximizeButton = await screen.findByRole("button", { name: "Maximize" });
    await user.click(maximizeButton);
    expect(await screen.findByRole("button", { name: "Restore" })).toBeInTheDocument();

    maximized = false;
    await act(() => {
      windowMocks.resizeHandler?.({
        event: "tauri://resize",
        id: 1,
        windowLabel: "main",
        payload: { width: 1200, height: 780 },
      });
      return Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Maximize" })).toBeInTheDocument();
    });
  });

  it("updates accessible labels when the app language changes", () => {
    render(<ConnectedWindowTitleBar />);

    act(() => {
      setLanguage("pt-BR");
    });

    expect(screen.getByRole("button", { name: ui.windowControls.minimize })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.windowControls.maximize })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.windowControls.close })).toBeInTheDocument();
  });
});
