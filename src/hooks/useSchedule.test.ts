import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSchedule } from "@/hooks/useSchedule";
import { localDateKey } from "@/lib/schedule";
import { AniListError, getAniListClient, type AniListClient } from "@/services/anilist";
import * as notificationRepository from "@/services/repositories/notificationRepository";
import * as nativeService from "@/services/native";
import { SCHEDULE_CACHE_STORAGE_KEY } from "@/services/scheduleCache";
import { makeAnime } from "@/test/fixtures";

vi.mock("@/services/anilist", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("@/services/anilist");
  return {
    ...actual,
    getAniListClient: vi.fn(),
  };
});

vi.mock("@/services/repositories/notificationRepository", () => ({
  claimEpisodeNotification: vi.fn(),
  listFailedEpisodeNotifications: vi.fn(),
  listPendingEpisodeNotifications: vi.fn(),
  markEpisodeNotificationDelivered: vi.fn(),
  markEpisodeNotificationFailed: vi.fn(),
  markEpisodeNotificationSkipped: vi.fn(),
  listDeliveredEpisodeNotifications: vi.fn(),
  countUnreadEpisodeNotifications: vi.fn(),
  markEpisodeNotificationRead: vi.fn(),
  setEpisodeNotificationHidden: vi.fn(),
  hideAllDeliveredEpisodeNotifications: vi.fn(),
}));

vi.mock("@/services/native", () => ({
  notifyEpisode: vi.fn(),
}));

function setOnline(online: boolean): void {
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    value: online,
  });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
}

describe("useSchedule", () => {
  const fetchAiringSchedulesMock = vi.fn<AniListClient["fetchAiringSchedules"]>();
  const fixedNow = new Date(2026, 11, 30, 14, 0, 0, 0).getTime();

  beforeEach(() => {
    window.localStorage.clear();
    setOnline(true);
    fetchAiringSchedulesMock.mockReset();
    fetchAiringSchedulesMock.mockResolvedValue({ schedules: [], hasNextPage: false });
    vi.mocked(getAniListClient).mockReturnValue({
      search: vi.fn(),
      fetchByIds: vi.fn(),
      fetchRelationsByIds: vi.fn(),
      fetchRecommendations: vi.fn(),
      fetchSeason: vi.fn(),
      fetchAiringSchedules: fetchAiringSchedulesMock,
    });
    vi.clearAllMocks();
    vi.mocked(getAniListClient).mockReturnValue({
      search: vi.fn(),
      fetchByIds: vi.fn(),
      fetchRelationsByIds: vi.fn(),
      fetchRecommendations: vi.fn(),
      fetchSeason: vi.fn(),
      fetchAiringSchedules: fetchAiringSchedulesMock,
    });
  });

  afterEach(() => {
    window.localStorage.clear();
    setOnline(true);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("loads the current week, caches it, and never touches notification records", async () => {
    const monAiring = Math.floor(new Date(2026, 11, 28, 18, 0, 0, 0).getTime() / 1000);
    const anime = makeAnime({
      id: 101,
      titleEnglish: "Frieren",
      nextEpisodeNumber: 2,
      nextEpisodeAiringAt: Math.floor(new Date(2027, 0, 1, 18, 0, 0, 0).getTime() / 1000),
      completedAt: null,
    });
    fetchAiringSchedulesMock.mockResolvedValueOnce({
      schedules: [{ animeId: 101, episodeNumber: 1, airingAt: monAiring }],
      hasNextPage: false,
    });

    const { result, unmount } = renderHook(() =>
      useSchedule({ following: [anime], now: () => fixedNow }),
    );

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(fetchAiringSchedulesMock).toHaveBeenCalledTimes(1);
    expect(result.current.events.map((e) => e.episodeNumber)).toEqual([1, 2]);
    expect(result.current.isCurrentWeek).toBe(true);
    expect(window.localStorage.getItem(SCHEDULE_CACHE_STORAGE_KEY)).not.toBeNull();
    unmount();

    // Second mount serves fresh cache without calling AniList again.
    const second = renderHook(() =>
      useSchedule({ following: [anime], now: () => fixedNow + 60_000 }),
    );
    await waitFor(() => {
      expect(second.result.current.loading).toBe(false);
    });
    expect(fetchAiringSchedulesMock).toHaveBeenCalledTimes(1);
    expect(second.result.current.events.map((e) => e.episodeNumber)).toEqual([1, 2]);

    // Manual refresh bypasses the cache.
    fetchAiringSchedulesMock.mockResolvedValueOnce({
      schedules: [{ animeId: 101, episodeNumber: 1, airingAt: monAiring }],
      hasNextPage: false,
    });
    await act(async () => {
      await second.result.current.refresh();
    });
    expect(fetchAiringSchedulesMock).toHaveBeenCalledTimes(2);

    // Viewing/navigating/refreshing never modifies notifications.
    expect(notificationRepository.claimEpisodeNotification).not.toHaveBeenCalled();
    expect(notificationRepository.markEpisodeNotificationDelivered).not.toHaveBeenCalled();
    expect(notificationRepository.markEpisodeNotificationFailed).not.toHaveBeenCalled();
    expect(notificationRepository.markEpisodeNotificationSkipped).not.toHaveBeenCalled();
    expect(notificationRepository.markEpisodeNotificationRead).not.toHaveBeenCalled();
    expect(notificationRepository.setEpisodeNotificationHidden).not.toHaveBeenCalled();
    expect(notificationRepository.hideAllDeliveredEpisodeNotifications).not.toHaveBeenCalled();
    expect(nativeService.notifyEpisode).not.toHaveBeenCalled();
  });

  it("navigates to previous week, next week across year change, and back to today", async () => {
    const anime = makeAnime({ id: 101, completedAt: null, nextEpisodeAiringAt: null });

    const { result } = renderHook(() =>
      useSchedule({ following: [anime], now: () => fixedNow }),
    );
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(localDateKey(result.current.weekStartMs)).toBe("2026-12-28");
    expect(result.current.isCurrentWeek).toBe(true);

    act(() => {
      result.current.goToNextWeek();
    });
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(localDateKey(result.current.weekStartMs)).toBe("2027-01-04");
    expect(result.current.isCurrentWeek).toBe(false);

    act(() => {
      result.current.goToPreviousWeek();
      result.current.goToPreviousWeek();
    });
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(localDateKey(result.current.weekStartMs)).toBe("2026-12-21");

    act(() => {
      result.current.goToToday();
    });
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(localDateKey(result.current.weekStartMs)).toBe("2026-12-28");
    expect(result.current.isCurrentWeek).toBe(true);
  });

  it("reports offline state when uncached and falls back to cached data when offline", async () => {
    const monAiring = Math.floor(new Date(2026, 11, 28, 18, 0, 0, 0).getTime() / 1000);
    const anime = makeAnime({ id: 101, completedAt: null, nextEpisodeAiringAt: null });

    setOnline(false);
    const first = renderHook(() =>
      useSchedule({ following: [anime], now: () => fixedNow }),
    );
    await waitFor(() => {
      expect(first.result.current.loading).toBe(false);
    });
    expect(first.result.current.error).toBe(true);
    expect(first.result.current.errorKind).toBe("offline");
    expect(fetchAiringSchedulesMock).not.toHaveBeenCalled();
    first.unmount();

    // Populate cache online, then go offline and refresh after cache expires.
    setOnline(true);
    fetchAiringSchedulesMock.mockResolvedValueOnce({
      schedules: [{ animeId: 101, episodeNumber: 3, airingAt: monAiring }],
      hasNextPage: false,
    });
    const second = renderHook(() =>
      useSchedule({ following: [anime], now: () => fixedNow }),
    );
    await waitFor(() => {
      expect(second.result.current.loading).toBe(false);
    });
    expect(second.result.current.events.map((e) => e.episodeNumber)).toEqual([3]);

    act(() => {
      setOnline(false);
    });
    await act(async () => {
      await second.result.current.refresh();
    });
    expect(second.result.current.error).toBe(false);
    expect(second.result.current.usingCache).toBe(true);
    expect(second.result.current.errorKind).toBe("offline");
    expect(second.result.current.events.map((e) => e.episodeNumber)).toEqual([3]);
  });

  it("falls back to cached data on rate-limit errors during manual refresh", async () => {
    const warn = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const monAiring = Math.floor(new Date(2026, 11, 28, 18, 0, 0, 0).getTime() / 1000);
    const anime = makeAnime({ id: 101, completedAt: null, nextEpisodeAiringAt: null });

    fetchAiringSchedulesMock.mockResolvedValueOnce({
      schedules: [{ animeId: 101, episodeNumber: 7, airingAt: monAiring }],
      hasNextPage: false,
    });

    const { result } = renderHook(() =>
      useSchedule({ following: [anime], now: () => fixedNow }),
    );
    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    fetchAiringSchedulesMock.mockRejectedValueOnce(new AniListError("rate-limit", "429"));
    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.error).toBe(false);
    expect(result.current.usingCache).toBe(true);
    expect(result.current.errorKind).toBe("rate-limit");
    expect(result.current.events.map((e) => e.episodeNumber)).toEqual([7]);
    warn.mockRestore();
  });
});
