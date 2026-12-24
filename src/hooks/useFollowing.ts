import { useCallback, useEffect, useRef, useState } from "react";

import { followBaselineEpisode } from "@/services/episodes";
import {
  followAnime,
  listFollowing,
  setAnimeFavorite,
  setAnimeLastWatchedEpisode,
  setAnimeNotificationDelay,
  setAnimeNotificationsMuted,
  setManualWatchLink,
  unfollowAnime,
} from "@/services/repositories/animeRepository";
import type {
  Anime,
  AnimeMetadata,
  ManualWatchLink,
  NotificationDelayMinutes,
} from "@/types/domain";

export interface FollowingController {
  following: Anime[];
  loading: boolean;
  error: boolean;
  refresh: () => Promise<void>;
  retry: () => Promise<void>;
  follow: (anime: AnimeMetadata) => Promise<void>;
  unfollow: (id: number) => Promise<void>;
  setFavorite: (id: number, isFavorite: boolean) => Promise<void>;
  setNotificationsMuted: (id: number, notificationsMuted: boolean) => Promise<void>;
  setNotificationDelay: (id: number, delayMinutes: NotificationDelayMinutes | null) => Promise<void>;
  setLastWatchedEpisode: (id: number, episode: number) => Promise<void>;
  saveManualLink: (id: number, link: ManualWatchLink | null) => Promise<void>;
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

/**
 * Owns the followed-anime list. Every mutation persists first and then reloads
 * from SQLite, so the UI always reflects what is actually stored.
 */
export function useFollowing(): FollowingController {
  const [following, setFollowing] = useState<Anime[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    const requestId = ++requestIdRef.current;
    try {
      const list = await listFollowing();
      if (mountedRef.current && requestId === requestIdRef.current) {
        setFollowing(list);
        setError(false);
        setLoading(false);
      }
    } catch (cause: unknown) {
      if (mountedRef.current && requestId === requestIdRef.current) {
        console.error("Failed to load followed anime", cause);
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

  useEffect(() => {
    mountedRef.current = true;
    const requestId = ++requestIdRef.current;
    listFollowing()
      .then((list) => {
        if (mountedRef.current && requestId === requestIdRef.current) {
          setFollowing(list);
          setError(false);
          setLoading(false);
        }
      })
      .catch((cause: unknown) => {
        if (mountedRef.current && requestId === requestIdRef.current) {
          console.error("Failed to load followed anime", cause);
          setError(true);
          setLoading(false);
        }
      });
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const follow = useCallback(
    async (anime: AnimeMetadata): Promise<void> => {
      const now = nowSeconds();
      await followAnime(anime, { followedAt: now, followedAtEpisode: followBaselineEpisode(anime) });
      await refresh();
    },
    [refresh],
  );

  const unfollow = useCallback(
    async (id: number): Promise<void> => {
      await unfollowAnime(id, nowSeconds());
      await refresh();
    },
    [refresh],
  );

  const setFavorite = useCallback(
    async (id: number, isFavorite: boolean): Promise<void> => {
      await setAnimeFavorite(id, isFavorite, nowSeconds());
      await refresh();
    },
    [refresh],
  );

  const setNotificationsMuted = useCallback(
    async (id: number, notificationsMuted: boolean): Promise<void> => {
      await setAnimeNotificationsMuted(id, notificationsMuted, nowSeconds());
      await refresh();
    },
    [refresh],
  );

  const setNotificationDelay = useCallback(
    async (id: number, delayMinutes: NotificationDelayMinutes | null): Promise<void> => {
      await setAnimeNotificationDelay(id, delayMinutes, nowSeconds());
      await refresh();
    },
    [refresh],
  );

  const setLastWatchedEpisode = useCallback(
    async (id: number, episode: number): Promise<void> => {
      await setAnimeLastWatchedEpisode(id, episode, nowSeconds());
      await refresh();
    },
    [refresh],
  );

  const saveManualLink = useCallback(
    async (id: number, link: ManualWatchLink | null): Promise<void> => {
      await setManualWatchLink(id, link, nowSeconds());
      await refresh();
    },
    [refresh],
  );

  return {
    following,
    loading,
    error,
    refresh,
    retry,
    follow,
    unfollow,
    setFavorite,
    setNotificationsMuted,
    setNotificationDelay,
    setLastWatchedEpisode,
    saveManualLink,
  };
}
