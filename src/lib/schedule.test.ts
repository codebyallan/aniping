import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildScheduleEvents,
  getWeekRange,
  getWeekStartMs,
  groupScheduleEventsByDay,
  isScheduleEventPast,
  listUnscheduledAnime,
  localDateKey,
  mergeScheduleEntries,
  resolveScheduleNotificationDelay,
  scheduleCacheKey,
  scheduleFollowingSignature,
  shiftWeekStart,
  toWeekSecondsRange,
} from "@/lib/schedule";
import { makeAnime } from "@/test/fixtures";

describe("schedule date math", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("anchors weeks on Monday 00:00 local time and ends on next Monday 00:00", () => {
    // Wednesday 2026-12-30 15:45 local time
    const wed = new Date(2026, 11, 30, 15, 45, 0, 0);
    const range = getWeekRange(wed);

    expect(localDateKey(range.startMs)).toBe("2026-12-28");
    expect(range.days).toHaveLength(7);
    expect(range.days.map((d) => localDateKey(d.getTime()))).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
    expect(localDateKey(range.endMs)).toBe("2027-01-04");
    expect(new Date(range.startMs).getHours()).toBe(0);
    expect(new Date(range.startMs).getMinutes()).toBe(0);
  });

  it("handles Sunday as the last day of its week rather than starting a new week", () => {
    const sunday = new Date(2027, 0, 3, 23, 59, 59, 0);
    const range = getWeekRange(sunday);

    expect(localDateKey(range.startMs)).toBe("2026-12-28");
    expect(localDateKey(range.endMs)).toBe("2027-01-04");
  });

  it("handles Monday 00:00:00 as the start of the new week", () => {
    const monday = new Date(2027, 0, 4, 0, 0, 0, 0);
    expect(localDateKey(getWeekStartMs(monday))).toBe("2027-01-04");
  });

  it("shifts weeks across year boundaries without drifting from local midnight", () => {
    const start2026 = new Date(2026, 11, 28, 0, 0, 0, 0).getTime();
    const nextWeek = shiftWeekStart(start2026, 1);
    const prevWeek = shiftWeekStart(start2026, -1);

    expect(localDateKey(nextWeek)).toBe("2027-01-04");
    expect(localDateKey(prevWeek)).toBe("2026-12-21");
    expect(new Date(nextWeek).getHours()).toBe(0);
    expect(new Date(prevWeek).getHours()).toBe(0);
  });

  it("converts week range to integer Unix seconds", () => {
    const range = getWeekRange(new Date(2026, 11, 30, 12, 0, 0, 0));
    const seconds = toWeekSecondsRange(range);
    expect(Number.isInteger(seconds.startSeconds)).toBe(true);
    expect(Number.isInteger(seconds.endSeconds)).toBe(true);
    expect(seconds.startSeconds).toBe(Math.floor(range.startMs / 1000));
    expect(seconds.endSeconds).toBe(Math.floor(range.endMs / 1000));
  });

  it("groups UTC instants by the runtime local calendar day", () => {
    vi.useFakeTimers();
    const now = new Date(2026, 11, 30, 12, 0, 0, 0);
    vi.setSystemTime(now);

    const range = getWeekRange(now);
    const anime = makeAnime({ id: 1, titleEnglish: "Late Night Show", completedAt: null });

    // Local Monday 00:00 and local Sunday 23:59 stay inside the week.
    const monStartSec = Math.floor(range.startMs / 1000);
    const sunEndSec = Math.floor(range.endMs / 1000) - 1;
    // Exact next Monday 00:00 belongs to the next week, not this week.
    const nextMonStartSec = Math.floor(range.endMs / 1000);

    const events = buildScheduleEvents(
      [
        { animeId: 1, episodeNumber: 1, airingAt: monStartSec },
        { animeId: 1, episodeNumber: 2, airingAt: sunEndSec },
        { animeId: 1, episodeNumber: 3, airingAt: nextMonStartSec },
      ],
      [anime],
      range.startMs,
      range.endMs,
    );

    const days = groupScheduleEventsByDay(events, range.startMs, now.getTime());
    expect(days[0]?.events.map((e) => e.episodeNumber)).toEqual([1]);
    expect(days[2]?.isToday).toBe(true);
    expect(days[6]?.events.map((e) => e.episodeNumber)).toEqual([2]);
    expect(events).toHaveLength(2);
  });

  it("treats timestamps at or before now as past", () => {
    const nowMs = new Date(2026, 11, 30, 12, 0, 0, 0).getTime();
    const nowSec = Math.floor(nowMs / 1000);

    expect(isScheduleEventPast(nowSec - 1, nowMs)).toBe(true);
    expect(isScheduleEventPast(nowSec, nowMs)).toBe(true);
    expect(isScheduleEventPast(nowSec + 1, nowMs)).toBe(false);
  });
});

describe("schedule entries, unscheduled titles, and delay resolution", () => {
  it("excludes completed anime from signature, merge, events, and unscheduled", () => {
    const range = getWeekRange(new Date(2026, 11, 30, 12, 0, 0, 0));
    const monNoon = Math.floor(new Date(2026, 11, 28, 12, 0, 0, 0).getTime() / 1000);

    const active = makeAnime({
      id: 10,
      titleEnglish: "Active Show",
      status: "RELEASING",
      nextEpisodeNumber: 5,
      nextEpisodeAiringAt: monNoon,
      completedAt: null,
    });
    const completed = makeAnime({
      id: 20,
      titleEnglish: "Done Show",
      status: "FINISHED",
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      completedAt: 1_700_000_000,
    });
    const unscheduledActive = makeAnime({
      id: 30,
      titleEnglish: "TBA Show",
      status: "NOT_YET_RELEASED",
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      completedAt: null,
    });

    const sig = scheduleFollowingSignature([completed, unscheduledActive, active]);
    expect(sig).toBe("10,30");
    expect(scheduleCacheKey(range.startMs, sig)).toBe("2026-12-28|10,30");

    const merged = mergeScheduleEntries(
      [{ animeId: 20, episodeNumber: 12, airingAt: monNoon }],
      [active, completed, unscheduledActive],
      range.startMs,
      range.endMs,
    );
    expect(merged).toEqual([{ animeId: 10, episodeNumber: 5, airingAt: monNoon }]);

    const events = buildScheduleEvents(
      [
        { animeId: 10, episodeNumber: 5, airingAt: monNoon },
        { animeId: 20, episodeNumber: 12, airingAt: monNoon },
      ],
      [active, completed, unscheduledActive],
      range.startMs,
      range.endMs,
    );
    expect(events.map((e) => e.anime.id)).toEqual([10]);

    const unscheduled = listUnscheduledAnime([active, completed, unscheduledActive], events);
    expect(unscheduled.map((a) => a.id)).toEqual([30]);
  });

  it("handles multiple episodes on the same day sorted by time, title, and episode", () => {
    const range = getWeekRange(new Date(2026, 11, 30, 12, 0, 0, 0));
    const slot1 = Math.floor(new Date(2026, 11, 30, 10, 0, 0, 0).getTime() / 1000);
    const slot2 = Math.floor(new Date(2026, 11, 30, 14, 0, 0, 0).getTime() / 1000);

    const alpha = makeAnime({ id: 1, titleRomaji: "Alpha", titleEnglish: "Alpha", completedAt: null });
    const beta = makeAnime({ id: 2, titleRomaji: "Beta", titleEnglish: "Beta", completedAt: null });

    const events = buildScheduleEvents(
      [
        { animeId: 2, episodeNumber: 1, airingAt: slot2 },
        { animeId: 1, episodeNumber: 2, airingAt: slot1 },
        { animeId: 1, episodeNumber: 1, airingAt: slot1 },
        { animeId: 2, episodeNumber: 2, airingAt: slot1 },
      ],
      [alpha, beta],
      range.startMs,
      range.endMs,
    );

    expect(events.map((e) => `${String(e.anime.id)}:${String(e.episodeNumber)}`)).toEqual([
      "1:1",
      "1:2",
      "2:2",
      "2:1",
    ]);
  });

  it("preserves already-aired entries returned by AniList and avoids duplicates with stored next episode", () => {
    const range = getWeekRange(new Date(2026, 11, 30, 12, 0, 0, 0));
    const ep1 = Math.floor(new Date(2026, 11, 28, 12, 0, 0, 0).getTime() / 1000);
    const ep2 = Math.floor(new Date(2026, 11, 30, 12, 0, 0, 0).getTime() / 1000);

    const anime = makeAnime({
      id: 42,
      nextEpisodeNumber: 2,
      nextEpisodeAiringAt: ep2,
      completedAt: null,
    });

    const merged = mergeScheduleEntries(
      [
        { animeId: 42, episodeNumber: 1, airingAt: ep1 },
        { animeId: 42, episodeNumber: 2, airingAt: ep2 - 60 },
      ],
      [anime],
      range.startMs,
      range.endMs,
    );

    expect(merged).toEqual([
      { animeId: 42, episodeNumber: 1, airingAt: ep1 },
      { animeId: 42, episodeNumber: 2, airingAt: ep2 - 60 },
    ]);
  });

  it("sorts unscheduled anime with favorites first and excludes finished series", () => {
    const fav = makeAnime({
      id: 1,
      titleRomaji: "Zeta",
      isFavorite: true,
      status: "RELEASING",
      nextEpisodeAiringAt: null,
      nextEpisodeNumber: null,
    });
    const regular = makeAnime({
      id: 2,
      titleRomaji: "Alpha",
      isFavorite: false,
      status: "NOT_YET_RELEASED",
      nextEpisodeAiringAt: null,
      nextEpisodeNumber: null,
    });
    const finished = makeAnime({
      id: 3,
      titleRomaji: "Done",
      isFavorite: true,
      status: "FINISHED",
      nextEpisodeAiringAt: null,
      nextEpisodeNumber: null,
    });

    expect(listUnscheduledAnime([regular, finished, fav], []).map((a) => a.id)).toEqual([1, 2]);
  });

  it("resolves effective notification delay respecting global, mute, favorites-only, and per-anime overrides", () => {
    const baseSettings = {
      notificationsEnabled: true,
      notifyOnlyFavorites: false,
      notificationDelayMinutes: 60,
    };

    expect(
      resolveScheduleNotificationDelay(
        { isFavorite: false, notificationsMuted: false, notificationDelayMinutes: null },
        baseSettings,
      ),
    ).toBe(60);

    expect(
      resolveScheduleNotificationDelay(
        { isFavorite: false, notificationsMuted: false, notificationDelayMinutes: 180 },
        baseSettings,
      ),
    ).toBe(180);

    expect(
      resolveScheduleNotificationDelay(
        { isFavorite: false, notificationsMuted: false, notificationDelayMinutes: 0 },
        baseSettings,
      ),
    ).toBeNull();

    expect(
      resolveScheduleNotificationDelay(
        { isFavorite: true, notificationsMuted: true, notificationDelayMinutes: 180 },
        baseSettings,
      ),
    ).toBeNull();

    expect(
      resolveScheduleNotificationDelay(
        { isFavorite: true, notificationsMuted: false, notificationDelayMinutes: 180 },
        { ...baseSettings, notificationsEnabled: false },
      ),
    ).toBeNull();

    expect(
      resolveScheduleNotificationDelay(
        { isFavorite: false, notificationsMuted: false, notificationDelayMinutes: 60 },
        { ...baseSettings, notifyOnlyFavorites: true },
      ),
    ).toBeNull();

    expect(
      resolveScheduleNotificationDelay(
        { isFavorite: true, notificationsMuted: false, notificationDelayMinutes: null },
        { ...baseSettings, notifyOnlyFavorites: true },
      ),
    ).toBe(60);
  });
});
