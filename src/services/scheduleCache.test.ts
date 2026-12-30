import { describe, expect, it, vi } from "vitest";

import {
  isScheduleCacheFresh,
  readScheduleCacheEntry,
  SCHEDULE_CACHE_MAX_ENTRIES,
  SCHEDULE_CACHE_STORAGE_KEY,
  SCHEDULE_CACHE_TTL_MS,
  writeScheduleCacheEntry,
  type ScheduleStorageLike,
} from "@/services/scheduleCache";

function makeMemoryStorage(): ScheduleStorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe("scheduleCache", () => {
  const HOUR_MS = 60 * 60 * 1000;

  it("validates cache freshness strictly against TTL", () => {
    const now = 1_800_000_000_000;
    expect(SCHEDULE_CACHE_TTL_MS).toBe(4 * HOUR_MS);
    expect(isScheduleCacheFresh(now, now)).toBe(true);
    expect(isScheduleCacheFresh(now - SCHEDULE_CACHE_TTL_MS + 1, now)).toBe(true);
    expect(isScheduleCacheFresh(now - SCHEDULE_CACHE_TTL_MS, now)).toBe(false);
    expect(isScheduleCacheFresh(now + 1, now)).toBe(false);
    expect(isScheduleCacheFresh(Number.NaN, now)).toBe(false);
  });

  it("reads and writes valid week entries", () => {
    const storage = makeMemoryStorage();
    const entry = {
      entries: [{ animeId: 21, episodeNumber: 1182, airingAt: 1_900_000_000 }],
      updatedAt: 1_700_000_000_000,
    };

    writeScheduleCacheEntry("2026-12-28|21", entry, storage);
    expect(readScheduleCacheEntry("2026-12-28|21", storage)).toEqual(entry);
    expect(readScheduleCacheEntry("2027-01-04|21", storage)).toBeNull();
  });

  it("validates items individually and skips invalid ones without dropping valid entries", () => {
    const storage = makeMemoryStorage();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    storage.setItem(
      SCHEDULE_CACHE_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        entries: {
          "2026-12-28|21,55": {
            entries: [
              { animeId: 21, episodeNumber: 1182, airingAt: 1_900_000_000 },
              { animeId: -1, episodeNumber: 1, airingAt: 1_900_000_000 },
              { animeId: 55, episodeNumber: 0, airingAt: 1_900_000_000 },
              { animeId: 55, episodeNumber: 4, airingAt: "bad" },
              { animeId: 55, episodeNumber: 4, airingAt: 1_900_001_000 },
            ],
            updatedAt: 1_700_000_000_000,
          },
        },
      }),
    );

    const parsed = readScheduleCacheEntry("2026-12-28|21,55", storage);
    expect(parsed?.entries).toEqual([
      { animeId: 21, episodeNumber: 1182, airingAt: 1_900_000_000 },
      { animeId: 55, episodeNumber: 4, airingAt: 1_900_001_000 },
    ]);
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });

  it("ignores corrupted JSON or wrong store version", () => {
    const storage = makeMemoryStorage();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    storage.setItem(SCHEDULE_CACHE_STORAGE_KEY, "{broken");
    expect(readScheduleCacheEntry("2026-12-28|21", storage)).toBeNull();

    storage.setItem(SCHEDULE_CACHE_STORAGE_KEY, JSON.stringify({ version: 2, entries: {} }));
    expect(readScheduleCacheEntry("2026-12-28|21", storage)).toBeNull();
    warn.mockRestore();
  });

  it("evicts the oldest entries beyond the cap", () => {
    const storage = makeMemoryStorage();
    for (let index = 1; index <= SCHEDULE_CACHE_MAX_ENTRIES + 2; index += 1) {
      writeScheduleCacheEntry(
        `KEY:${String(index)}`,
        {
          entries: [{ animeId: index, episodeNumber: 1, airingAt: 1_900_000_000 }],
          updatedAt: 1000 + index,
        },
        storage,
      );
    }

    expect(readScheduleCacheEntry("KEY:1", storage)).toBeNull();
    expect(readScheduleCacheEntry("KEY:2", storage)).toBeNull();
    expect(readScheduleCacheEntry("KEY:3", storage)).not.toBeNull();
  });

  it("handles storage read/write exceptions gracefully", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const broken: ScheduleStorageLike = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };

    expect(readScheduleCacheEntry("2026-12-28|21", broken)).toBeNull();
    expect(() => {
      writeScheduleCacheEntry("2026-12-28|21", { entries: [], updatedAt: 1000 }, broken);
    }).not.toThrow();
    warn.mockRestore();
  });
});
