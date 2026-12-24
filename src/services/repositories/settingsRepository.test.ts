import { beforeEach, describe, expect, it, vi } from "vitest";

import { getDb, type SqlExecutor } from "@/services/db";
import { loadSettings, saveSetting } from "@/services/repositories/settingsRepository";
import { DEFAULT_SETTINGS } from "@/types/settings";

vi.mock("@/services/db", () => ({ getDb: vi.fn() }));

function mockExecutor() {
  const select = vi.fn<SqlExecutor["select"]>();
  const execute = vi.fn<SqlExecutor["execute"]>();
  const db: SqlExecutor = { select, execute };
  vi.mocked(getDb).mockResolvedValue(db);
  return { select, execute };
}

describe("settingsRepository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns defaults when nothing is stored", async () => {
    const { select } = mockExecutor();
    select.mockResolvedValueOnce([]);

    await expect(loadSettings()).resolves.toEqual(DEFAULT_SETTINGS);
  });

  it("parses valid rows and falls back per invalid row", async () => {
    const { select } = mockExecutor();
    select.mockResolvedValueOnce([
      { key: "notifications_enabled", value: "false" },
      { key: "check_interval_minutes", value: "45" },
      { key: "preferred_platforms", value: '["Netflix","Crunchyroll"]' },
      { key: "start_with_system", value: "{not-json" },
    ]);

    await expect(loadSettings()).resolves.toEqual({
      language: DEFAULT_SETTINGS.language,
      notificationsEnabled: false,
      notifyOnlyFavorites: DEFAULT_SETTINGS.notifyOnlyFavorites,
      checkIntervalMinutes: DEFAULT_SETTINGS.checkIntervalMinutes,
      preferredPlatforms: ["Netflix", "Crunchyroll"],
      startWithSystem: DEFAULT_SETTINGS.startWithSystem,
    });
  });

  it("loads and saves the favorites-only notification filter", async () => {
    const { select, execute } = mockExecutor();
    select.mockResolvedValueOnce([{ key: "notify_only_favorites", value: "true" }]);
    execute.mockResolvedValueOnce({ rowsAffected: 1 });

    await expect(loadSettings()).resolves.toMatchObject({ notifyOnlyFavorites: true });
    await saveSetting("notifyOnlyFavorites", false, 1_700_000_000);

    expect(execute).toHaveBeenCalledWith(expect.stringContaining("ON CONFLICT (key) DO UPDATE"), [
      "notify_only_favorites",
      "false",
      1_700_000_000,
    ]);
  });

  it("rejects invalid rows returned by the database", async () => {
    const { select } = mockExecutor();
    select.mockResolvedValueOnce([{ key: 42, value: "true" }]);

    await expect(loadSettings()).rejects.toThrow();
  });

  it("saves one setting with JSON encoding and parameterized SQL", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 });

    await saveSetting("preferredPlatforms", ["Netflix", "Crunchyroll"], 1_700_000_000);

    expect(execute).toHaveBeenCalledWith(expect.stringContaining("ON CONFLICT (key) DO UPDATE"), [
      "preferred_platforms",
      '["Netflix","Crunchyroll"]',
      1_700_000_000,
    ]);
  });

  it("loads and saves the selected language", async () => {
    const { select, execute } = mockExecutor();
    select.mockResolvedValueOnce([{ key: "language", value: '"pt-BR"' }]);
    execute.mockResolvedValueOnce({ rowsAffected: 1 });

    await expect(loadSettings()).resolves.toMatchObject({ language: "pt-BR" });
    await saveSetting("language", "pt-BR", 1_700_000_000);

    expect(execute).toHaveBeenCalledWith(expect.stringContaining("ON CONFLICT (key) DO UPDATE"), [
      "language",
      '"pt-BR"',
      1_700_000_000,
    ]);
  });

  it("rejects values outside the settings schema without calling the database", async () => {
    const { execute } = mockExecutor();

    await expect(saveSetting("checkIntervalMinutes", 7, 1_700_000_000)).rejects.toThrow();
    await expect(saveSetting("preferredPlatforms", ["Unknown Site" as "Netflix"], 1_700_000_000)).rejects.toThrow();

    expect(execute).not.toHaveBeenCalled();
  });
});
