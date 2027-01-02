import { useCallback, useEffect, useRef, useState } from "react";

import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { getAniListClient } from "@/services/anilist";
import type { AnimeMetadata } from "@/types/domain";

const SEARCH_DEBOUNCE_MS = 400;

export interface AnimeSearchController {
  query: string;
  setQuery: (value: string) => void;
  results: AnimeMetadata[];
  loading: boolean;
  loadingMore: boolean;
  error: boolean;
  loadMoreError: boolean;
  hasNextPage: boolean;
  searchedTerm: string;
  retry: () => void;
  loadMore: () => Promise<void>;
}

interface SettledSearch {
  term: string;
  status: "idle" | "success" | "error";
  results: AnimeMetadata[];
  hasNextPage: boolean;
  page: number;
}

const INITIAL_RESULT: SettledSearch = {
  term: "",
  status: "idle",
  results: [],
  hasNextPage: false,
  page: 0,
};

/**
 * Debounced AniList search with stale-response protection and pagination.
 *
 * Loading is derived: while the trimmed query differs from the term of the last
 * settled request, the hook reports `loading`. Only the newest request may
 * update the settled result; older responses are discarded.
 */
export function useAnimeSearch(initialQuery = ""): AnimeSearchController {
  const [query, setQueryState] = useState(initialQuery);
  const [retryToken, setRetryToken] = useState(0);
  const [settled, setSettled] = useState<SettledSearch>(INITIAL_RESULT);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const debouncedQuery = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const term = debouncedQuery.trim();
    const requestId = ++requestIdRef.current;

    if (term.length === 0) {
      return;
    }

    getAniListClient()
      .search(term, 1)
      .then((result) => {
        if (!mountedRef.current || requestId !== requestIdRef.current) {
          return;
        }
        setSettled({
          term,
          status: "success",
          results: result.results,
          hasNextPage: result.hasNextPage,
          page: 1,
        });
      })
      .catch((cause: unknown) => {
        if (!mountedRef.current || requestId !== requestIdRef.current) {
          return;
        }
        console.error("AniList search failed", cause);
        setSettled({ term, status: "error", results: [], hasNextPage: false, page: 0 });
      });
  }, [debouncedQuery, retryToken]);

  const trimmedQuery = query.trim();
  const loading = trimmedQuery.length > 0 && settled.term !== trimmedQuery;
  const matchesSettled = trimmedQuery.length > 0 && settled.term === trimmedQuery;
  const error = matchesSettled && settled.status === "error";
  const succeeded = matchesSettled && settled.status === "success";
  const results = succeeded ? settled.results : [];
  const hasNextPage = succeeded ? settled.hasNextPage : false;
  const searchedTerm = trimmedQuery.length === 0 ? "" : settled.term;

  const setQuery = useCallback((value: string) => {
    setQueryState(value);
    setLoadingMore(false);
    setLoadMoreError(false);
  }, []);

  const retry = useCallback(() => {
    setLoadingMore(false);
    setLoadMoreError(false);
    setSettled((previous) => ({ ...previous, term: "", status: "idle" }));
    setRetryToken((token) => token + 1);
  }, []);

  const loadMore = useCallback(async (): Promise<void> => {
    if (!hasNextPage || loading || loadingMore || settled.status !== "success") {
      return;
    }

    const term = settled.term;
    const nextPage = settled.page + 1;
    const requestId = requestIdRef.current;
    setLoadingMore(true);
    setLoadMoreError(false);

    try {
      const result = await getAniListClient().search(term, nextPage);
      if (!mountedRef.current || requestId !== requestIdRef.current) {
        return;
      }
      setSettled((previous) => {
        if (previous.term !== term) {
          return previous;
        }
        const seen = new Set(previous.results.map((anime) => anime.id));
        const fresh = result.results.filter((anime) => !seen.has(anime.id));
        return {
          ...previous,
          results: [...previous.results, ...fresh],
          hasNextPage: result.hasNextPage,
          page: nextPage,
        };
      });
      if (mountedRef.current && requestId === requestIdRef.current) {
        setLoadingMore(false);
      }
    } catch (cause: unknown) {
      if (!mountedRef.current || requestId !== requestIdRef.current) {
        return;
      }
      console.error("AniList pagination failed", cause);
      setLoadingMore(false);
      setLoadMoreError(true);
    }
  }, [hasNextPage, loading, loadingMore, settled.term, settled.page, settled.status]);

  return {
    query,
    setQuery,
    results,
    loading,
    loadingMore,
    error,
    loadMoreError,
    hasNextPage,
    searchedTerm,
    retry,
    loadMore,
  };
}
