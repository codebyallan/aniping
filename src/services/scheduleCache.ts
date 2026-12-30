import { z } from "zod";

import { scheduleEntrySchema, type ScheduleEntry } from "@/types/schedule";

export const SCHEDULE_CACHE_STORAGE_KEY = "aniping.scheduleCache.v1";
export const SCHEDULE_CACHE_TTL_MS = 4 * 60 * 60 * 1000;
export const SCHEDULE_CACHE_MAX_ENTRIES = 16;

export interface ScheduleStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export interface ScheduleCacheEntry {
  entries: ScheduleEntry[];
  updatedAt: number;
}

const rawCacheEntrySchema = z.object({
  entries: z.array(z.unknown()).max(2000),
  updatedAt: z.number().int().nonnegative(),
});

const rawCacheStoreSchema = z.object({
  version: z.literal(1),
  entries: z.record(z.string().max(4000), z.unknown()),
});

interface ScheduleCacheStore {
  version: 1;
  entries: Record<string, ScheduleCacheEntry>;
}

function defaultStorage(): ScheduleStorageLike | null {
  try {
    return typeof globalThis.localStorage === "undefined" ? null : globalThis.localStorage;
  } catch {
    return null;
  }
}

/** Cache entries are usable for 4 hours from their successful write. */
export function isScheduleCacheFresh(updatedAtMs: number, nowMs: number): boolean {
  if (!Number.isFinite(updatedAtMs) || !Number.isFinite(nowMs)) {
    return false;
  }
  const age = nowMs - updatedAtMs;
  return age >= 0 && age < SCHEDULE_CACHE_TTL_MS;
}

function parseEntry(raw: unknown, key: string): ScheduleCacheEntry | null {
  const envelope = rawCacheEntrySchema.safeParse(raw);
  if (!envelope.success) {
    console.warn("Ignoring invalid schedule cache entry", { key });
    return null;
  }

  const entries: ScheduleEntry[] = [];
  for (const rawItem of envelope.data.entries) {
    const parsed = scheduleEntrySchema.safeParse(rawItem);
    if (parsed.success) {
      entries.push(parsed.data);
    } else {
      console.warn("Skipping invalid cached schedule item", { key });
    }
  }

  return {
    entries,
    updatedAt: envelope.data.updatedAt,
  };
}

function readStore(storage: ScheduleStorageLike | null): ScheduleCacheStore {
  if (storage === null) {
    return { version: 1, entries: {} };
  }

  let raw: string | null;
  try {
    raw = storage.getItem(SCHEDULE_CACHE_STORAGE_KEY);
  } catch (cause: unknown) {
    console.warn("Failed to read schedule cache from storage", cause);
    return { version: 1, entries: {} };
  }

  if (raw === null || raw.length === 0) {
    return { version: 1, entries: {} };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    console.warn("Ignoring schedule cache with invalid JSON");
    return { version: 1, entries: {} };
  }

  const parsedStore = rawCacheStoreSchema.safeParse(parsedJson);
  if (!parsedStore.success) {
    console.warn("Ignoring invalid schedule cache store");
    return { version: 1, entries: {} };
  }

  const entries: Record<string, ScheduleCacheEntry> = {};
  for (const [key, value] of Object.entries(parsedStore.data.entries)) {
    const entry = parseEntry(value, key);
    if (entry !== null) {
      entries[key] = entry;
    }
  }

  return { version: 1, entries };
}

/** Reads a cached schedule week, skipping invalid items instead of throwing. */
export function readScheduleCacheEntry(
  key: string,
  storage: ScheduleStorageLike | null = defaultStorage(),
): ScheduleCacheEntry | null {
  const store = readStore(storage);
  return store.entries[key] ?? null;
}

/** Writes a schedule week entry and evicts the oldest entries beyond the cap. */
export function writeScheduleCacheEntry(
  key: string,
  entry: ScheduleCacheEntry,
  storage: ScheduleStorageLike | null = defaultStorage(),
): void {
  if (storage === null) {
    return;
  }

  const store = readStore(storage);
  const validEntries: ScheduleEntry[] = [];
  for (const item of entry.entries) {
    const parsed = scheduleEntrySchema.safeParse(item);
    if (parsed.success) {
      validEntries.push(parsed.data);
    }
  }

  store.entries[key] = {
    entries: validEntries,
    updatedAt: Math.max(0, Math.trunc(entry.updatedAt)),
  };

  const keys = Object.keys(store.entries);
  if (keys.length > SCHEDULE_CACHE_MAX_ENTRIES) {
    const sorted = keys.sort(
      (a, b) => (store.entries[b]?.updatedAt ?? 0) - (store.entries[a]?.updatedAt ?? 0),
    );
    const keep = new Set(sorted.slice(0, SCHEDULE_CACHE_MAX_ENTRIES));
    const pruned: Record<string, ScheduleCacheEntry> = {};
    for (const entryKey of sorted) {
      if (keep.has(entryKey) && store.entries[entryKey] !== undefined) {
        pruned[entryKey] = store.entries[entryKey];
      }
    }
    store.entries = pruned;
  }

  try {
    storage.setItem(SCHEDULE_CACHE_STORAGE_KEY, JSON.stringify(store));
  } catch (cause: unknown) {
    console.warn("Failed to write schedule cache to storage", cause);
  }
}
