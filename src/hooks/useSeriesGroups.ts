import { useCallback, useEffect, useRef, useState } from "react";

import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { buildSeriesGroups } from "@/lib/seriesGroups";
import type { EditableSeriesGroup } from "@/lib/seriesGroupEdits";
import { getAniListClient } from "@/services/anilist";
import {
  listSeriesGroups,
  replaceAutomaticSeriesGroups,
  replaceSeriesGroups,
  type StoredSeriesGroup,
} from "@/services/repositories/seriesGroupRepository";
import { loadSeriesRelationships } from "@/services/seriesRelationships";
import type { Anime } from "@/types/domain";

export interface SeriesGroupsController {
  groups: StoredSeriesGroup[];
  loading: boolean;
  error: boolean;
  refresh: () => Promise<void>;
  saveGroups: (groups: readonly EditableSeriesGroup[]) => Promise<void>;
}

function currentAnime(following: readonly Anime[], completed: readonly Anime[]): Anime[] {
  const byId = new Map<number, Anime>();
  for (const anime of [...following, ...completed]) {
    byId.set(anime.id, anime);
  }
  return [...byId.values()];
}

/** Reconciles persisted groups against cached and current AniList story relations. */
export function useSeriesGroups(
  following: readonly Anime[],
  completed: readonly Anime[],
): SeriesGroupsController {
  const [groups, setGroups] = useState<StoredSeriesGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const online = useOnlineStatus();
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);
  const hasLoadedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
    };
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    const requestId = ++requestIdRef.current;
    if (!hasLoadedRef.current) {
      setLoading(true);
    }
    setError(false);

    try {
      const savedGroups = await listSeriesGroups();
      if (!mountedRef.current || requestId !== requestIdRef.current) {
        return;
      }
      setGroups(savedGroups);
      hasLoadedRef.current = true;
      setLoading(false);

      if (!online) {
        return;
      }

      const activeAnime = currentAnime(following, completed);
      const groupsToPersist =
        activeAnime.length < 2
          ? []
          : buildSeriesGroups(
              activeAnime.map(({ id, seasonYear }) => ({ id, seasonYear })),
              await loadSeriesRelationships(
                activeAnime.map((entry) => entry.id),
                (ids) => getAniListClient().fetchRelationsByIds(ids),
              ),
            );
      await replaceAutomaticSeriesGroups(
        groupsToPersist,
        new Map(activeAnime.map((entry) => [entry.id, entry])),
        Math.floor(Date.now() / 1000),
      );
      const refreshedGroups = await listSeriesGroups();
      if (mountedRef.current && requestId === requestIdRef.current) {
        setGroups(refreshedGroups);
      }
    } catch (cause: unknown) {
      if (mountedRef.current && requestId === requestIdRef.current) {
        console.error("Failed to refresh anime series groups", cause);
        setError(true);
      }
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [following, completed, online]);

  const saveGroups = useCallback(async (nextGroups: readonly EditableSeriesGroup[]) => {
    const requestId = ++requestIdRef.current;
    await replaceSeriesGroups(nextGroups, Math.floor(Date.now() / 1000));
    const savedGroups = await listSeriesGroups();
    if (mountedRef.current && requestId === requestIdRef.current) {
      setGroups(savedGroups);
      setError(false);
      setLoading(false);
      hasLoadedRef.current = true;
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(refresh);
  }, [refresh]);

  return { groups, loading, error, refresh, saveGroups };
}
