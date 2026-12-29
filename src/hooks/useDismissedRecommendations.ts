import { useCallback, useEffect, useRef, useState } from "react";

import {
  dismissRecommendation,
  listDismissedRecommendations,
  restoreDismissedRecommendation,
} from "@/services/repositories/recommendationRepository";
import type { DismissedRecommendation } from "@/types/recommendations";

export interface DismissedRecommendationsController {
  dismissed: DismissedRecommendation[];
  loading: boolean;
  error: boolean;
  refresh: () => Promise<void>;
  retry: () => Promise<void>;
  dismiss: (animeId: number, titleRomaji: string, titleEnglish: string | null) => Promise<void>;
  restore: (animeId: number) => Promise<void>;
}

export function useDismissedRecommendations(): DismissedRecommendationsController {
  const [dismissed, setDismissed] = useState<DismissedRecommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const requestId = ++requestIdRef.current;
    listDismissedRecommendations()
      .then((list) => {
        if (mountedRef.current && requestId === requestIdRef.current) {
          setDismissed(list);
          setError(false);
          setLoading(false);
        }
      })
      .catch((cause: unknown) => {
        if (mountedRef.current && requestId === requestIdRef.current) {
          console.error("Failed to load dismissed recommendations", cause);
          setError(true);
          setLoading(false);
        }
      });
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
    };
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    const requestId = ++requestIdRef.current;
    try {
      const list = await listDismissedRecommendations();
      if (mountedRef.current && requestId === requestIdRef.current) {
        setDismissed(list);
        setError(false);
        setLoading(false);
      }
    } catch (cause: unknown) {
      if (mountedRef.current && requestId === requestIdRef.current) {
        console.error("Failed to load dismissed recommendations", cause);
        setError(true);
        setLoading(false);
      }
    }
  }, []);

  const retry = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(false);
    await refresh();
  }, [refresh]);

  const dismiss = useCallback(
    async (animeId: number, titleRomaji: string, titleEnglish: string | null): Promise<void> => {
      await dismissRecommendation(
        { animeId, titleRomaji, titleEnglish },
        Math.floor(Date.now() / 1000),
      );
      await refresh();
    },
    [refresh],
  );

  const restore = useCallback(
    async (animeId: number): Promise<void> => {
      await restoreDismissedRecommendation(animeId);
      await refresh();
    },
    [refresh],
  );

  return { dismissed, loading, error, refresh, retry, dismiss, restore };
}
