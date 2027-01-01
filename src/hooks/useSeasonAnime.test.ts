import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSeasonAnime } from "@/hooks/useSeasonAnime";
import type * as AniListModule from "@/services/anilist";
import { AniListError, getAniListClient } from "@/services/anilist";
import {
  SEASON_CACHE_STORAGE_KEY,
  SEASON_CACHE_TTL_MS,
  writeSeasonCacheEntry,
} from "@/services/seasonCache";
import { makeAnimeMetadata } from "@/test/fixtures";

vi.mock("@/services/anilist", async () => {
  const actual = await vi.importActual<typeof AniListModule>("@/services/anilist");
  return {
    ...actual,
    getAniListClient: vi.fn(),
  };
});

const fixedNow = () => new Date("2026-12-29T12:00:00");

const showA = makeAnimeMetadata({
  id: 1,
  titleEnglish: "Show A",
  averageScore: 80,
  nextEpisodeAiringAt: 1_900_000_000,
});
const showB = makeAnimeMetadata({
  id: 2,
  titleEnglish: "Show B",
  averageScore: 92,
  nextEpisodeAiringAt: 1_800_000_000,
});
const showC = makeAnimeMetadata({
  id: 3,
  titleEnglish: "Show C",
  averageScore: 70,
  nextEpisodeAiringAt: null,
});

describe("useSeasonAnime", () => {
  const fetchSeasonMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.localStorage.removeItem(SEASON_CACHE_STORAGE_KEY);
    fetchSeasonMock.mockResolvedValue({
      results: [showA, showB],
      hasNextPage: true,
      page: 1,
    });
    vi.mocked(getAniListClient).mockReturnValue({
      search: vi.fn(),
      fetchByIds: vi.fn(),
      fetchRelationsByIds: vi.fn(),
      fetchRecommendations: vi.fn(),
      fetchSeason: fetchSeasonMock,
      fetchAiringSchedules: vi.fn(),
    });
  });

  it("does not fetch when disabled", () => {
    const { result } = renderHook(() => useSeasonAnime({ enabled: false, now: fixedNow }));

    expect(result.current.loading).toBe(false);
    expect(result.current.items).toEqual([]);
    expect(result.current.currentSeason).toEqual({ season: "FALL", year: 2026 });
    expect(result.current.seasonOptions).toEqual([
      { season: "SUMMER", year: 2026 },
      { season: "FALL", year: 2026 },
      { season: "WINTER", year: 2027 },
    ]);
    expect(fetchSeasonMock).not.toHaveBeenCalled();
  });

  it("uses a fresh cache entry without calling AniList", async () => {
    writeSeasonCacheEntry("FALL:2026:POPULARITY_DESC:ALL:ALL", {
      items: [showA],
      hasNextPage: false,
      page: 1,
      updatedAt: Date.now() - 60_000,
    });

    const { result } = renderHook(() => useSeasonAnime({ enabled: true, now: fixedNow }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.items).toEqual([showA]);
    expect(result.current.usingCache).toBe(false);
    expect(fetchSeasonMock).not.toHaveBeenCalled();
  });

  it("falls back to stale cache when offline and supports manual refresh", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    writeSeasonCacheEntry("FALL:2026:POPULARITY_DESC:ALL:ALL", {
      items: [showA],
      hasNextPage: false,
      page: 1,
      updatedAt: Date.now() - SEASON_CACHE_TTL_MS - 1_000,
    });
    fetchSeasonMock.mockRejectedValueOnce(new AniListError("network", "offline"));

    const { result } = renderHook(() => useSeasonAnime({ enabled: true, now: fixedNow }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.items).toEqual([showA]);
    expect(result.current.usingCache).toBe(true);
    expect(result.current.error).toBe(false);

    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.usingCache).toBe(false);
    expect(result.current.items).toEqual([showA, showB]);
    errorSpy.mockRestore();
  });

  it("refetches when changing season, genre, format, or API sort", async () => {
    const { result } = renderHook(() => useSeasonAnime({ enabled: true, now: fixedNow }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(fetchSeasonMock).toHaveBeenLastCalledWith(
      {
        season: "FALL",
        year: 2026,
        sort: "POPULARITY_DESC",
        genre: null,
        format: null,
      },
      1,
    );

    act(() => {
      result.current.setSelectedSeason({ season: "WINTER", year: 2027 });
    });
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(fetchSeasonMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ season: "WINTER", year: 2027 }),
      1,
    );

    act(() => {
      result.current.setGenre("Action");
      result.current.setFormat("TV");
      result.current.setSort("SCORE_DESC");
    });
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(fetchSeasonMock).toHaveBeenLastCalledWith(
      {
        season: "WINTER",
        year: 2027,
        sort: "SCORE_DESC",
        genre: "Action",
        format: "TV",
      },
      1,
    );

    act(() => {
      result.current.clearFilters();
    });
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(fetchSeasonMock).toHaveBeenLastCalledWith(
      {
        season: "WINTER",
        year: 2027,
        sort: "SCORE_DESC",
        genre: null,
        format: null,
      },
      1,
    );
  });

  it("sorts by next episode client-side without an extra API request", async () => {
    const { result } = renderHook(() => useSeasonAnime({ enabled: true, now: fixedNow }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(fetchSeasonMock).toHaveBeenCalledTimes(1);
    expect(result.current.items.map((item) => item.id)).toEqual([1, 2]);

    act(() => {
      result.current.setSort("NEXT_EPISODE");
    });

    expect(fetchSeasonMock).toHaveBeenCalledTimes(1);
    expect(result.current.items.map((item) => item.id)).toEqual([2, 1]);
  });

  it("paginates with loadMore, deduplicates ids, and recovers from loadMore errors", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { result } = renderHook(() => useSeasonAnime({ enabled: true, now: fixedNow }));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    fetchSeasonMock.mockRejectedValueOnce(new AniListError("network", "offline"));
    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.loadMoreError).toBe(true);
    expect(result.current.items.map((item) => item.id)).toEqual([1, 2]);

    fetchSeasonMock.mockResolvedValueOnce({
      results: [showB, showC],
      hasNextPage: false,
      page: 2,
    });
    await act(async () => {
      await result.current.loadMore();
    });

    expect(fetchSeasonMock).toHaveBeenLastCalledWith(
      {
        season: "FALL",
        year: 2026,
        sort: "POPULARITY_DESC",
        genre: null,
        format: null,
      },
      2,
    );
    expect(result.current.loadMoreError).toBe(false);
    expect(result.current.hasNextPage).toBe(false);
    expect(result.current.items.map((item) => item.id)).toEqual([1, 2, 3]);
    errorSpy.mockRestore();
  });
});
