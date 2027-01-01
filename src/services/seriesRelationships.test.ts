import { describe, expect, it, vi } from "vitest";

import {
  loadSeriesRelationships,
  SERIES_RELATION_CACHE_KEY,
  type SeriesRelationStorage,
} from "@/services/seriesRelationships";
import type { AnimeMediaRelations } from "@/services/anilist";

function makeStorage(): SeriesRelationStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

describe("loadSeriesRelationships", () => {
  it("follows gaps in a chain, terminates a cycle, and reuses the cache", async () => {
    const storage = makeStorage();
    const fetchRelations = vi.fn<(ids: number[]) => Promise<AnimeMediaRelations[]>>((ids) =>
      Promise.resolve(
        ids.map((animeId) => ({
          animeId,
          relations:
            animeId === 10
              ? [{ relationType: "SEQUEL", nodeId: 11, nodeType: "ANIME" }]
              : animeId === 11
                ? [{ relationType: "SEQUEL", nodeId: 12, nodeType: "ANIME" }]
                : [{ relationType: "PREQUEL", nodeId: 10, nodeType: "ANIME" }],
        })),
      ),
    );

    const first = await loadSeriesRelationships([10], fetchRelations, { storage, now: () => 1_000 });
    expect(first.map((media) => media.animeId)).toEqual([10, 11, 12]);
    expect(fetchRelations.mock.calls.map(([ids]) => ids)).toEqual([[10], [11], [12]]);
    expect(storage.getItem(SERIES_RELATION_CACHE_KEY)).not.toBeNull();

    fetchRelations.mockClear();
    await loadSeriesRelationships([10], fetchRelations, { storage, now: () => 2_000 });
    expect(fetchRelations).not.toHaveBeenCalled();
  });

  it("batches relationship requests in groups of at most 50 ids", async () => {
    const ids = Array.from({ length: 60 }, (_value, index) => index + 1);
    const fetchRelations = vi.fn<(batch: number[]) => Promise<AnimeMediaRelations[]>>((batch) =>
      Promise.resolve(batch.map((animeId) => ({ animeId, relations: [] }))),
    );

    await loadSeriesRelationships(ids, fetchRelations, { storage: null, now: () => 1_000 });

    expect(fetchRelations.mock.calls.map(([batch]) => batch.length)).toEqual([50, 10]);
  });

  it("caps traversal depth and validates the configured bound", async () => {
    const fetchRelations = vi.fn<(ids: number[]) => Promise<AnimeMediaRelations[]>>((ids) =>
      Promise.resolve(
        ids.map((animeId) => ({
          animeId,
          relations: [{ relationType: "SEQUEL", nodeId: animeId + 1, nodeType: "ANIME" }],
        })),
      ),
    );

    await loadSeriesRelationships([1], fetchRelations, { storage: null, now: () => 1_000, maxDepth: 2 });
    expect(fetchRelations.mock.calls.flatMap(([ids]) => ids)).toEqual([1, 2, 3]);
    await expect(
      loadSeriesRelationships([1], fetchRelations, { storage: null, maxDepth: 9 }),
    ).rejects.toThrow(RangeError);
  });
});
