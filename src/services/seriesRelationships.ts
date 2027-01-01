import { z } from "zod";

import {
  MAX_SERIES_RELATION_DEPTH,
  type AnimeSeriesRelations,
} from "@/lib/seriesGroups";
import type { AnimeMediaRelations } from "@/services/anilist";

export const SERIES_RELATION_CACHE_KEY = "aniping.series-relations.v1";
export const SERIES_RELATION_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_SERIES_RELATION_NODES = 2000;

export interface SeriesRelationStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

const relationEdgeSchema = z.object({
  relationType: z.string().min(1).max(40),
  nodeId: z.number().int().positive(),
  nodeType: z.string().min(1).max(30),
});

const relationCacheEntrySchema = z.object({
  animeId: z.number().int().positive(),
  relations: z.array(relationEdgeSchema).max(200),
  updatedAt: z.number().int().nonnegative(),
});

const relationCacheStoreSchema = z.object({
  version: z.literal(1),
  entries: z.array(z.unknown()).max(MAX_SERIES_RELATION_NODES * 2),
});

interface RelationCacheEntry extends AnimeSeriesRelations {
  updatedAt: number;
}

function defaultStorage(): SeriesRelationStorage | null {
  try {
    return typeof globalThis.localStorage === "undefined" ? null : globalThis.localStorage;
  } catch {
    return null;
  }
}

function readCache(storage: SeriesRelationStorage | null, now: number): Map<number, RelationCacheEntry> {
  if (storage === null) {
    return new Map();
  }

  let raw: string | null;
  try {
    raw = storage.getItem(SERIES_RELATION_CACHE_KEY);
  } catch (cause: unknown) {
    console.warn("Failed to read AniList series relations cache", cause);
    return new Map();
  }
  if (raw === null || raw.length === 0) {
    return new Map();
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    console.warn("Ignoring series relations cache with invalid JSON");
    return new Map();
  }

  const parsedStore = relationCacheStoreSchema.safeParse(json);
  if (!parsedStore.success) {
    console.warn("Ignoring invalid AniList series relations cache");
    return new Map();
  }

  const cache = new Map<number, RelationCacheEntry>();
  for (const rawEntry of parsedStore.data.entries) {
    const entry = relationCacheEntrySchema.safeParse(rawEntry);
    if (!entry.success) {
      console.warn("Skipping invalid cached AniList series relation");
      continue;
    }
    const age = now - entry.data.updatedAt;
    if (age >= 0 && age < SERIES_RELATION_CACHE_TTL_MS) {
      cache.set(entry.data.animeId, entry.data);
    }
  }
  return cache;
}

function writeCache(
  storage: SeriesRelationStorage | null,
  entries: ReadonlyMap<number, RelationCacheEntry>,
): void {
  if (storage === null) {
    return;
  }

  const ordered = [...entries.values()].sort((first, second) => second.updatedAt - first.updatedAt);
  const retained = ordered.slice(0, MAX_SERIES_RELATION_NODES);
  try {
    storage.setItem(
      SERIES_RELATION_CACHE_KEY,
      JSON.stringify({ version: 1, entries: retained }),
    );
  } catch (cause: unknown) {
    console.warn("Failed to write AniList series relations cache", cause);
  }
}

function isStoryContinuation(relation: { relationType: string; nodeType: string }): boolean {
  return (
    relation.nodeType === "ANIME" &&
    (relation.relationType === "PREQUEL" || relation.relationType === "SEQUEL")
  );
}

/** Loads relationship chains in bounded, batched waves and caches validated results. */
export async function loadSeriesRelationships(
  seedIds: readonly number[],
  fetchRelations: (ids: number[]) => Promise<AnimeMediaRelations[]>,
  options: {
    storage?: SeriesRelationStorage | null;
    now?: () => number;
    maxDepth?: number;
    maxNodes?: number;
  } = {},
): Promise<AnimeSeriesRelations[]> {
  const now = options.now ?? Date.now;
  const depthLimit = options.maxDepth ?? MAX_SERIES_RELATION_DEPTH;
  const nodeLimit = options.maxNodes ?? MAX_SERIES_RELATION_NODES;
  if (!Number.isInteger(depthLimit) || depthLimit < 0 || depthLimit > MAX_SERIES_RELATION_DEPTH) {
    throw new RangeError("Series relation depth must be between 0 and the supported maximum");
  }
  if (!Number.isInteger(nodeLimit) || nodeLimit < 1 || nodeLimit > MAX_SERIES_RELATION_NODES) {
    throw new RangeError("Series relation node limit must be within the supported maximum");
  }

  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  const cache = readCache(storage, now());
  const seen = new Set(
    seedIds.filter((id) => Number.isInteger(id) && id > 0 && id <= 2_147_483_647),
  );
  if (seen.size > nodeLimit) {
    throw new RangeError("Series relation seeds exceed the supported node limit");
  }

  let frontier = [...seen];
  for (let depth = 0; depth <= depthLimit && frontier.length > 0; depth += 1) {
    const missingIds = frontier.filter((id) => !cache.has(id));
    const fetchedAt = now();
    for (let offset = 0; offset < missingIds.length; offset += 50) {
      const batch = missingIds.slice(offset, offset + 50);
      const batchIds = new Set(batch);
      const fetched = await fetchRelations(batch);
      for (const media of fetched) {
        if (!batchIds.has(media.animeId)) {
          console.warn("Ignoring unrequested anime in AniList relationship response", {
            animeId: media.animeId,
          });
          continue;
        }
        const parsed = relationCacheEntrySchema.safeParse({
          animeId: media.animeId,
          relations: media.relations,
          updatedAt: fetchedAt,
        });
        if (parsed.success) {
          cache.set(media.animeId, parsed.data);
        } else {
          console.warn("Skipping invalid AniList series relationship result", {
            animeId: media.animeId,
            issues: parsed.error.issues,
          });
        }
      }
    }

    if (depth === depthLimit) {
      break;
    }

    const next = new Set<number>();
    for (const animeId of frontier) {
      const media = cache.get(animeId);
      for (const relation of media?.relations ?? []) {
        if (!isStoryContinuation(relation) || seen.has(relation.nodeId)) {
          continue;
        }
        if (seen.size >= nodeLimit) {
          break;
        }
        seen.add(relation.nodeId);
        next.add(relation.nodeId);
      }
    }
    frontier = [...next];
  }

  writeCache(storage, cache);
  return [...seen].flatMap((animeId) => {
    const entry = cache.get(animeId);
    return entry === undefined ? [] : [{ animeId, relations: entry.relations }];
  });
}
