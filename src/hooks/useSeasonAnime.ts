import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  getCurrentSeason,
  getNextSeason,
  getPreviousSeason,
  getSeasonApiSort,
  seasonCacheKey,
  sortSeasonAnime,
  type SeasonFormatOption,
  type SeasonGenreOption,
  type SeasonPeriod,
  type SeasonQueryParams,
  type SeasonSortOption,
} from "@/lib/season";
import { getAniListClient } from "@/services/anilist";
import {
  isSeasonCacheFresh,
  readSeasonCacheEntry,
  writeSeasonCacheEntry,
  type SeasonCacheEntry,
} from "@/services/seasonCache";
import type { AnimeMetadata } from "@/types/domain";

export interface SeasonAnimeController {
  seasonOptions: readonly SeasonPeriod[];
  currentSeason: SeasonPeriod;
  selectedSeason: SeasonPeriod;
  setSelectedSeason: (period: SeasonPeriod) => void;
  sort: SeasonSortOption;
  setSort: (sort: SeasonSortOption) => void;
  genre: SeasonGenreOption | null;
  setGenre: (genre: SeasonGenreOption | null) => void;
  format: SeasonFormatOption | null;
  setFormat: (format: SeasonFormatOption | null) => void;
  clearFilters: () => void;
  items: AnimeMetadata[];
  loading: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  error: boolean;
  loadMoreError: boolean;
  usingCache: boolean;
  hasNextPage: boolean;
  refresh: () => Promise<void>;
  retry: () => Promise<void>;
  loadMore: () => Promise<void>;
}

interface UseSeasonAnimeOptions {
  enabled: boolean;
  now?: () => Date;
}

interface ResolvedSeasonState {
  key: string;
  items: AnimeMetadata[];
  hasNextPage: boolean;
  page: number;
  error: boolean;
  usingCache: boolean;
}

function mergeUniqueAnime(
  existing: readonly AnimeMetadata[],
  incoming: readonly AnimeMetadata[],
): AnimeMetadata[] {
  const seen = new Set(existing.map((anime) => anime.id));
  const merged = [...existing];
  for (const anime of incoming) {
    if (!seen.has(anime.id)) {
      seen.add(anime.id);
      merged.push(anime);
    }
  }
  return merged;
}

async function resolveSeasonPage(
  params: SeasonQueryParams,
  key: string,
  forceNetwork: boolean,
  isCurrent: () => boolean,
): Promise<ResolvedSeasonState | null> {
  const cached: SeasonCacheEntry | null = readSeasonCacheEntry(key);
  if (
    !forceNetwork &&
    cached !== null &&
    isSeasonCacheFresh(cached.updatedAt, Date.now())
  ) {
    return {
      key,
      items: cached.items,
      hasNextPage: cached.hasNextPage,
      page: cached.page,
      error: false,
      usingCache: false,
    };
  }

  try {
    const result = await getAniListClient().fetchSeason(params, 1);
    const updatedAt = Date.now();
    writeSeasonCacheEntry(key, {
      items: result.results,
      hasNextPage: result.hasNextPage,
      page: result.page,
      updatedAt,
    });
    if (!isCurrent()) {
      return null;
    }
    return {
      key,
      items: result.results,
      hasNextPage: result.hasNextPage,
      page: result.page,
      error: false,
      usingCache: false,
    };
  } catch (cause: unknown) {
    console.error("Failed to load seasonal anime", cause);
    if (!isCurrent()) {
      return null;
    }
    if (cached !== null) {
      return {
        key,
        items: cached.items,
        hasNextPage: cached.hasNextPage,
        page: cached.page,
        error: false,
        usingCache: true,
      };
    }
    return {
      key,
      items: [],
      hasNextPage: false,
      page: 1,
      error: true,
      usingCache: false,
    };
  }
}

export function useSeasonAnime({
  enabled,
  now,
}: UseSeasonAnimeOptions): SeasonAnimeController {
  const [currentSeason] = useState<SeasonPeriod>(() => getCurrentSeason(now?.() ?? new Date()));
  const seasonOptions = useMemo<readonly SeasonPeriod[]>(
    () => [
      getPreviousSeason(currentSeason),
      currentSeason,
      getNextSeason(currentSeason),
    ],
    [currentSeason],
  );

  const [selectedSeason, setSelectedSeason] = useState<SeasonPeriod>(currentSeason);
  const [sort, setSort] = useState<SeasonSortOption>("POPULARITY_DESC");
  const [genre, setGenre] = useState<SeasonGenreOption | null>(null);
  const [format, setFormat] = useState<SeasonFormatOption | null>(null);

  const [settled, setSettled] = useState<ResolvedSeasonState | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);

  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);

  const apiSort = getSeasonApiSort(sort);
  const queryParams = useMemo<SeasonQueryParams>(
    () => ({
      season: selectedSeason.season,
      year: selectedSeason.year,
      sort: apiSort,
      genre,
      format,
    }),
    [selectedSeason.season, selectedSeason.year, apiSort, genre, format],
  );
  const queryKey = useMemo(() => seasonCacheKey(queryParams), [queryParams]);

  const queryParamsRef = useRef(queryParams);
  const queryKeyRef = useRef(queryKey);
  const settledRef = useRef(settled);
  const loadingMoreRef = useRef(loadingMore);

  useEffect(() => {
    queryParamsRef.current = queryParams;
    queryKeyRef.current = queryKey;
    settledRef.current = settled;
    loadingMoreRef.current = loadingMore;
  }, [queryParams, queryKey, settled, loadingMore]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const requestId = ++requestIdRef.current;
    const isCurrent = () => mountedRef.current && requestId === requestIdRef.current;

    void resolveSeasonPage(queryParams, queryKey, false, isCurrent).then((outcome) => {
      if (outcome === null || !isCurrent()) {
        return;
      }
      setSettled(outcome);
      setRefreshing(false);
      setLoadingMore(false);
      setLoadMoreError(false);
    });

    return () => {
      requestIdRef.current += 1;
    };
  }, [enabled, queryParams, queryKey]);

  const refresh = useCallback(async (): Promise<void> => {
    const requestId = ++requestIdRef.current;
    const isCurrent = () => mountedRef.current && requestId === requestIdRef.current;

    setRefreshing(true);
    setLoadingMore(false);
    setLoadMoreError(false);

    const outcome = await resolveSeasonPage(
      queryParamsRef.current,
      queryKeyRef.current,
      true,
      isCurrent,
    );
    if (outcome === null || !isCurrent()) {
      return;
    }
    setSettled(outcome);
    setRefreshing(false);
  }, []);

  const loadMore = useCallback(async (): Promise<void> => {
    const current = settledRef.current;
    const key = queryKeyRef.current;
    const params = queryParamsRef.current;

    if (
      current?.key !== key ||
      current.error ||
      !current.hasNextPage ||
      current.page >= 50 ||
      loadingMoreRef.current
    ) {
      return;
    }

    const requestId = requestIdRef.current;
    const isCurrent = () => mountedRef.current && requestId === requestIdRef.current;
    const nextPage = current.page + 1;

    setLoadingMore(true);
    setLoadMoreError(false);

    try {
      const result = await getAniListClient().fetchSeason(params, nextPage);
      if (!isCurrent()) {
        return;
      }
      const mergedItems = mergeUniqueAnime(current.items, result.results);
      const updatedState: ResolvedSeasonState = {
        key,
        items: mergedItems,
        hasNextPage: result.hasNextPage,
        page: result.page,
        error: false,
        usingCache: false,
      };
      writeSeasonCacheEntry(key, {
        items: mergedItems,
        hasNextPage: result.hasNextPage,
        page: result.page,
        updatedAt: Date.now(),
      });
      setSettled(updatedState);
      setLoadingMore(false);
    } catch (cause: unknown) {
      console.error("Failed to load more seasonal anime", cause);
      if (!isCurrent()) {
        return;
      }
      setLoadingMore(false);
      setLoadMoreError(true);
    }
  }, []);

  const clearFilters = useCallback(() => {
    setGenre(null);
    setFormat(null);
  }, []);

  const loading = enabled && settled?.key !== queryKey;
  const activeSettled = !loading && settled?.key === queryKey ? settled : null;

  const sortedItems = useMemo(
    () => (activeSettled === null ? [] : sortSeasonAnime(activeSettled.items, sort)),
    [activeSettled, sort],
  );

  return {
    seasonOptions,
    currentSeason,
    selectedSeason,
    setSelectedSeason,
    sort,
    setSort,
    genre,
    setGenre,
    format,
    setFormat,
    clearFilters,
    items: sortedItems,
    loading,
    refreshing,
    loadingMore: loading ? false : loadingMore,
    error: activeSettled?.error ?? false,
    loadMoreError: loading ? false : loadMoreError,
    usingCache: activeSettled?.usingCache ?? false,
    hasNextPage: activeSettled?.hasNextPage ?? false,
    refresh,
    retry: refresh,
    loadMore,
  };
}
