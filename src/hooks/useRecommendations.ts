import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { primaryTitle } from "@/lib/anime";
import { getAniListClient } from "@/services/anilist";
import { isRecommendationCacheFresh } from "@/services/recommendationCache";
import {
  recommendationFollowedSignature,
  scoreRecommendations,
} from "@/services/recommendationScoring";
import {
  readRecommendationCache,
  writeRecommendationCache,
} from "@/services/repositories/recommendationRepository";
import type { Anime } from "@/types/domain";
import type { RecommendationCacheEntry, RecommendedAnime } from "@/types/recommendations";

export interface RecommendationsController {
  recommendations: RecommendedAnime[];
  loading: boolean;
  refreshing: boolean;
  error: boolean;
  usingCache: boolean;
  refresh: () => Promise<void>;
  retry: () => Promise<void>;
}

interface UseRecommendationsOptions {
  following: readonly Anime[];
  completed?: readonly Anime[];
}

interface RecommendationSource {
  anime: Anime;
  isCompleted: boolean;
}

function sourceSignature(sources: readonly RecommendationSource[]): string {
  return recommendationFollowedSignature(
    sources.map(({ anime, isCompleted }) => ({
      id: anime.id,
      isFavorite: anime.isFavorite,
      isCompleted,
    })),
  );
}

interface FetchRecommendationsOutcome {
  items: RecommendedAnime[];
  error: boolean;
  usingCache: boolean;
}

async function resolveRecommendations(
  sourcesList: readonly RecommendationSource[],
  signature: string,
  forceNetwork: boolean,
  isCurrent: () => boolean,
): Promise<FetchRecommendationsOutcome | null> {
  let cache: RecommendationCacheEntry | null = null;
  try {
    cache = await readRecommendationCache();
  } catch (cause: unknown) {
    console.error("Failed to read recommendation cache", cause);
  }
  if (!isCurrent()) {
    return null;
  }

  if (
    !forceNetwork &&
    cache?.followedSignature === signature &&
    isRecommendationCacheFresh(cache.updatedAt, Date.now())
  ) {
    return { items: cache.items, error: false, usingCache: false };
  }

  try {
    const sources = await getAniListClient().fetchRecommendations(
      sourcesList.map(({ anime }) => anime.id),
    );
    const scored = scoreRecommendations({
      following: sourcesList.map(({ anime, isCompleted }) => ({
        id: anime.id,
        title: primaryTitle(anime),
        genres: anime.genres,
        isFavorite: anime.isFavorite,
        isCompleted,
      })),
      sources,
    });

    try {
      await writeRecommendationCache(
        { version: 1, followedSignature: signature, items: scored },
        Date.now(),
      );
    } catch (cause: unknown) {
      console.error("Failed to save recommendation cache", cause);
    }

    if (!isCurrent()) {
      return null;
    }
    return { items: scored, error: false, usingCache: false };
  } catch (cause: unknown) {
    console.error("Failed to load recommendations", cause);
    if (!isCurrent()) {
      return null;
    }
    if (cache !== null) {
      return { items: cache.items, error: false, usingCache: true };
    }
    return { items: [], error: true, usingCache: false };
  }
}

export function useRecommendations({
  following,
  completed = [],
}: UseRecommendationsOptions): RecommendationsController {
  const [recommendations, setRecommendations] = useState<RecommendedAnime[]>([]);
  const [loadedSignature, setLoadedSignature] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [usingCache, setUsingCache] = useState(false);

  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);
  const sources = useMemo<readonly RecommendationSource[]>(
    () => [
      ...following.map((anime) => ({ anime, isCompleted: false })),
      ...completed.map((anime) => ({ anime, isCompleted: true })),
    ],
    [following, completed],
  );
  const sourcesRef = useRef<readonly RecommendationSource[]>(sources);

  const recommendationSignature = useMemo(
    () => sourceSignature(sources),
    [sources],
  );

  useEffect(() => {
    sourcesRef.current = sources;
  }, [sources]);

  useEffect(() => {
    mountedRef.current = true;
    const currentSources = sourcesRef.current;
    if (currentSources.length === 0) {
      return () => {
        mountedRef.current = false;
        requestIdRef.current += 1;
      };
    }

    const requestId = ++requestIdRef.current;
    const signature = recommendationSignature;
    const isCurrent = () => mountedRef.current && requestId === requestIdRef.current;

    void resolveRecommendations(currentSources, signature, false, isCurrent).then((outcome) => {
      if (outcome === null || !isCurrent()) {
        return;
      }
      setRecommendations(outcome.items);
      setLoadedSignature(signature);
      setRefreshing(false);
      setError(outcome.error);
      setUsingCache(outcome.usingCache);
    });

    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
    };
  }, [recommendationSignature]);

  const refresh = useCallback(async (): Promise<void> => {
    const currentSources = sourcesRef.current;
    if (currentSources.length === 0) {
      return;
    }

    const requestId = ++requestIdRef.current;
    const signature = sourceSignature(currentSources);
    const isCurrent = () => mountedRef.current && requestId === requestIdRef.current;

    setRefreshing(true);
    setError(false);

    const outcome = await resolveRecommendations(currentSources, signature, true, isCurrent);
    if (outcome === null || !isCurrent()) {
      return;
    }
    setRecommendations(outcome.items);
    setLoadedSignature(signature);
    setRefreshing(false);
    setError(outcome.error);
    setUsingCache(outcome.usingCache);
  }, []);

  if (sources.length === 0) {
    return {
      recommendations: [],
      loading: false,
      refreshing: false,
      error: false,
      usingCache: false,
      refresh,
      retry: refresh,
    };
  }

  const loading = loadedSignature !== recommendationSignature;

  return {
    recommendations: loading ? [] : recommendations,
    loading,
    refreshing,
    error: loading ? false : error,
    usingCache: loading ? false : usingCache,
    refresh,
    retry: refresh,
  };
}
