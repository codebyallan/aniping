import { useCallback, useEffect, useRef, useState } from "react";

import {
  countUnreadEpisodeNotifications,
  hideAllDeliveredEpisodeNotifications,
  listDeliveredEpisodeNotifications,
  markEpisodeNotificationRead,
  setEpisodeNotificationHidden,
  type EpisodeNotification,
} from "@/services/repositories/notificationRepository";

export interface NotificationsController {
  notifications: EpisodeNotification[];
  unreadCount: number;
  loading: boolean;
  error: boolean;
  refresh: () => Promise<void>;
  retry: () => Promise<void>;
  markRead: (animeId: number, episodeNumber: number) => Promise<void>;
  hide: (animeId: number, episodeNumber: number) => Promise<void>;
  restore: (animeId: number, episodeNumber: number) => Promise<void>;
  clearAll: () => Promise<void>;
}

export function useNotifications(): NotificationsController {
  const [notifications, setNotifications] = useState<EpisodeNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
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
      const [items, unread] = await Promise.all([
        listDeliveredEpisodeNotifications(),
        countUnreadEpisodeNotifications(),
      ]);
      if (mountedRef.current && requestId === requestIdRef.current) {
        setNotifications(items);
        setUnreadCount(unread);
        setError(false);
        setLoading(false);
      }
    } catch (cause: unknown) {
      if (mountedRef.current && requestId === requestIdRef.current) {
        console.error("Failed to load episode notifications", cause);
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
    void Promise.resolve().then(refresh);
    return () => {
      mountedRef.current = false;
    };
  }, [refresh]);

  const markRead = useCallback(async (animeId: number, episodeNumber: number): Promise<void> => {
    await markEpisodeNotificationRead(animeId, episodeNumber);
    await refresh();
  }, [refresh]);

  const hide = useCallback(async (animeId: number, episodeNumber: number): Promise<void> => {
    await setEpisodeNotificationHidden(animeId, episodeNumber, true);
    await refresh();
  }, [refresh]);

  const restore = useCallback(async (animeId: number, episodeNumber: number): Promise<void> => {
    await setEpisodeNotificationHidden(animeId, episodeNumber, false);
    await refresh();
  }, [refresh]);

  const clearAll = useCallback(async (): Promise<void> => {
    await hideAllDeliveredEpisodeNotifications();
    await refresh();
  }, [refresh]);

  return {
    notifications,
    unreadCount,
    loading,
    error,
    refresh,
    retry,
    markRead,
    hide,
    restore,
    clearAll,
  };
}
