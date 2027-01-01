import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useRecommendations } from "@/hooks/useRecommendations";
import type * as AniListModule from "@/services/anilist";
import { AniListError, getAniListClient } from "@/services/anilist";
import { RECOMMENDATION_CACHE_TTL_MS } from "@/services/recommendationCache";
import { recommendationFollowedSignature } from "@/services/recommendationScoring";
import {
  readRecommendationCache,
  writeRecommendationCache,
} from "@/services/repositories/recommendationRepository";
import { makeAnime, makeAnimeMetadata } from "@/test/fixtures";
import type { RecommendedAnime } from "@/types/recommendations";

vi.mock("@/services/anilist", async () => {
  const actual = await vi.importActual<typeof AniListModule>("@/services/anilist");
  return {
    ...actual,
    getAniListClient: vi.fn(),
  };
});

vi.mock("@/services/repositories/recommendationRepository", () => ({
  readRecommendationCache: vi.fn(),
  writeRecommendationCache: vi.fn(),
}));

const followedAnime = makeAnime({ id: 21, titleRomaji: "ONE PIECE", titleEnglish: "One Piece" });

const cachedRecommendation: RecommendedAnime = {
  anime: makeAnimeMetadata({
    id: 154587,
    titleRomaji: "Sousou no Frieren",
    titleEnglish: "Frieren: Beyond Journey's End",
  }),
  score: 3.5,
  sources: [{ id: 21, title: "One Piece" }],
};

describe("useRecommendations", () => {
  const fetchRecommendationsMock = vi.fn();
  const readCacheMock = vi.mocked(readRecommendationCache);
  const writeCacheMock = vi.mocked(writeRecommendationCache);

  beforeEach(() => {
    vi.clearAllMocks();
    readCacheMock.mockResolvedValue(null);
    writeCacheMock.mockResolvedValue(undefined);
    fetchRecommendationsMock.mockResolvedValue([
      {
        sourceId: 21,
        recommendations: [
          {
            rating: 40,
            candidate: {
              anime: cachedRecommendation.anime,
              isAdult: false,
              relations: [],
            },
          },
        ],
      },
    ]);
    vi.mocked(getAniListClient).mockReturnValue({
      search: vi.fn(),
      fetchByIds: vi.fn(),
      fetchRelationsByIds: vi.fn(),
      fetchRecommendations: fetchRecommendationsMock,
      fetchSeason: vi.fn(),
      fetchAiringSchedules: vi.fn(),
    });
  });

  it("returns empty state without touching cache or network when nothing is followed", () => {
    const { result } = renderHook(() => useRecommendations({ following: [] }));

    expect(result.current.loading).toBe(false);
    expect(result.current.recommendations).toEqual([]);
    expect(result.current.error).toBe(false);
    expect(readCacheMock).not.toHaveBeenCalled();
    expect(fetchRecommendationsMock).not.toHaveBeenCalled();
  });

  it("uses a fresh cache entry without calling AniList", async () => {
    const signature = recommendationFollowedSignature([followedAnime]);
    readCacheMock.mockResolvedValueOnce({
      items: [cachedRecommendation],
      followedSignature: signature,
      updatedAt: Date.now() - 60_000,
    });

    const { result } = renderHook(() => useRecommendations({ following: [followedAnime] }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.recommendations).toEqual([cachedRecommendation]);
    expect(result.current.usingCache).toBe(false);
    expect(fetchRecommendationsMock).not.toHaveBeenCalled();
  });

  it("fetches from AniList when cache is stale and writes the new cache", async () => {
    const signature = recommendationFollowedSignature([followedAnime]);
    readCacheMock.mockResolvedValueOnce({
      items: [],
      followedSignature: signature,
      updatedAt: Date.now() - RECOMMENDATION_CACHE_TTL_MS - 1,
    });

    const { result } = renderHook(() => useRecommendations({ following: [followedAnime] }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(fetchRecommendationsMock).toHaveBeenCalledWith([21]);
    expect(result.current.recommendations[0]?.anime.id).toBe(154587);
    expect(writeCacheMock).toHaveBeenCalledWith(
      expect.objectContaining({
        version: 1,
        followedSignature: signature,
      }),
      expect.any(Number),
    );
  });

  it("falls back to cached recommendations when rate limited or offline", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const signature = recommendationFollowedSignature([followedAnime]);
    readCacheMock.mockResolvedValueOnce({
      items: [cachedRecommendation],
      followedSignature: signature,
      updatedAt: Date.now() - RECOMMENDATION_CACHE_TTL_MS - 10_000,
    });
    fetchRecommendationsMock.mockRejectedValueOnce(
      new AniListError("rate-limit", "AniList rate limit exceeded"),
    );

    const { result } = renderHook(() => useRecommendations({ following: [followedAnime] }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.recommendations).toEqual([cachedRecommendation]);
    expect(result.current.usingCache).toBe(true);
    expect(result.current.error).toBe(false);
    errorSpy.mockRestore();
  });

  it("reports an error when offline without cached results and supports manual refresh", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    fetchRecommendationsMock.mockRejectedValueOnce(new AniListError("network", "offline"));

    const { result } = renderHook(() => useRecommendations({ following: [followedAnime] }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBe(true);
    });
    expect(result.current.recommendations).toEqual([]);

    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.error).toBe(false);
    expect(result.current.recommendations[0]?.anime.id).toBe(154587);
    errorSpy.mockRestore();
  });

  it("uses completed anime as sources, excludes completed candidates, and keys cache by completion", async () => {
    const completedAnime = makeAnime({
      id: 21,
      titleRomaji: "ONE PIECE",
      titleEnglish: "One Piece",
      completedAt: 1_700_000_000,
      completionSource: "auto",
    });
    const completedSignature = recommendationFollowedSignature([
      { ...completedAnime, isCompleted: true },
    ]);
    readCacheMock.mockResolvedValueOnce({
      items: [cachedRecommendation],
      followedSignature: recommendationFollowedSignature([followedAnime]),
      updatedAt: Date.now(),
    });
    fetchRecommendationsMock.mockResolvedValueOnce([
      {
        sourceId: 21,
        recommendations: [
          {
            rating: 40,
            candidate: {
              anime: makeAnimeMetadata({ id: 21, titleRomaji: "ONE PIECE" }),
              isAdult: false,
              relations: [],
            },
          },
          {
            rating: 40,
            candidate: {
              anime: cachedRecommendation.anime,
              isAdult: false,
              relations: [],
            },
          },
        ],
      },
    ]);

    const { result } = renderHook(() =>
      useRecommendations({ following: [], completed: [completedAnime] }),
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(fetchRecommendationsMock).toHaveBeenCalledWith([21]);
    expect(result.current.recommendations.map((item) => item.anime.id)).toEqual([154587]);
    expect(writeCacheMock).toHaveBeenCalledWith(
      expect.objectContaining({ followedSignature: completedSignature }),
      expect.any(Number),
    );
  });

  it("returns no recommendations when only completed anime exist and cache is unavailable", async () => {
    const completedAnime = makeAnime({
      id: 21,
      completedAt: 1_700_000_000,
      completionSource: "manual",
    });

    const { result } = renderHook(() =>
      useRecommendations({ following: [], completed: [completedAnime] }),
    );

    expect(result.current.loading).toBe(true);
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(fetchRecommendationsMock).toHaveBeenCalledWith([21]);
  });
});
