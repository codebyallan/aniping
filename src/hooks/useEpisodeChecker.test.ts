import { act, renderHook, waitFor } from "@testing-library/react";
import { listen } from "@tauri-apps/api/event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CHECK_EVENT, useEpisodeChecker } from "@/hooks/useEpisodeChecker";
import { checkForNewEpisodes, type EpisodeCheckResult } from "@/services/episodeChecker";
import { setCheckInterval } from "@/services/native";
import { loadSettings } from "@/services/repositories/settingsRepository";
import { DEFAULT_SETTINGS } from "@/types/settings";

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(),
}));

vi.mock("@/services/episodeChecker", () => ({
  checkForNewEpisodes: vi.fn(),
}));

vi.mock("@/services/native", () => ({
  setCheckInterval: vi.fn(),
}));

vi.mock("@/services/repositories/settingsRepository", () => ({
  loadSettings: vi.fn(),
}));

const EMPTY_RESULT: EpisodeCheckResult = { checked: 0, newEpisodes: 0, notified: 0 };

describe("useEpisodeChecker", () => {
  const listenMock = vi.mocked(listen);
  const checkMock = vi.mocked(checkForNewEpisodes);
  const setIntervalMock = vi.mocked(setCheckInterval);
  const loadSettingsMock = vi.mocked(loadSettings);
  let trigger: (() => void) | undefined;
  const unlistenMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    trigger = undefined;
    checkMock.mockResolvedValue(EMPTY_RESULT);
    setIntervalMock.mockResolvedValue(undefined);
    loadSettingsMock.mockResolvedValue({ ...DEFAULT_SETTINGS, checkIntervalMinutes: 30 });
    listenMock.mockImplementation((_eventName, handler) => {
      trigger = () => {
        handler({ event: CHECK_EVENT, id: 1, payload: null });
      };
      return Promise.resolve(unlistenMock);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("runs an initial check, syncs the interval and listens for Rust events", async () => {
    const onChecked = vi.fn();
    const { unmount } = renderHook(() => useEpisodeChecker({ onChecked }));

    await waitFor(() => {
      expect(checkMock).toHaveBeenCalledTimes(1);
      expect(onChecked).toHaveBeenCalledTimes(1);
      expect(setIntervalMock).toHaveBeenCalledWith(30);
      expect(listenMock).toHaveBeenCalledWith(CHECK_EVENT, expect.any(Function));
    });
    expect(trigger).toBeDefined();

    act(() => {
      trigger?.();
    });
    await waitFor(() => {
      expect(checkMock).toHaveBeenCalledTimes(2);
      expect(onChecked).toHaveBeenCalledTimes(2);
    });

    unmount();
    expect(unlistenMock).toHaveBeenCalledTimes(1);
  });

  it("ignores check events while a check is already running", async () => {
    let finishCheck: ((result: EpisodeCheckResult) => void) | undefined;
    checkMock.mockImplementationOnce(
      () =>
        new Promise<EpisodeCheckResult>((resolve) => {
          finishCheck = resolve;
        }),
    );
    const onChecked = vi.fn();
    renderHook(() => useEpisodeChecker({ onChecked }));

    await waitFor(() => {
      expect(checkMock).toHaveBeenCalledTimes(1);
      expect(trigger).toBeDefined();
    });

    act(() => {
      trigger?.();
    });
    expect(checkMock).toHaveBeenCalledTimes(1);
    expect(onChecked).not.toHaveBeenCalled();

    await act(async () => {
      finishCheck?.(EMPTY_RESULT);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(onChecked).toHaveBeenCalledTimes(1);
    });
  });

  it("logs check failures and does not call onChecked", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    checkMock.mockRejectedValueOnce(new Error("offline"));
    const onChecked = vi.fn();
    renderHook(() => useEpisodeChecker({ onChecked }));

    await waitFor(() => {
      expect(errorSpy).toHaveBeenCalledWith("Episode check failed", expect.any(Error));
    });
    expect(onChecked).not.toHaveBeenCalled();
  });

  it("logs interval sync failures without blocking checks", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    setIntervalMock.mockRejectedValueOnce(new Error("invoke failed"));
    renderHook(() => useEpisodeChecker());

    await waitFor(() => {
      expect(errorSpy).toHaveBeenCalledWith("Failed to sync check interval", expect.any(Error));
      expect(checkMock).toHaveBeenCalledTimes(1);
    });
  });
});
