import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as NativeServices from "@/services/native";
import {
  AUTO_UPDATE_INTERVAL_MS,
  AUTO_UPDATE_STARTUP_DELAY_MS,
  useUpdater,
} from "@/hooks/useUpdater";
import type {
  DownloadProgress,
  DownloadResult,
  UpdateCheck,
  UpdateContext,
} from "@/services/native";

const nativeMocks = vi.hoisted(() => ({
  getUpdateContext: vi.fn(),
  checkForUpdate: vi.fn(),
  downloadUpdate: vi.fn(),
  cancelUpdateDownload: vi.fn(),
  installUpdate: vi.fn(),
}));
const toastMock = vi.hoisted(() => ({ info: vi.fn() }));

vi.mock("sonner", () => ({
  toast: toastMock,
}));

vi.mock("@/services/native", async (importOriginal) => {
  const actual = await importOriginal<typeof NativeServices>();
  return {
    ...actual,
    getUpdateContext: nativeMocks.getUpdateContext,
    checkForUpdate: nativeMocks.checkForUpdate,
    downloadUpdate: nativeMocks.downloadUpdate,
    cancelUpdateDownload: nativeMocks.cancelUpdateDownload,
    installUpdate: nativeMocks.installUpdate,
  };
});

const context: UpdateContext = {
  currentVersion: "0.2.1",
  os: "linux",
  arch: "x86_64",
  installKind: "deb",
  canInstall: true,
  releasesUrl: "https://github.com/codebyallan/aniping/releases/latest",
};

function makeCheck(overrides: Partial<UpdateCheck> = {}): UpdateCheck {
  return {
    currentVersion: "0.2.1",
    latestVersion: "0.2.2",
    available: true,
    notes: "Changes",
    releaseUrl: "https://github.com/codebyallan/aniping/releases/tag/v0.2.2",
    asset: {
      name: "AniPing_0.2.2_amd64.deb",
      size: 4096,
      sha256: "a".repeat(64),
    },
    canInstall: true,
    downloadedVersion: null,
    ...overrides,
  };
}

async function flushPromises(): Promise<void> {
  await act(async () => {
    for (let index = 0; index < 10; index += 1) {
      await Promise.resolve();
    }
  });
}

describe("useUpdater", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    nativeMocks.getUpdateContext.mockResolvedValue(context);
    nativeMocks.checkForUpdate.mockResolvedValue(makeCheck({ available: false, asset: null }));
    nativeMocks.downloadUpdate.mockResolvedValue({
      version: "0.2.2",
      fileName: "AniPing_0.2.2_amd64.deb",
      size: 4096,
    });
    nativeMocks.cancelUpdateDownload.mockResolvedValue(undefined);
    nativeMocks.installUpdate.mockResolvedValue({ restarting: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("loads the app version and installation context and retries errors", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    nativeMocks.getUpdateContext.mockRejectedValueOnce(new Error("ipc unavailable"));
    const { result } = renderHook(() =>
      useUpdater({ autoUpdateEnabled: false, settingsReady: true }),
    );
    await flushPromises();

    expect(result.current.context).toBeNull();
    expect(result.current.contextError).toBe(true);
    expect(result.current.contextLoading).toBe(false);

    await act(async () => {
      await result.current.loadContext();
    });
    expect(result.current.context).toEqual(context);
    expect(result.current.contextError).toBe(false);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("checks manually and reports available and up-to-date states", async () => {
    nativeMocks.checkForUpdate.mockResolvedValueOnce(makeCheck());
    const { result } = renderHook(() =>
      useUpdater({ autoUpdateEnabled: false, settingsReady: true }),
    );
    await flushPromises();

    await act(async () => {
      await result.current.checkNow();
    });

    expect(nativeMocks.checkForUpdate).toHaveBeenCalledTimes(1);
    expect(result.current.phase).toBe("available");
    expect(result.current.check?.latestVersion).toBe("0.2.2");
    expect(result.current.hasUpdate).toBe(true);
    expect(result.current.lastCheckedAt).toEqual(expect.any(Number));
    expect(window.localStorage.getItem("aniping:update-last-check")).toBe(
      String(result.current.lastCheckedAt),
    );
    expect(toastMock.info).toHaveBeenCalledWith(
      "AniPing 0.2.2 is available.",
    );

    await act(async () => {
      await result.current.checkNow();
    });
    expect(toastMock.info).toHaveBeenCalledTimes(1);

    nativeMocks.checkForUpdate.mockResolvedValueOnce(
      makeCheck({ latestVersion: "0.2.1", available: false, asset: null }),
    );
    await act(async () => {
      await result.current.checkNow();
    });
    expect(result.current.phase).toBe("upToDate");
    expect(result.current.hasUpdate).toBe(false);
  });

  it("stores stable error codes when checking fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    nativeMocks.checkForUpdate.mockRejectedValueOnce({ code: "networkUnavailable" });
    const { result } = renderHook(() =>
      useUpdater({ autoUpdateEnabled: false, settingsReady: true }),
    );
    await flushPromises();

    await act(async () => {
      await result.current.checkNow();
    });

    expect(result.current.phase).toBe("error");
    expect(result.current.error).toEqual({ code: "networkUnavailable" });
    expect(result.current.lastCheckedAt).toBeNull();
    expect(errorSpy).toHaveBeenCalled();
  });

  it("marks an already downloaded version as ready on check", async () => {
    nativeMocks.checkForUpdate.mockResolvedValueOnce(
      makeCheck({ downloadedVersion: "0.2.2" }),
    );
    const { result } = renderHook(() =>
      useUpdater({ autoUpdateEnabled: false, settingsReady: true }),
    );
    await flushPromises();

    await act(async () => {
      await result.current.checkNow();
    });

    expect(result.current.phase).toBe("ready");
  });

  it("downloads with progress and installs the downloaded version", async () => {
    nativeMocks.checkForUpdate.mockResolvedValueOnce(makeCheck());
    nativeMocks.downloadUpdate.mockImplementationOnce(
      (onProgress: (progress: DownloadProgress) => void) => {
        onProgress({ downloadedBytes: 1024, totalBytes: 4096 });
        return Promise.resolve({
          version: "0.2.2",
          fileName: "AniPing_0.2.2_amd64.deb",
          size: 4096,
        } satisfies DownloadResult);
      },
    );
    const { result } = renderHook(() =>
      useUpdater({ autoUpdateEnabled: false, settingsReady: true }),
    );
    await flushPromises();
    await act(async () => {
      await result.current.checkNow();
    });

    await act(async () => {
      await result.current.download();
    });

    expect(nativeMocks.downloadUpdate).toHaveBeenCalledTimes(1);
    expect(result.current.phase).toBe("ready");
    expect(result.current.progress).toEqual({ downloadedBytes: 4096, totalBytes: 4096 });
    expect(result.current.check?.downloadedVersion).toBe("0.2.2");

    await act(async () => {
      await result.current.install();
    });

    expect(nativeMocks.installUpdate).toHaveBeenCalledWith("0.2.2");
    expect(result.current.phase).toBe("installing");
  });

  it("cancels a running download without surfacing an error", async () => {
    let progressHandler: ((progress: DownloadProgress) => void) | null = null;
    let rejectDownload: (cause: unknown) => void = () => undefined;
    nativeMocks.checkForUpdate.mockResolvedValueOnce(makeCheck());
    nativeMocks.downloadUpdate.mockImplementationOnce(
      (onProgress: (progress: DownloadProgress) => void) =>
        new Promise<DownloadResult>((_resolve, reject) => {
          progressHandler = onProgress;
          rejectDownload = reject;
        }),
    );
    const { result } = renderHook(() =>
      useUpdater({ autoUpdateEnabled: false, settingsReady: true }),
    );
    await flushPromises();
    await act(async () => {
      await result.current.checkNow();
    });

    let downloadPromise = Promise.resolve();
    act(() => {
      downloadPromise = result.current.download();
    });
    expect(result.current.phase).toBe("downloading");
    act(() => {
      progressHandler?.({ downloadedBytes: 512, totalBytes: 4096 });
    });
    expect(result.current.progress).toEqual({ downloadedBytes: 512, totalBytes: 4096 });

    await act(async () => {
      await result.current.cancelDownload();
    });
    expect(nativeMocks.cancelUpdateDownload).toHaveBeenCalledTimes(1);

    await act(async () => {
      rejectDownload({ code: "downloadCancelled" });
      await downloadPromise;
    });

    expect(result.current.phase).toBe("available");
    expect(result.current.progress).toBeNull();
    expect(result.current.error).toBeNull();
  });

  it("surfaces download and install failures and allows retrying", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    nativeMocks.checkForUpdate.mockResolvedValueOnce(makeCheck());
    nativeMocks.downloadUpdate.mockRejectedValueOnce({ code: "checksumMismatch" });
    nativeMocks.installUpdate.mockRejectedValueOnce({ code: "permissionDenied" });
    const { result } = renderHook(() =>
      useUpdater({ autoUpdateEnabled: false, settingsReady: true }),
    );
    await flushPromises();
    await act(async () => {
      await result.current.checkNow();
    });

    await act(async () => {
      await result.current.download();
    });
    expect(result.current.phase).toBe("error");
    expect(result.current.error).toEqual({ code: "checksumMismatch" });

    await act(async () => {
      await result.current.download();
    });
    expect(result.current.phase).toBe("ready");

    await act(async () => {
      await result.current.install();
    });
    expect(result.current.phase).toBe("error");
    expect(result.current.error).toEqual({ code: "permissionDenied" });
    expect(errorSpy).toHaveBeenCalled();
  });

  it("clears a corrupted or missing downloaded update so it can be downloaded again", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    nativeMocks.checkForUpdate.mockResolvedValueOnce(
      makeCheck({ downloadedVersion: "0.2.2" }),
    );
    nativeMocks.installUpdate.mockRejectedValueOnce({ code: "checksumMismatch" });
    const { result } = renderHook(() =>
      useUpdater({ autoUpdateEnabled: false, settingsReady: true }),
    );
    await flushPromises();
    await act(async () => {
      await result.current.checkNow();
    });
    expect(result.current.phase).toBe("ready");

    await act(async () => {
      await result.current.install();
    });
    expect(result.current.phase).toBe("error");
    expect(result.current.error).toEqual({ code: "checksumMismatch" });
    expect(result.current.check?.downloadedVersion).toBeNull();

    await act(async () => {
      await result.current.download();
    });
    expect(nativeMocks.downloadUpdate).toHaveBeenCalledTimes(1);
    expect(result.current.phase).toBe("ready");
    expect(errorSpy).toHaveBeenCalled();
  });

  it("runs startup auto-checks after the delay and downloads in the background", async () => {
    vi.useFakeTimers();
    nativeMocks.checkForUpdate.mockResolvedValueOnce(makeCheck());
    const { result } = renderHook(() =>
      useUpdater({ autoUpdateEnabled: true, settingsReady: true }),
    );
    await flushPromises();

    expect(nativeMocks.checkForUpdate).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(AUTO_UPDATE_STARTUP_DELAY_MS);
    });
    await flushPromises();

    expect(nativeMocks.checkForUpdate).toHaveBeenCalledTimes(1);
    expect(nativeMocks.downloadUpdate).toHaveBeenCalledTimes(1);
    expect(result.current.phase).toBe("ready");
    expect(toastMock.info).toHaveBeenCalledTimes(1);
  });

  it("checks at most once every 24 hours at startup", async () => {
    vi.useFakeTimers();
    window.localStorage.setItem("aniping:update-last-check", String(Date.now()));
    const { result } = renderHook(() =>
      useUpdater({ autoUpdateEnabled: true, settingsReady: true }),
    );
    await flushPromises();

    act(() => {
      vi.advanceTimersByTime(AUTO_UPDATE_STARTUP_DELAY_MS);
    });
    await flushPromises();
    expect(nativeMocks.checkForUpdate).not.toHaveBeenCalled();

    window.localStorage.setItem(
      "aniping:update-last-check",
      String(Date.now() - AUTO_UPDATE_INTERVAL_MS - 1),
    );
    const stale = renderHook(() =>
      useUpdater({ autoUpdateEnabled: true, settingsReady: true }),
    );
    await flushPromises();
    act(() => {
      vi.advanceTimersByTime(AUTO_UPDATE_STARTUP_DELAY_MS);
    });
    await flushPromises();

    expect(nativeMocks.checkForUpdate).toHaveBeenCalledTimes(1);
    expect(result.current.lastCheckedAt).not.toBeNull();
    expect(stale.result.current.lastCheckedAt).not.toBeNull();
  });

  it("does not check before settings are ready and checks when auto updates are enabled", async () => {
    vi.useFakeTimers();
    window.localStorage.setItem("aniping:update-last-check", String(Date.now()));
    const { rerender } = renderHook(
      ({ autoUpdateEnabled, settingsReady }) =>
        useUpdater({ autoUpdateEnabled, settingsReady }),
      { initialProps: { autoUpdateEnabled: true, settingsReady: false } },
    );
    await flushPromises();
    act(() => {
      vi.advanceTimersByTime(AUTO_UPDATE_STARTUP_DELAY_MS);
    });
    await flushPromises();
    expect(nativeMocks.checkForUpdate).not.toHaveBeenCalled();

    rerender({ autoUpdateEnabled: false, settingsReady: true });
    await flushPromises();
    rerender({ autoUpdateEnabled: true, settingsReady: true });
    act(() => {
      vi.advanceTimersByTime(AUTO_UPDATE_STARTUP_DELAY_MS);
    });
    await flushPromises();

    expect(nativeMocks.checkForUpdate).toHaveBeenCalledTimes(1);
  });
});
