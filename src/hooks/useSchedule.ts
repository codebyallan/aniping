import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useNow } from "@/hooks/useNow";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import {
  buildScheduleEvents,
  getWeekRange,
  getWeekStartMs,
  groupScheduleEventsByDay,
  listUnscheduledAnime,
  mergeScheduleEntries,
  scheduleCacheKey,
  scheduleFollowingSignature,
  shiftWeekStart,
  toWeekSecondsRange,
  type ScheduleWeekRange,
} from "@/lib/schedule";
import { AniListError, getAniListClient } from "@/services/anilist";
import {
  isScheduleCacheFresh,
  readScheduleCacheEntry,
  writeScheduleCacheEntry,
} from "@/services/scheduleCache";
import type { Anime } from "@/types/domain";
import type { ScheduleDay, ScheduleEntry, ScheduleEvent } from "@/types/schedule";

export type ScheduleErrorKind = "offline" | "rate-limit" | "error";

export interface UseScheduleOptions {
  following: readonly Anime[];
  enabled?: boolean;
  now?: () => number;
}

export interface ScheduleController {
  weekStartMs: number;
  weekRange: ScheduleWeekRange;
  days: ScheduleDay[];
  events: ScheduleEvent[];
  unscheduled: Anime[];
  nowMs: number;
  isCurrentWeek: boolean;
  isOnline: boolean;
  loading: boolean;
  refreshing: boolean;
  error: boolean;
  errorKind: ScheduleErrorKind | null;
  usingCache: boolean;
  truncated: boolean;
  goToPreviousWeek: () => void;
  goToNextWeek: () => void;
  goToToday: () => void;
  refresh: () => Promise<void>;
  retry: () => Promise<void>;
}

interface ResolvedWeekState {
  key: string;
  entries: ScheduleEntry[];
  error: boolean;
  errorKind: ScheduleErrorKind | null;
  usingCache: boolean;
  truncated: boolean;
}

interface FetchWeekParams {
  key: string;
  weekRange: ScheduleWeekRange;
  mediaIds: number[];
  forceNetwork: boolean;
  isOnline: boolean;
  nowMs: number;
  signal: AbortSignal;
  isCurrent: () => boolean;
}

async function resolveScheduleWeek(params: FetchWeekParams): Promise<ResolvedWeekState | null> {
  const { key, weekRange, mediaIds, forceNetwork, isOnline, nowMs, signal, isCurrent } = params;

  if (mediaIds.length === 0) {
    return {
      key,
      entries: [],
      error: false,
      errorKind: null,
      usingCache: false,
      truncated: false,
    };
  }

  const cached = readScheduleCacheEntry(key);
  if (!forceNetwork && cached !== null && isScheduleCacheFresh(cached.updatedAt, nowMs)) {
    return {
      key,
      entries: cached.entries,
      error: false,
      errorKind: isOnline ? null : "offline",
      usingCache: !isOnline,
      truncated: false,
    };
  }

  if (!isOnline) {
    if (cached !== null) {
      return {
        key,
        entries: cached.entries,
        error: false,
        errorKind: "offline",
        usingCache: true,
        truncated: false,
      };
    }
    return {
      key,
      entries: [],
      error: true,
      errorKind: "offline",
      usingCache: false,
      truncated: false,
    };
  }

  const { startSeconds, endSeconds } = toWeekSecondsRange(weekRange);
  try {
    const result = await getAniListClient().fetchAiringSchedules(mediaIds, startSeconds, endSeconds, {
      signal,
    });
    if (signal.aborted || !isCurrent()) {
      return null;
    }

    writeScheduleCacheEntry(key, {
      entries: result.schedules,
      updatedAt: nowMs,
    });

    return {
      key,
      entries: result.schedules,
      error: false,
      errorKind: null,
      usingCache: false,
      truncated: result.hasNextPage,
    };
  } catch (cause: unknown) {
    if (
      signal.aborted ||
      !isCurrent() ||
      (cause instanceof AniListError && cause.kind === "aborted")
    ) {
      return null;
    }

    let errorKind: ScheduleErrorKind = "error";
    if (cause instanceof AniListError && cause.kind === "rate-limit") {
      errorKind = "rate-limit";
    } else if (
      cause instanceof AniListError &&
      cause.kind === "network" &&
      typeof navigator !== "undefined" &&
      !navigator.onLine
    ) {
      errorKind = "offline";
    }

    if (errorKind !== "offline") {
      console.error("Failed to load weekly schedule", cause);
    }

    if (cached !== null) {
      return {
        key,
        entries: cached.entries,
        error: false,
        errorKind,
        usingCache: true,
        truncated: false,
      };
    }

    return {
      key,
      entries: [],
      error: true,
      errorKind,
      usingCache: false,
      truncated: false,
    };
  }
}

/**
 * Loads, caches, and groups the weekly airing schedule for followed,
 * non-completed anime. Viewing the schedule never touches notification records.
 */
export function useSchedule({
  following,
  enabled = true,
  now,
}: UseScheduleOptions): ScheduleController {
  const isOnline = useOnlineStatus();
  const liveNowMs = useNow(60_000);
  const nowMs = now ? now() : liveNowMs;

  const [weekStartMs, setWeekStartMs] = useState<number>(() =>
    getWeekStartMs(new Date(now ? now() : Date.now())),
  );
  const [settled, setSettled] = useState<ResolvedWeekState | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const requestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const activeFollowing = useMemo(
    () => following.filter((anime) => anime.completedAt === null),
    [following],
  );
  const signature = useMemo(() => scheduleFollowingSignature(activeFollowing), [activeFollowing]);
  const mediaIds = useMemo(
    () => (signature.length === 0 ? [] : signature.split(",").map((id) => Number(id))),
    [signature],
  );
  const weekRange = useMemo(() => getWeekRange(new Date(weekStartMs)), [weekStartMs]);
  const cacheKey = useMemo(() => scheduleCacheKey(weekStartMs, signature), [weekStartMs, signature]);

  const nowMsRef = useRef(nowMs);
  const weekRangeRef = useRef(weekRange);
  const mediaIdsRef = useRef(mediaIds);
  const cacheKeyRef = useRef(cacheKey);
  const isOnlineRef = useRef(isOnline);

  useEffect(() => {
    nowMsRef.current = nowMs;
    weekRangeRef.current = weekRange;
    mediaIdsRef.current = mediaIds;
    cacheKeyRef.current = cacheKey;
    isOnlineRef.current = isOnline;
  }, [nowMs, weekRange, mediaIds, cacheKey, isOnline]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const requestId = ++requestIdRef.current;
    const isCurrent = () => mountedRef.current && requestId === requestIdRef.current;

    void resolveScheduleWeek({
      key: cacheKey,
      weekRange,
      mediaIds,
      forceNetwork: false,
      isOnline,
      nowMs: nowMsRef.current,
      signal: controller.signal,
      isCurrent,
    }).then((outcome) => {
      if (outcome === null || !isCurrent()) {
        return;
      }
      setSettled(outcome);
      setRefreshing(false);
    });

    return () => {
      controller.abort();
      requestIdRef.current += 1;
    };
  }, [enabled, cacheKey, weekRange, mediaIds, isOnline]);

  const refresh = useCallback(async (): Promise<void> => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const requestId = ++requestIdRef.current;
    const isCurrent = () => mountedRef.current && requestId === requestIdRef.current;

    setRefreshing(true);

    const currentlyOnline =
      typeof navigator === "undefined" ? isOnlineRef.current : navigator.onLine && isOnlineRef.current;
    const outcome = await resolveScheduleWeek({
      key: cacheKeyRef.current,
      weekRange: weekRangeRef.current,
      mediaIds: mediaIdsRef.current,
      forceNetwork: true,
      isOnline: currentlyOnline,
      nowMs: nowMsRef.current,
      signal: controller.signal,
      isCurrent,
    });
    if (outcome === null || !isCurrent()) {
      return;
    }
    setSettled(outcome);
    setRefreshing(false);
  }, []);

  const goToPreviousWeek = useCallback(() => {
    setWeekStartMs((current) => shiftWeekStart(current, -1));
  }, []);

  const goToNextWeek = useCallback(() => {
    setWeekStartMs((current) => shiftWeekStart(current, 1));
  }, []);

  const goToToday = useCallback(() => {
    setWeekStartMs(getWeekStartMs(new Date(nowMsRef.current)));
  }, []);

  const loading = enabled && mediaIds.length > 0 && settled?.key !== cacheKey;
  const activeSettled = !loading && settled?.key === cacheKey ? settled : null;

  const mergedEntries = useMemo(
    () =>
      mergeScheduleEntries(
        activeSettled?.entries ?? [],
        activeFollowing,
        weekRange.startMs,
        weekRange.endMs,
      ),
    [activeSettled?.entries, activeFollowing, weekRange.startMs, weekRange.endMs],
  );

  const events = useMemo(
    () => buildScheduleEvents(mergedEntries, activeFollowing, weekRange.startMs, weekRange.endMs),
    [mergedEntries, activeFollowing, weekRange.startMs, weekRange.endMs],
  );

  const days = useMemo(
    () => groupScheduleEventsByDay(events, weekStartMs, nowMs),
    [events, weekStartMs, nowMs],
  );

  const unscheduled = useMemo(
    () => listUnscheduledAnime(activeFollowing, events),
    [activeFollowing, events],
  );

  const currentWeekStartMs = getWeekStartMs(new Date(nowMs));
  const isCurrentWeek = weekStartMs === currentWeekStartMs;

  return {
    weekStartMs,
    weekRange,
    days,
    events,
    unscheduled,
    nowMs,
    isCurrentWeek,
    isOnline,
    loading,
    refreshing,
    error: activeSettled?.error ?? false,
    errorKind: activeSettled?.errorKind ?? null,
    usingCache: activeSettled?.usingCache ?? false,
    truncated: activeSettled?.truncated ?? false,
    goToPreviousWeek,
    goToNextWeek,
    goToToday,
    refresh,
    retry: refresh,
  };
}
