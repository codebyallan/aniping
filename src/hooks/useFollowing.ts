import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { ui } from "@/i18n";
import { primaryTitle } from "@/lib/anime";
import { followBaselineEpisode } from "@/services/episodes";
import {
  clearAnimeCompletion,
  followAnime,
  listCompleted,
  listFollowing,
  setAnimeCompleted,
  setAnimeFavorite,
  setAnimeLastWatchedEpisode,
  setAnimeNotificationDelay,
  setAnimeNotificationsMuted,
  setManualWatchLink,
  unfollowAnime,
} from "@/services/repositories/animeRepository";
import {
  airedEpisodeLimit,
  clampWatchedEpisode,
  completionAfterProgressChange,
} from "@/services/watchProgress";
import type {
  Anime,
  AnimeMetadata,
  ManualWatchLink,
  NotificationDelayMinutes,
} from "@/types/domain";

export interface FollowingController {
  following: Anime[];
  completed: Anime[];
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
  moveToCompleted: (id: number, markAllWatched: boolean) => Promise<void>;
  removeFromCompleted: (id: number) => Promise<void>;
  undoCompletion: (id: number) => Promise<void>;
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

interface AnimeLists {
  following: Anime[];
  completed: Anime[];
}

async function loadAnimeLists(): Promise<AnimeLists> {
  const [following, completed] = await Promise.all([listFollowing(), listCompleted()]);
  return { following, completed };
}

/**
 * Owns the followed and completed anime lists. Every mutation persists first
 * and then reloads from SQLite, so the UI always reflects what is actually stored.
 */
export function useFollowing(): FollowingController {
  const [following, setFollowing] = useState<Anime[]>([]);
  const [completed, setCompleted] = useState<Anime[]>([]);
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

  const applyLists = useCallback((lists: AnimeLists) => {
    setFollowing(lists.following);
    setCompleted(lists.completed);
    setError(false);
    setLoading(false);
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    const requestId = ++requestIdRef.current;
    try {
      const lists = await loadAnimeLists();
      if (mountedRef.current && requestId === requestIdRef.current) {
        applyLists(lists);
      }
    } catch (cause: unknown) {
      if (mountedRef.current && requestId === requestIdRef.current) {
        console.error("Failed to load followed anime", cause);
        setError(true);
        setLoading(false);
      }
    }
  }, [applyLists]);

  const retry = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(false);
    await refresh();
  }, [refresh]);

  useEffect(() => {
    mountedRef.current = true;
    const requestId = ++requestIdRef.current;
    loadAnimeLists()
      .then((lists) => {
        if (mountedRef.current && requestId === requestIdRef.current) {
          applyLists(lists);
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
  }, [applyLists]);

  const undoCompletion = useCallback(
    async (id: number): Promise<void> => {
      await clearAnimeCompletion(id, nowSeconds(), true);
      await refresh();
    },
    [refresh],
  );

  const handleUndoCompletion = useCallback(
    (id: number): void => {
      void undoCompletion(id).catch((cause: unknown) => {
        console.error("Failed to undo completion", cause);
        toast.error(ui.completed.undoError);
      });
    },
    [undoCompletion],
  );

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
      const now = nowSeconds();
      const current = [...following, ...completed].find((anime) => anime.id === id);
      const transition = current ? completionAfterProgressChange(current, episode) : "none";
      await setAnimeLastWatchedEpisode(id, episode, now);
      if (transition === "complete") {
        await setAnimeCompleted(id, "auto", now);
      } else if (transition === "clear") {
        await clearAnimeCompletion(id, now, false);
      }
      await refresh();
      if (transition === "complete" && current !== undefined) {
        toast.success(ui.completed.autoCompleteToast(primaryTitle(current)), {
          action: {
            label: ui.common.undo,
            onClick: () => {
              handleUndoCompletion(id);
            },
          },
        });
      }
    },
    [completed, following, handleUndoCompletion, refresh],
  );

  const saveManualLink = useCallback(
    async (id: number, link: ManualWatchLink | null): Promise<void> => {
      await setManualWatchLink(id, link, nowSeconds());
      await refresh();
    },
    [refresh],
  );

  const moveToCompleted = useCallback(
    async (id: number, markAllWatched: boolean): Promise<void> => {
      const now = nowSeconds();
      const current = [...following, ...completed].find((anime) => anime.id === id);
      if (current === undefined) {
        throw new Error("Anime must be followed to complete");
      }
      if (markAllWatched) {
        const limit = airedEpisodeLimit(current) ?? current.totalEpisodes;
        if (limit !== null) {
          const target = clampWatchedEpisode(limit, current);
          if (target > current.lastWatchedEpisode) {
            await setAnimeLastWatchedEpisode(id, target, now);
          }
        }
      }
      await setAnimeCompleted(id, "manual", now);
      await refresh();
      toast.success(ui.completed.completeToast(primaryTitle(current)), {
        action: {
          label: ui.common.undo,
          onClick: () => {
            handleUndoCompletion(id);
          },
        },
      });
    },
    [completed, following, handleUndoCompletion, refresh],
  );

  const removeFromCompleted = useCallback(
    async (id: number): Promise<void> => {
      const current = completed.find((anime) => anime.id === id);
      await clearAnimeCompletion(id, nowSeconds(), true);
      await refresh();
      if (current !== undefined) {
        const restoreAt = current.completedAt ?? nowSeconds();
        toast.success(ui.completed.removeToast(primaryTitle(current)), {
          action: {
            label: ui.common.undo,
            onClick: () => {
              void (async () => {
                try {
                  await setAnimeCompleted(id, "manual", restoreAt);
                  await refresh();
                } catch (cause: unknown) {
                  console.error("Failed to undo removal from completed", cause);
                  toast.error(ui.completed.undoError);
                }
              })();
            },
          },
        });
      }
    },
    [completed, refresh],
  );

  return {
    following,
    completed,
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
    moveToCompleted,
    removeFromCompleted,
    undoCompletion,
  };
}
