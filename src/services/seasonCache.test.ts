import { describe, expect, it, vi } from "vitest";

import {
  isSeasonCacheFresh,
  readSeasonCacheEntry,
  SEASON_CACHE_MAX_ENTRIES,
  SEASON_CACHE_STORAGE_KEY,
  SEASON_CACHE_TTL_MS,
  writeSeasonCacheEntry,
  type StorageLike,
} from "@/services/seasonCache";
import { makeAnimeMetadata } from "@/test/fixtures";

function makeMemoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe("seasonCache", () => {
  const HOUR_MS = 60 * 60 * 1000;

  it("keeps TTL in the range of a few hours", () => {
    expect(SEASON_CACHE_TTL_MS).toBeGreaterThanOrEqual(2 * HOUR_MS);
    expect(SEASON_CACHE_TTL_MS).toBeLessThanOrEqual(6 * HOUR_MS);
  });

  it("validates cache freshness strictly", () => {
    const now = 1_800_000_000_000;
    expect(isSeasonCacheFresh(now, now)).toBe(true);
    expect(isSeasonCacheFresh(now - SEASON_CACHE_TTL_MS + 1, now)).toBe(true);
    expect(isSeasonCacheFresh(now - SEASON_CACHE_TTL_MS, now)).toBe(false);
    expect(isSeasonCacheFresh(now + 1, now)).toBe(false);
    expect(isSeasonCacheFresh(Number.NaN, now)).toBe(false);
  });

  it("reads and writes valid entries", () => {
    const storage = makeMemoryStorage();
    const item = makeAnimeMetadata({ id: 101, titleEnglish: "Frieren" });

    writeSeasonCacheEntry(
      "FALL:2026:POPULARITY_DESC:ALL:ALL",
      { items: [item], hasNextPage: true, page: 1, updatedAt: 1_700_000_000_000 },
      storage,
    );

    expect(readSeasonCacheEntry("FALL:2026:POPULARITY_DESC:ALL:ALL", storage)).toEqual({
      items: [item],
      hasNextPage: true,
      page: 1,
      updatedAt: 1_700_000_000_000,
    });
    expect(readSeasonCacheEntry("MISSING", storage)).toBeNull();
  });

  it("skips invalid cached items item by item while keeping valid ones", () => {
    const storage = makeMemoryStorage();
    const valid = makeAnimeMetadata({ id: 101 });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    storage.setItem(
      SEASON_CACHE_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        entries: {
          "FALL:2026:POPULARITY_DESC:ALL:ALL": {
            items: [valid, { id: -5, titleRomaji: "" }, { id: 102, status: "INVALID" }],
            hasNextPage: false,
            page: 1,
            updatedAt: 1_700_000_000_000,
          },
        },
      }),
    );

    const entry = readSeasonCacheEntry("FALL:2026:POPULARITY_DESC:ALL:ALL", storage);
    expect(entry?.items).toEqual([valid]);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it("returns null on corrupted JSON or wrong store version", () => {
    const storage = makeMemoryStorage();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    storage.setItem(SEASON_CACHE_STORAGE_KEY, "{not-json");
    expect(readSeasonCacheEntry("FALL:2026:POPULARITY_DESC:ALL:ALL", storage)).toBeNull();

    storage.setItem(
      SEASON_CACHE_STORAGE_KEY,
      JSON.stringify({ version: 2, entries: {} }),
    );
    expect(readSeasonCacheEntry("FALL:2026:POPULARITY_DESC:ALL:ALL", storage)).toBeNull();
    warn.mockRestore();
  });

  it("evicts the oldest entries when exceeding the cap", () => {
    const storage = makeMemoryStorage();
    for (let index = 1; index <= SEASON_CACHE_MAX_ENTRIES + 3; index += 1) {
      writeSeasonCacheEntry(
        `KEY:${String(index)}`,
        {
          items: [makeAnimeMetadata({ id: index })],
          hasNextPage: false,
          page: 1,
          updatedAt: 1000 + index,
        },
        storage,
      );
    }

    expect(readSeasonCacheEntry("KEY:1", storage)).toBeNull();
    expect(readSeasonCacheEntry("KEY:2", storage)).toBeNull();
    expect(readSeasonCacheEntry("KEY:3", storage)).toBeNull();
    expect(readSeasonCacheEntry("KEY:4", storage)).not.toBeNull();
    expect(readSeasonCacheEntry(`KEY:${String(SEASON_CACHE_MAX_ENTRIES + 3)}`, storage)).not.toBeNull();
  });

  it("handles storage read/write errors gracefully", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const broken: StorageLike = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };

    expect(readSeasonCacheEntry("FALL:2026:POPULARITY_DESC:ALL:ALL", broken)).toBeNull();
    expect(() => {
      writeSeasonCacheEntry(
        "FALL:2026:POPULARITY_DESC:ALL:ALL",
        { items: [], hasNextPage: false, page: 1, updatedAt: 1000 },
        broken,
      );
    }).not.toThrow();
    warn.mockRestore();
  });
});
