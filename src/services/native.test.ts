import { beforeEach, describe, expect, it, vi } from "vitest";

import { openExternalUrl } from "@/services/native";

const invokeMock = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({
  invoke: invokeMock,
}));

describe("openExternalUrl", () => {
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
});
