import { useCallback, useEffect, useRef, useState } from "react";

import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { AniListError, getAniListClient } from "@/services/anilist";
import type { AnimeMetadata } from "@/types/domain";

export const QUICK_SEARCH_MIN_CHARS = 3;
export const QUICK_SEARCH_DEBOUNCE_MS = 350;

export type QuickSearchRemoteStatus =
  | "idle"
  | "too-short"
  | "loading"
  | "success"
  | "offline"
  | "rate-limit"
  | "error";

interface SettledRemoteSearch {
  term: string;
  status: "idle" | "success" | "offline" | "rate-limit" | "error";
  results: AnimeMetadata[];
}

const INITIAL_SETTLED: SettledRemoteSearch = {
  term: "",
  status: "idle",
  results: [],
};

export interface QuickSearchController {
  query: string;
  setQuery: (value: string) => void;
  trimmedQuery: string;
  remoteResults: AnimeMetadata[];
  remoteStatus: QuickSearchRemoteStatus;
  isOnline: boolean;
  retry: () => void;
  reset: () => void;
}

/**
 * Debounced AniList quick-search hook with min-char gating, offline awareness,
 * AbortController cancellation, and rate-limit error reporting.
 */
export function useQuickSearch(open: boolean): QuickSearchController {
  const isOnline = useOnlineStatus();
  const [query, setQueryState] = useState("");
  const [retryToken, setRetryToken] = useState(0);
  const [settled, setSettled] = useState<SettledRemoteSearch>(INITIAL_SETTLED);

  const trimmedQuery = query.trim();
  const debouncedTerm = useDebouncedValue(trimmedQuery, QUICK_SEARCH_DEBOUNCE_MS);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open || !isOnline || trimmedQuery.length < QUICK_SEARCH_MIN_CHARS) {
      return;
    }
    if (debouncedTerm !== trimmedQuery) {
      return;
    }

    const controller = new AbortController();
    const requestId = ++requestIdRef.current;

    getAniListClient()
      .search(trimmedQuery, 1, { signal: controller.signal })
      .then((response) => {
        if (controller.signal.aborted || !mountedRef.current || requestId !== requestIdRef.current) {
          return;
        }
        setSettled({
          term: trimmedQuery,
          status: "success",
          results: response.results,
        });
      })
      .catch((cause: unknown) => {
        if (
          controller.signal.aborted ||
          !mountedRef.current ||
          requestId !== requestIdRef.current ||
          (cause instanceof AniListError && cause.kind === "aborted")
        ) {
          return;
        }

        if (cause instanceof AniListError && cause.kind === "rate-limit") {
          setSettled({ term: trimmedQuery, status: "rate-limit", results: [] });
          return;
        }

        if (
          (cause instanceof AniListError && cause.kind === "network") &&
          typeof navigator !== "undefined" &&
          !navigator.onLine
        ) {
          setSettled({ term: trimmedQuery, status: "offline", results: [] });
          return;
        }

        console.error("Quick search AniList request failed", cause);
        setSettled({ term: trimmedQuery, status: "error", results: [] });
      });

    return () => {
      controller.abort();
    };
  }, [open, trimmedQuery, debouncedTerm, isOnline, retryToken]);

  const setQuery = useCallback((value: string) => {
    setQueryState(value);
  }, []);

  const retry = useCallback(() => {
    setSettled(INITIAL_SETTLED);
    setRetryToken((token) => token + 1);
  }, []);

  const reset = useCallback(() => {
    requestIdRef.current += 1;
    setQueryState("");
    setSettled(INITIAL_SETTLED);
  }, []);

  let remoteStatus: QuickSearchRemoteStatus;
  if (trimmedQuery.length === 0) {
    remoteStatus = "idle";
  } else if (trimmedQuery.length < QUICK_SEARCH_MIN_CHARS) {
    remoteStatus = "too-short";
  } else if (!isOnline) {
    remoteStatus = "offline";
  } else if (settled.term === trimmedQuery && settled.status !== "idle") {
    remoteStatus = settled.status;
  } else {
    remoteStatus = "loading";
  }

  const remoteResults = remoteStatus === "success" ? settled.results : [];

  return {
    query,
    setQuery,
    trimmedQuery,
    remoteResults,
    remoteStatus,
    isOnline,
    retry,
    reset,
  };
}
