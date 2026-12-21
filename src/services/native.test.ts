import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  isAutostartEnabled,
  notifyEpisode,
  openExternalUrl,
  setAutostart,
  setCheckInterval,
  setTrayLanguage,
} from "@/services/native";

const invokeMock = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({
  invoke: invokeMock,
}));

describe("native commands", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    invokeMock.mockResolvedValue(undefined);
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
