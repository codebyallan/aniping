import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSeriesGroups } from "@/hooks/useSeriesGroups";
import { getAniListClient, type AniListClient } from "@/services/anilist";
import {
  listSeriesGroups,
  replaceAutomaticSeriesGroups,
  replaceSeriesGroups,
  type StoredSeriesGroup,
} from "@/services/repositories/seriesGroupRepository";
import { makeAnime } from "@/test/fixtures";

vi.mock("@/services/anilist", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("@/services/anilist");
  return { ...actual, getAniListClient: vi.fn() };
});

vi.mock("@/services/repositories/seriesGroupRepository", () => ({
  listSeriesGroups: vi.fn(),
  replaceAutomaticSeriesGroups: vi.fn(),
  replaceSeriesGroups: vi.fn(),
}));

function setOnline(online: boolean): void {
  Object.defineProperty(window.navigator, "onLine", { configurable: true, value: online });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
}

function makeClient(relations: AniListClient["fetchRelationsByIds"]): AniListClient {
  return {
    search: vi.fn(),
    fetchByIds: vi.fn(),
    fetchRelationsByIds: relations,
    fetchRecommendations: vi.fn(),
    fetchSeason: vi.fn(),
    fetchAiringSchedules: vi.fn(),
  };
}

describe("useSeriesGroups", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    setOnline(true);
    vi.mocked(listSeriesGroups).mockResolvedValue([]);
    vi.mocked(replaceAutomaticSeriesGroups).mockResolvedValue(undefined);
    vi.mocked(replaceSeriesGroups).mockResolvedValue(undefined);
  });

  it("reconciles completed and active seasons using AniList relations", async () => {
    const fetchRelations = vi.fn<AniListClient["fetchRelationsByIds"]>().mockResolvedValue([
      {
        animeId: 21,
        relations: [{ relationType: "SEQUEL", nodeId: 22, nodeType: "ANIME" }],
      },
      { animeId: 22, relations: [] },
    ]);
    vi.mocked(getAniListClient).mockReturnValue(makeClient(fetchRelations));
    const saved: StoredSeriesGroup = {
      id: "auto:21",
      name: "One Piece",
      groupingMode: "automatic",
      animeIds: [21, 22],
    };
    vi.mocked(listSeriesGroups).mockResolvedValueOnce([]).mockResolvedValueOnce([saved]);
    const following = [makeAnime({ id: 21 })];
    const completed = [makeAnime({ id: 22, completedAt: 1_700_000_000, completionSource: "manual" })];

    const hook = renderHook(() => useSeriesGroups(following, completed));

    await waitFor(() => {
      expect(hook.result.current.groups).toEqual([saved]);
    });
    expect(fetchRelations).toHaveBeenCalledWith([21, 22]);
    expect(replaceAutomaticSeriesGroups).toHaveBeenCalledWith(
      [{ id: "auto:21", animeIds: [21, 22] }],
      expect.any(Map),
      expect.any(Number),
    );
    expect(hook.result.current.error).toBe(false);
  });

  it("uses persisted groups without querying AniList when offline", async () => {
    setOnline(false);
    const saved: StoredSeriesGroup = {
      id: "auto:21",
      name: "One Piece",
      groupingMode: "automatic",
      animeIds: [21, 22],
    };
    vi.mocked(listSeriesGroups).mockResolvedValue([saved]);
    const fetchRelations = vi.fn<AniListClient["fetchRelationsByIds"]>();
    vi.mocked(getAniListClient).mockReturnValue(makeClient(fetchRelations));
    const following = [makeAnime({ id: 21 })];
    const completed = [makeAnime({ id: 22 })];

    const hook = renderHook(() => useSeriesGroups(following, completed));

    await waitFor(() => {
      expect(hook.result.current.loading).toBe(false);
    });
    expect(hook.result.current.groups).toEqual([saved]);
    expect(fetchRelations).not.toHaveBeenCalled();
    expect(replaceAutomaticSeriesGroups).not.toHaveBeenCalled();
  });

  it("keeps saved data and reports AniList refresh errors", async () => {
    const saved: StoredSeriesGroup = {
      id: "auto:21",
      name: "One Piece",
      groupingMode: "automatic",
      animeIds: [21, 22],
    };
    vi.mocked(listSeriesGroups).mockResolvedValueOnce([saved]);
    const fetchRelations = vi
      .fn<AniListClient["fetchRelationsByIds"]>()
      .mockRejectedValue(new Error("AniList unavailable"));
    vi.mocked(getAniListClient).mockReturnValue(makeClient(fetchRelations));
    const following = [makeAnime({ id: 21 })];
    const completed = [makeAnime({ id: 22 })];

    const hook = renderHook(() => useSeriesGroups(following, completed));

    await waitFor(() => {
      expect(hook.result.current.error).toBe(true);
    });
    expect(hook.result.current.groups).toEqual([saved]);
  });

  it("persists manual edits and reloads the committed snapshot while offline", async () => {
    setOnline(false);
    const saved: StoredSeriesGroup = {
      id: "auto:21",
      name: "One Piece",
      groupingMode: "automatic",
      animeIds: [21, 22],
    };
    const edited: StoredSeriesGroup = {
      id: "manual:21",
      name: "Custom series",
      groupingMode: "manual",
      animeIds: [21, 22],
    };
    vi.mocked(listSeriesGroups).mockResolvedValue([saved]);
    const hook = renderHook(() => useSeriesGroups([makeAnime({ id: 21 }), makeAnime({ id: 22 })], []));

    await waitFor(() => {
      expect(hook.result.current.groups).toEqual([saved]);
    });
    vi.mocked(listSeriesGroups).mockResolvedValue([edited]);
    await act(async () => {
      await hook.result.current.saveGroups([edited]);
    });

    expect(replaceSeriesGroups).toHaveBeenCalledWith([edited], expect.any(Number));
    expect(hook.result.current.groups).toEqual([edited]);
  });
});
