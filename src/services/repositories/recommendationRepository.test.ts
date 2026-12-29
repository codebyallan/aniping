import { beforeEach, describe, expect, it, vi } from "vitest";

import { getDb, type SqlExecutor } from "@/services/db";
import {
  dismissRecommendation,
  listDismissedRecommendations,
  readRecommendationCache,
  restoreDismissedRecommendation,
  writeRecommendationCache,
} from "@/services/repositories/recommendationRepository";
import { makeAnimeMetadata } from "@/test/fixtures";
import type { RecommendedAnime } from "@/types/recommendations";

vi.mock("@/services/db", () => ({ getDb: vi.fn() }));

function mockExecutor() {
  const select = vi.fn<SqlExecutor["select"]>();
  const execute = vi.fn<SqlExecutor["execute"]>();
  const db: SqlExecutor = { select, execute };
  vi.mocked(getDb).mockResolvedValue(db);
  return { select, execute };
}

function makeRecommendedAnime(overrides: Partial<RecommendedAnime> = {}): RecommendedAnime {
  return {
    anime: makeAnimeMetadata({
      id: 154587,
      titleRomaji: "Sousou no Frieren",
      titleEnglish: "Frieren: Beyond Journey's End",
    }),
    score: 4.5,
    sources: [{ id: 21, title: "One Piece" }],
    ...overrides,
  };
}

const dismissedRow = {
  anime_id: 154587,
  title_romaji: "Sousou no Frieren",
  title_english: "Frieren: Beyond Journey's End",
  dismissed_at: 1_700_000_000,
};

describe("recommendationRepository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists dismissed recommendations newest first from validated rows", async () => {
    const { select } = mockExecutor();
    select.mockResolvedValueOnce([dismissedRow]);

    await expect(listDismissedRecommendations()).resolves.toEqual([
      {
        animeId: 154587,
        titleRomaji: "Sousou no Frieren",
        titleEnglish: "Frieren: Beyond Journey's End",
        dismissedAt: 1_700_000_000,
      },
    ]);
    const [query] = select.mock.calls[0] ?? [];
    expect(query).toContain("FROM dismissed_recommendations");
    expect(query).toContain("ORDER BY dismissed_at DESC");
  });

  it("dismisses a recommendation with a trimmed title and timestamp", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 });

    await dismissRecommendation(
      {
        animeId: 154587,
        titleRomaji: "  Sousou no Frieren  ",
        titleEnglish: "Frieren: Beyond Journey's End",
      },
      1_700_000_000,
    );

    const [query, values] = execute.mock.calls[0] ?? [];
    expect(query).toContain("INSERT INTO dismissed_recommendations");
    expect(query).toContain("ON CONFLICT (anime_id) DO UPDATE");
    expect(values).toEqual([
      154587,
      "Sousou no Frieren",
      "Frieren: Beyond Journey's End",
      1_700_000_000,
    ]);
  });

  it("rejects invalid dismissal input before touching the database", async () => {
    const { execute } = mockExecutor();

    await expect(
      dismissRecommendation({ animeId: 0, titleRomaji: "Title", titleEnglish: null }, 10),
    ).rejects.toThrow();
    await expect(
      dismissRecommendation({ animeId: 1, titleRomaji: "   ", titleEnglish: null }, 10),
    ).rejects.toThrow();
    await expect(
      dismissRecommendation({ animeId: 1, titleRomaji: "Title", titleEnglish: null }, -1),
    ).rejects.toThrow();
    expect(execute).not.toHaveBeenCalled();
  });

  it("restores a dismissed recommendation", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 });

    await restoreDismissedRecommendation(154587);

    const [query, values] = execute.mock.calls[0] ?? [];
    expect(query).toContain("DELETE FROM dismissed_recommendations WHERE anime_id = $1");
    expect(values).toEqual([154587]);
  });

  it("returns null when the cache is empty", async () => {
    const { select } = mockExecutor();
    select.mockResolvedValueOnce([]);

    await expect(readRecommendationCache()).resolves.toBeNull();
  });

  it("reads a valid cache payload and skips invalid cached items", async () => {
    const valid = makeRecommendedAnime();
    const invalid = { ...makeRecommendedAnime(), score: -1 };
    const { select } = mockExecutor();
    select.mockResolvedValueOnce([
      {
        payload: JSON.stringify({
          version: 1,
          followedSignature: "1:0,2:1",
          items: [valid, invalid],
        }),
        updated_at: 1_700_000_000,
      },
    ]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const entry = await readRecommendationCache();

    expect(entry).toEqual({
      items: [valid],
      followedSignature: "1:0,2:1",
      updatedAt: 1_700_000_000,
    });
    expect(warn).toHaveBeenCalledWith("Skipping invalid cached recommendation item");
  });

  it("ignores a corrupted cache payload instead of failing", async () => {
    const { select } = mockExecutor();
    select.mockResolvedValueOnce([{ payload: "{not-json", updated_at: 10 }]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    await expect(readRecommendationCache()).resolves.toBeNull();

    select.mockResolvedValueOnce([
      { payload: JSON.stringify({ version: 99, followedSignature: "", items: [] }), updated_at: 10 },
    ]);
    await expect(readRecommendationCache()).resolves.toBeNull();
    expect(warn).toHaveBeenCalledWith("Ignoring invalid recommendation cache payload");
  });

  it("writes a validated cache payload", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 });
    const item = makeRecommendedAnime();

    await writeRecommendationCache(
      { version: 1, followedSignature: "21:1", items: [item] },
      1_700_000_000,
    );

    const [query, values] = execute.mock.calls[0] ?? [];
    expect(query).toContain("INSERT INTO recommendation_cache");
    expect(query).toContain("ON CONFLICT (id) DO UPDATE");
    expect(values?.[0]).toBe(JSON.stringify({ version: 1, followedSignature: "21:1", items: [item] }));
    expect(values?.[1]).toBe(1_700_000_000);
  });
});
