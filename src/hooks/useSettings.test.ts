import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSettings } from "@/hooks/useSettings";
import { setAutostart, setCheckInterval, setTrayLanguage } from "@/services/native";
import { loadSettings, saveSetting } from "@/services/repositories/settingsRepository";
import { DEFAULT_SETTINGS, type Settings } from "@/types/settings";

vi.mock("@/services/repositories/settingsRepository", () => ({
  loadSettings: vi.fn(),
  saveSetting: vi.fn(),
}));

vi.mock("@/services/native", () => ({
  setAutostart: vi.fn(),
  setCheckInterval: vi.fn(),
  setTrayLanguage: vi.fn(),
}));

const stored: Settings = {
  language: "pt-BR",
  notificationsEnabled: false,
  notifyOnlyFavorites: true,
  notificationDelayMinutes: 60,
  checkIntervalMinutes: 180,
  preferredPlatforms: ["Netflix", "Crunchyroll"],
  startWithSystem: false,
  autoUpdate: false,
};

describe("useSettings", () => {
  const loadMock = vi.mocked(loadSettings);
  const saveMock = vi.mocked(saveSetting);
  const autostartMock = vi.mocked(setAutostart);
  const intervalMock = vi.mocked(setCheckInterval);
  const trayLanguageMock = vi.mocked(setTrayLanguage);

  beforeEach(() => {
    vi.clearAllMocks();
    loadMock.mockResolvedValue({ ...stored, preferredPlatforms: [...stored.preferredPlatforms] });
    saveMock.mockResolvedValue(undefined);
    autostartMock.mockResolvedValue(undefined);
    intervalMock.mockResolvedValue(undefined);
    trayLanguageMock.mockResolvedValue(undefined);
  });

  it("loads settings and syncs the stored check interval to Rust", async () => {
    const { result } = renderHook(() => useSettings());

    expect(result.current.loading).toBe(true);
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.settings).toEqual(stored);
    expect(result.current.error).toBe(false);
    expect(intervalMock).toHaveBeenCalledWith(180);
    expect(trayLanguageMock).toHaveBeenCalledWith("pt-BR");
  });

  it("marks settings as loading while refreshing to avoid using stale preferences", async () => {
    const { result } = renderHook(() => useSettings());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    let resolveReload: (settings: Settings) => void = () => undefined;
    loadMock.mockReturnValueOnce(
      new Promise<Settings>((resolve) => {
        resolveReload = resolve;
      }),
    );
    let refreshPromise!: Promise<void>;
    act(() => {
      refreshPromise = result.current.refresh();
    });

    expect(result.current.loading).toBe(true);
    await act(async () => {
      resolveReload({ ...stored, preferredPlatforms: ["Crunchyroll"] });
      await refreshPromise;
    });

    expect(result.current.loading).toBe(false);
    expect(result.current.settings.preferredPlatforms).toEqual(["Crunchyroll"]);
  });

  it("persists the selected language and updates the tray", async () => {
    const { result } = renderHook(() => useSettings());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.update({ key: "language", value: "en-US" });
    });

    expect(saveMock).toHaveBeenCalledWith("language", "en-US", expect.any(Number));
    expect(trayLanguageMock).toHaveBeenLastCalledWith("en-US");
    expect(result.current.settings.language).toBe("en-US");
  });

  it("persists notifications, favorite filter and platform changes before updating state", async () => {
    const { result } = renderHook(() => useSettings());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.update({ key: "notificationsEnabled", value: true });
    });
    expect(saveMock).toHaveBeenCalledWith("notificationsEnabled", true, expect.any(Number));
    expect(result.current.settings.notificationsEnabled).toBe(true);

    await act(async () => {
      await result.current.update({ key: "notifyOnlyFavorites", value: false });
    });
    expect(saveMock).toHaveBeenCalledWith("notifyOnlyFavorites", false, expect.any(Number));
    expect(result.current.settings.notifyOnlyFavorites).toBe(false);

    await act(async () => {
      await result.current.update({ key: "notificationDelayMinutes", value: 1440 });
    });
    expect(saveMock).toHaveBeenCalledWith("notificationDelayMinutes", 1440, expect.any(Number));
    expect(result.current.settings.notificationDelayMinutes).toBe(1440);

    await act(async () => {
      await result.current.update({
        key: "preferredPlatforms",
        value: ["Crunchyroll", "Netflix"],
      });
    });
    expect(saveMock).toHaveBeenLastCalledWith(
      "preferredPlatforms",
      ["Crunchyroll", "Netflix"],
      expect.any(Number),
    );
    expect(result.current.settings.preferredPlatforms).toEqual(["Crunchyroll", "Netflix"]);
    expect(result.current.savingKey).toBeNull();
  });

  it("persists the automatic update option", async () => {
    const { result } = renderHook(() => useSettings());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.update({ key: "autoUpdate", value: true });
    });

    expect(saveMock).toHaveBeenCalledWith("autoUpdate", true, expect.any(Number));
    expect(result.current.settings.autoUpdate).toBe(true);
    expect(result.current.savingKey).toBeNull();
  });

  it("saves a new interval and updates the Rust timer", async () => {
    const { result } = renderHook(() => useSettings());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.update({ key: "checkIntervalMinutes", value: 30 });
    });

    expect(saveMock).toHaveBeenCalledWith("checkIntervalMinutes", 30, expect.any(Number));
    expect(intervalMock).toHaveBeenLastCalledWith(30);
    expect(result.current.settings.checkIntervalMinutes).toBe(30);
  });

  it("enables autostart before saving the setting", async () => {
    const { result } = renderHook(() => useSettings());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    await act(async () => {
      await result.current.update({ key: "startWithSystem", value: true });
    });

    expect(autostartMock).toHaveBeenCalledWith(true);
    expect(saveMock).toHaveBeenCalledWith("startWithSystem", true, expect.any(Number));
    expect(result.current.settings.startWithSystem).toBe(true);
    expect(autostartMock.mock.invocationCallOrder[0]).toBeLessThan(
      saveMock.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
    );
  });

  it("rolls autostart back when saving the setting fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { result } = renderHook(() => useSettings());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    saveMock.mockRejectedValueOnce(new Error("db locked"));

    await act(async () => {
      await expect(
        result.current.update({ key: "startWithSystem", value: true }),
      ).rejects.toThrow("db locked");
    });

    expect(autostartMock).toHaveBeenNthCalledWith(1, true);
    expect(autostartMock).toHaveBeenNthCalledWith(2, false);
    expect(result.current.settings.startWithSystem).toBe(false);
    expect(result.current.savingKey).toBeNull();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("keeps previous state and exposes the error when loading fails, then retries", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    loadMock.mockRejectedValueOnce(new Error("db unavailable"));
    const { result } = renderHook(() => useSettings());

    await waitFor(() => {
      expect(result.current.error).toBe(true);
    });
    expect(result.current.settings).toEqual(DEFAULT_SETTINGS);
    expect(errorSpy).toHaveBeenCalled();

    await act(async () => {
      await result.current.retry();
    });
    await waitFor(() => {
      expect(result.current.error).toBe(false);
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.settings).toEqual(stored);
  });

  it("rejects a failed save without changing state", async () => {
    const { result } = renderHook(() => useSettings());
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    saveMock.mockRejectedValueOnce(new Error("disk full"));

    await act(async () => {
      await expect(
        result.current.update({ key: "notificationsEnabled", value: true }),
      ).rejects.toThrow("disk full");
    });

    expect(result.current.settings.notificationsEnabled).toBe(false);
    expect(result.current.savingKey).toBeNull();
  });
});
