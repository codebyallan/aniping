import { primaryTitle } from "@/lib/anime";
import { formatWeekday } from "@/lib/datetime";
import type { Anime } from "@/types/domain";
import type { ScheduleDay, ScheduleEntry, ScheduleEvent } from "@/types/schedule";

export const SCHEDULE_DAYS_PER_WEEK = 7;

export interface NotificationSettings {
  notificationsEnabled: boolean;
  notifyOnlyFavorites: boolean;
  notificationDelayMinutes: number | null;
}

export interface ScheduleWeekRange {
  startMs: number;
  endMs: number;
  days: Date[];
}

function padNumber(value: number): string {
  return String(value).padStart(2, "0");
}

export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

/** Adds calendar days in local time so DST changes preserve local midnight. */
export function addLocalDays(date: Date, days: number): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + days,
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds(),
  );
}

/** Monday 00:00 in the local time zone for the week containing `date`. */
export function getWeekStartDate(date: Date): Date {
  const day = startOfLocalDay(date);
  const daysSinceMonday = (day.getDay() + 6) % 7;
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate() - daysSinceMonday,
    0,
    0,
    0,
    0,
  );
}

export function getWeekStartMs(date: Date): number {
  return getWeekStartDate(date).getTime();
}

export function getWeekRange(anchor: Date): ScheduleWeekRange {
  const start = getWeekStartDate(anchor);
  const days = Array.from({ length: SCHEDULE_DAYS_PER_WEEK }, (_value, index) =>
    addLocalDays(start, index),
  );
  const end = addLocalDays(start, SCHEDULE_DAYS_PER_WEEK);
  return { startMs: start.getTime(), endMs: end.getTime(), days };
}

/** Moves a week start by whole calendar weeks without drifting across DST. */
export function shiftWeekStart(weekStartMs: number, weekOffset: number): number {
  const start = startOfLocalDay(new Date(weekStartMs));
  return new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate() + weekOffset * SCHEDULE_DAYS_PER_WEEK,
    0,
    0,
    0,
    0,
  ).getTime();
}

export function localDateKey(timestampMs: number): string {
  const date = new Date(timestampMs);
  return `${String(date.getFullYear())}-${padNumber(date.getMonth() + 1)}-${padNumber(date.getDate())}`;
}

export function isSameLocalDay(firstMs: number, secondMs: number): boolean {
  return localDateKey(firstMs) === localDateKey(secondMs);
}

export function scheduleFollowingSignature(
  following: readonly Pick<Anime, "id" | "completedAt">[],
): string {
  return [
    ...new Set(
      following
        .filter((anime) => anime.completedAt === null)
        .map((anime) => anime.id),
    ),
  ]
    .filter((id) => Number.isInteger(id) && id > 0)
    .sort((first, second) => first - second)
    .join(",");
}

export function scheduleCacheKey(weekStartMs: number, followingSignature: string): string {
  return `${localDateKey(weekStartMs)}|${followingSignature}`;
}

function entryKey(animeId: number, episodeNumber: number): string {
  return `${String(animeId)}:${String(episodeNumber)}`;
}

function inWeek(airingAtSeconds: number, weekStartMs: number, weekEndMs: number): boolean {
  const airingMs = airingAtSeconds * 1000;
  return airingMs >= weekStartMs && airingMs < weekEndMs;
}

function compareEntries(first: ScheduleEntry, second: ScheduleEntry): number {
  return first.airingAt - second.airingAt || first.animeId - second.animeId || first.episodeNumber - second.episodeNumber;
}

/**
 * Keeps unique schedule entries for the local week and adds the stored next
 * episode when AniList's schedule window does not include it. Past entries
 * returned by AniList are preserved; missing past air times are never invented.
 */
export function mergeScheduleEntries(
  entries: readonly ScheduleEntry[],
  following: readonly Anime[],
  weekStartMs: number,
  weekEndMs: number,
): ScheduleEntry[] {
  const activeFollowing = following.filter((anime) => anime.completedAt === null);
  const followedIds = new Set(activeFollowing.map((anime) => anime.id));
  const byKey = new Map<string, ScheduleEntry>();

  for (const entry of entries) {
    if (!followedIds.has(entry.animeId) || !inWeek(entry.airingAt, weekStartMs, weekEndMs)) {
      continue;
    }
    const key = entryKey(entry.animeId, entry.episodeNumber);
    if (!byKey.has(key)) {
      byKey.set(key, entry);
    }
  }

  for (const anime of activeFollowing) {
    if (
      anime.nextEpisodeNumber === null ||
      anime.nextEpisodeAiringAt === null ||
      !inWeek(anime.nextEpisodeAiringAt, weekStartMs, weekEndMs)
    ) {
      continue;
    }
    const key = entryKey(anime.id, anime.nextEpisodeNumber);
    if (!byKey.has(key)) {
      byKey.set(key, {
        animeId: anime.id,
        episodeNumber: anime.nextEpisodeNumber,
        airingAt: anime.nextEpisodeAiringAt,
      });
    }
  }

  return [...byKey.values()].sort(compareEntries);
}

/** Joins schedule entries with current followed metadata, excluding completed anime. */
export function buildScheduleEvents(
  entries: readonly ScheduleEntry[],
  following: readonly Anime[],
  weekStartMs: number,
  weekEndMs: number,
): ScheduleEvent[] {
  const followedById = new Map(
    following.filter((anime) => anime.completedAt === null).map((anime) => [anime.id, anime]),
  );
  const byKey = new Map<string, ScheduleEvent>();

  for (const entry of entries) {
    if (!inWeek(entry.airingAt, weekStartMs, weekEndMs)) {
      continue;
    }
    const anime = followedById.get(entry.animeId);
    if (anime === undefined) {
      continue;
    }
    const key = entryKey(entry.animeId, entry.episodeNumber);
    if (!byKey.has(key)) {
      byKey.set(key, {
        anime,
        episodeNumber: entry.episodeNumber,
        airingAt: entry.airingAt,
      });
    }
  }

  return [...byKey.values()].sort(
    (first, second) =>
      first.airingAt - second.airingAt ||
      primaryTitle(first.anime).localeCompare(primaryTitle(second.anime)) ||
      first.episodeNumber - second.episodeNumber ||
      first.anime.id - second.anime.id,
  );
}

/** Groups events into the Monday-Sunday local days of the selected week. */
export function groupScheduleEventsByDay(
  events: readonly ScheduleEvent[],
  weekStartMs: number,
  nowMs: number,
): ScheduleDay[] {
  const range = getWeekRange(new Date(weekStartMs));
  const dayIndexByDate = new Map(
    range.days.map((day, index) => [localDateKey(day.getTime()), index]),
  );
  const buckets: ScheduleEvent[][] = range.days.map(() => []);

  for (const event of events) {
    const index = dayIndexByDate.get(localDateKey(event.airingAt * 1000));
    if (index !== undefined) {
      const bucket = buckets[index];
      if (bucket !== undefined) {
        bucket.push(event);
      }
    }
  }

  return range.days.map((date, index) => ({
    date,
    isToday: isSameLocalDay(date.getTime(), nowMs),
    events: buckets[index] ?? [],
  }));
}

export function isScheduleEventPast(airingAtSeconds: number, nowMs: number): boolean {
  return airingAtSeconds * 1000 <= nowMs;
}

/** Followed, non-completed anime with no upcoming air time that should still be shown. */
export function listUnscheduledAnime(
  following: readonly Anime[],
  events: readonly ScheduleEvent[],
): Anime[] {
  const scheduledIds = new Set(events.map((event) => event.anime.id));
  return following
    .filter((anime) => {
      if (anime.completedAt !== null || anime.nextEpisodeAiringAt !== null || scheduledIds.has(anime.id)) {
        return false;
      }
      return anime.status === "RELEASING" || anime.status === "NOT_YET_RELEASED" || anime.nextEpisodeNumber !== null;
    })
    .sort((first, second) =>
      Number(second.isFavorite) - Number(first.isFavorite) || first.titleRomaji.localeCompare(second.titleRomaji),
    );
}

/** Delay minutes that actually apply to a schedule note. Muted titles, disabled
 * notifications, and non-favorites under the favorites-only filter have no
 * notification delay. */
export function resolveScheduleNotificationDelay(
  anime: Pick<Anime, "notificationsMuted" | "notificationDelayMinutes" | "isFavorite">,
  settings: NotificationSettings,
): number | null {
  if (!settings.notificationsEnabled || anime.notificationsMuted) {
    return null;
  }
  if (settings.notifyOnlyFavorites && !anime.isFavorite) {
    return null;
  }
  const delay = anime.notificationDelayMinutes ?? settings.notificationDelayMinutes;
  if (delay === null || !Number.isFinite(delay)) {
    return null;
  }
  return delay > 0 ? delay : null;
}

export function scheduleWeekLabel(weekStartMs: number): string {
  return formatWeekday(new Date(weekStartMs), "long");
}

export function toWeekSecondsRange(range: Pick<ScheduleWeekRange, "startMs" | "endMs">): {
  startSeconds: number;
  endSeconds: number;
} {
  return {
    startSeconds: Math.floor(range.startMs / 1000),
    endSeconds: Math.floor(range.endMs / 1000),
  };
}