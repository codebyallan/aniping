import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  cancelUpdateDownload,
  checkForUpdate,
  downloadUpdate,
  getUpdateContext,
  installUpdate,
  isAutostartEnabled,
  notifyEpisode,
  openExternalUrl,
  parseUpdateError,
  setAutostart,
  setCheckInterval,
  setTrayLanguage,
} from "@/services/native";

const invokeMock = vi.hoisted(() => vi.fn());
const channelState = vi.hoisted(() => ({
  handler: null as ((message: unknown) => void) | null,
  instances: 0,
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: invokeMock,
  Channel: class {
    id = 1;

    constructor(onmessage?: (message: unknown) => void) {
      channelState.instances += 1;
      if (onmessage !== undefined) {
        channelState.handler = onmessage;
      }
    }

    set onmessage(handler: (message: unknown) => void) {
      channelState.handler = handler;
    }
  },
}));

describe("native commands", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    invokeMock.mockResolvedValue(undefined);
    channelState.handler = null;
    channelState.instances = 0;
  });

  it("invokes the Rust command with a validated https URL", async () => {
    await openExternalUrl("https://anilist.co/anime/21");

    expect(invokeMock).toHaveBeenCalledWith("open_external_url", { url: "https://anilist.co/anime/21" });
  });

  it("rejects unsafe URLs before invoking the command", async () => {
    await expect(openExternalUrl("http://example.com")).rejects.toThrow();
    await expect(openExternalUrl("javascript:alert(1)")).rejects.toThrow();
    await expect(openExternalUrl("https://user:pass@example.com")).rejects.toThrow();
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("propagates command failures", async () => {
    invokeMock.mockRejectedValueOnce(new Error("Invalid URL: Only https URLs are allowed"));

    await expect(openExternalUrl("https://example.com")).rejects.toThrow("Invalid URL");
  });

  it("sends trimmed notification text to the notify command", async () => {
    await notifyEpisode("  One Piece  ", "  O episódio 12 já está disponível.  ");

    expect(invokeMock).toHaveBeenCalledWith("notify_episode", {
      title: "One Piece",
      body: "O episódio 12 já está disponível.",
    });
  });

  it("rejects empty or oversized notification text", async () => {
    await expect(notifyEpisode("   ", "body")).rejects.toThrow();
    await expect(notifyEpisode("x".repeat(301), "body")).rejects.toThrow();
    await expect(notifyEpisode("Title", "x".repeat(501))).rejects.toThrow();
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("validates the check interval option before syncing it", async () => {
    await setCheckInterval(30);
    expect(invokeMock).toHaveBeenCalledWith("set_check_interval", { minutes: 30 });

    await expect(setCheckInterval(45)).rejects.toThrow();
    await expect(setCheckInterval(1)).rejects.toThrow();
    expect(invokeMock).toHaveBeenCalledTimes(1);
  });

  it("validates and syncs the selected tray language", async () => {
    await setTrayLanguage("pt-BR");
    expect(invokeMock).toHaveBeenCalledWith("set_tray_language", { language: "pt-BR" });

    await expect(setTrayLanguage("fr-FR")).rejects.toThrow();
    expect(invokeMock).toHaveBeenCalledTimes(1);
  });

  it("invokes the autostart commands with validated arguments and result", async () => {
    await setAutostart(true);
    expect(invokeMock).toHaveBeenCalledWith("set_autostart", { enabled: true });

    invokeMock.mockResolvedValueOnce(true);
    await expect(isAutostartEnabled()).resolves.toBe(true);
    expect(invokeMock).toHaveBeenLastCalledWith("is_autostart_enabled");

    invokeMock.mockResolvedValueOnce("yes");
    await expect(isAutostartEnabled()).rejects.toThrow();

    // @ts-expect-error exercise runtime validation with a non-boolean value
    await expect(setAutostart("true")).rejects.toThrow();
    expect(invokeMock).toHaveBeenCalledTimes(3);
  });
});


describe("updater native commands", () => {
  const context = {
    currentVersion: "0.2.1",
    os: "linux",
    arch: "x86_64",
    installKind: "deb",
    canInstall: true,
    releasesUrl: "https://github.com/codebyallan/aniping/releases/latest",
  };
  const check = {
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
  };

  beforeEach(() => {
    invokeMock.mockReset();
    channelState.handler = null;
    channelState.instances = 0;
  });

  it("reads and validates the update context", async () => {
    invokeMock.mockResolvedValueOnce(context);
    await expect(getUpdateContext()).resolves.toEqual(context);
    expect(invokeMock).toHaveBeenCalledWith("get_update_context");

    invokeMock.mockResolvedValueOnce({ ...context, installKind: "snap" });
    await expect(getUpdateContext()).rejects.toThrow();
  });

  it("checks and validates the latest update response", async () => {
    invokeMock.mockResolvedValueOnce(check);
    await expect(checkForUpdate()).resolves.toEqual(check);
    expect(invokeMock).toHaveBeenCalledWith("check_update");

    invokeMock.mockResolvedValueOnce({ ...check, available: "yes" });
    await expect(checkForUpdate()).rejects.toThrow();
  });

  it("streams validated download progress over a Channel", async () => {
    const onProgress = vi.fn();
    const result = {
      version: "0.2.2",
      fileName: "AniPing_0.2.2_amd64.deb",
      size: 4096,
    };
    invokeMock.mockImplementationOnce((_command: string, args?: Record<string, unknown>) => {
      expect(args?.onProgress).toMatchObject({ id: 1 });
      channelState.handler?.({ downloadedBytes: 1024, totalBytes: 4096 });
      channelState.handler?.({ downloadedBytes: -1, totalBytes: 4096 });
      return Promise.resolve(result);
    });

    await expect(downloadUpdate(onProgress)).resolves.toEqual(result);
    expect(channelState.instances).toBe(1);
    expect(onProgress).toHaveBeenCalledTimes(1);
    expect(onProgress).toHaveBeenCalledWith({ downloadedBytes: 1024, totalBytes: 4096 });
    expect(invokeMock).toHaveBeenCalledWith("download_update", expect.anything());
  });

  it("cancels and installs an update with validated arguments", async () => {
    invokeMock.mockResolvedValueOnce(undefined);
    await cancelUpdateDownload();
    expect(invokeMock).toHaveBeenLastCalledWith("cancel_update_download");

    invokeMock.mockResolvedValueOnce({ restarting: true });
    await expect(installUpdate(" 0.2.2 ")).resolves.toEqual({ restarting: true });
    expect(invokeMock).toHaveBeenLastCalledWith("install_update", { version: "0.2.2" });

    await expect(installUpdate("   ")).rejects.toThrow();
    expect(invokeMock).toHaveBeenCalledTimes(2);
  });

  it("converts structured updater errors and rejects malformed ones", () => {
    expect(parseUpdateError({ code: "checksumMismatch", detail: "bad hash" })).toEqual({
      code: "checksumMismatch",
      detail: "bad hash",
    });
    expect(parseUpdateError({ detail: "missing code" })).toEqual({ code: "unknown" });
    expect(parseUpdateError(new Error("boom"))).toEqual({ code: "unknown", detail: "boom" });
    expect(parseUpdateError("plain error")).toEqual({ code: "unknown", detail: "plain error" });
    expect(parseUpdateError(null)).toEqual({ code: "unknown" });
  });
});
