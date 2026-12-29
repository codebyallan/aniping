import { z } from "zod";

import { animeMetadataSchema, type AnimeMetadata } from "@/types/domain";

export const SEASON_CACHE_STORAGE_KEY = "aniping.seasonCache.v1";
export const SEASON_CACHE_TTL_MS = 4 * 60 * 60 * 1000;
export const SEASON_CACHE_MAX_ENTRIES = 12;

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export interface SeasonCacheEntry {
  items: AnimeMetadata[];
  hasNextPage: boolean;
  page: number;
  updatedAt: number;
}

const rawCacheEntrySchema = z.object({
  items: z.array(z.unknown()).max(1200),
  hasNextPage: z.boolean(),
  page: z.number().int().min(1).max(50),
  updatedAt: z.number().int().nonnegative(),
});

const rawCacheStoreSchema = z.object({
  version: z.literal(1),
  entries: z.record(z.string().max(120), z.unknown()),
});

interface CacheStore {
  version: 1;
  entries: Record<string, SeasonCacheEntry>;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof globalThis.localStorage === "undefined" ? null : globalThis.localStorage;
  } catch {
    return null;
  }
}

/** Cache entries are usable for 4 hours from their successful write. */
export function isSeasonCacheFresh(updatedAtMs: number, nowMs: number): boolean {
  if (!Number.isFinite(updatedAtMs) || !Number.isFinite(nowMs)) {
    return false;
  }
  const age = nowMs - updatedAtMs;
  return age >= 0 && age < SEASON_CACHE_TTL_MS;
}

function parseEntry(raw: unknown, key: string): SeasonCacheEntry | null {
  const envelope = rawCacheEntrySchema.safeParse(raw);
  if (!envelope.success) {
    console.warn("Ignoring invalid season cache entry", { key });
    return null;
  }

  const items: AnimeMetadata[] = [];
  for (const rawItem of envelope.data.items) {
    const parsed = animeMetadataSchema.safeParse(rawItem);
    if (parsed.success) {
      items.push(parsed.data);
    } else {
      console.warn("Skipping invalid cached season anime item", { key });
    }
  }

  return {
    items,
    hasNextPage: envelope.data.hasNextPage,
    page: envelope.data.page,
    updatedAt: envelope.data.updatedAt,
  };
}

function readStore(storage: StorageLike | null): CacheStore {
  if (storage === null) {
    return { version: 1, entries: {} };
  }

  let raw: string | null;
  try {
    raw = storage.getItem(SEASON_CACHE_STORAGE_KEY);
  } catch (cause: unknown) {
    console.warn("Failed to read season cache from storage", cause);
    return { version: 1, entries: {} };
  }

  if (raw === null || raw.length === 0) {
    return { version: 1, entries: {} };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    console.warn("Ignoring season cache with invalid JSON");
    return { version: 1, entries: {} };
  }

  const parsedStore = rawCacheStoreSchema.safeParse(parsedJson);
  if (!parsedStore.success) {
    console.warn("Ignoring invalid season cache store");
    return { version: 1, entries: {} };
  }

  const entries: Record<string, SeasonCacheEntry> = {};
  for (const [key, value] of Object.entries(parsedStore.data.entries)) {
    const entry = parseEntry(value, key);
    if (entry !== null) {
      entries[key] = entry;
    }
  }

  return { version: 1, entries };
}

/** Reads a cached season query entry, skipping invalid items instead of throwing. */
export function readSeasonCacheEntry(
  key: string,
  storage: StorageLike | null = defaultStorage(),
): SeasonCacheEntry | null {
  const store = readStore(storage);
  return store.entries[key] ?? null;
}

/** Writes a season query entry and evicts the oldest entries beyond the cap. */
export function writeSeasonCacheEntry(
  key: string,
  entry: SeasonCacheEntry,
  storage: StorageLike | null = defaultStorage(),
): void {
  if (storage === null) {
    return;
  }

  const store = readStore(storage);
  const validItems: AnimeMetadata[] = [];
  for (const item of entry.items) {
    const parsed = animeMetadataSchema.safeParse(item);
    if (parsed.success) {
      validItems.push(parsed.data);
    }
  }

  store.entries[key] = {
    items: validItems,
    hasNextPage: entry.hasNextPage,
    page: Math.min(50, Math.max(1, Math.trunc(entry.page))),
    updatedAt: Math.max(0, Math.trunc(entry.updatedAt)),
  };

  const keys = Object.keys(store.entries);
  if (keys.length > SEASON_CACHE_MAX_ENTRIES) {
    const sorted = keys.sort(
      (a, b) => (store.entries[b]?.updatedAt ?? 0) - (store.entries[a]?.updatedAt ?? 0),
    );
    const keep = new Set(sorted.slice(0, SEASON_CACHE_MAX_ENTRIES));
    const pruned: Record<string, SeasonCacheEntry> = {};
    for (const entryKey of sorted) {
      if (keep.has(entryKey) && store.entries[entryKey] !== undefined) {
        pruned[entryKey] = store.entries[entryKey];
      }
    }
    store.entries = pruned;
  }

  try {
    storage.setItem(SEASON_CACHE_STORAGE_KEY, JSON.stringify(store));
  } catch (cause: unknown) {
    console.warn("Failed to write season cache to storage", cause);
  }
}
