import { useCallback, useEffect, useRef, useState } from "react";

import { setLanguage, type Language } from "@/i18n";
import { setAutostart, setCheckInterval, setTrayLanguage } from "@/services/native";
import { loadSettings, saveSetting } from "@/services/repositories/settingsRepository";
import { DEFAULT_SETTINGS, type Platform, type Settings } from "@/types/settings";

export type SettingsUpdate =
  | { key: "language"; value: Language }
  | { key: "notificationsEnabled"; value: boolean }
  | { key: "notifyOnlyFavorites"; value: boolean }
  | { key: "notificationDelayMinutes"; value: Settings["notificationDelayMinutes"] }
  | { key: "checkIntervalMinutes"; value: Settings["checkIntervalMinutes"] }
  | { key: "preferredPlatforms"; value: Platform[] }
  | { key: "startWithSystem"; value: boolean }
  | { key: "autoUpdate"; value: boolean };

export interface SettingsController {
  settings: Settings;
  loading: boolean;
  error: boolean;
  savingKey: keyof Settings | null;
  refresh: () => Promise<void>;
  retry: () => Promise<void>;
  update: (change: SettingsUpdate) => Promise<void>;
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

/**
 * Owns settings. Every change is persisted first and only then applied to
 * state, so the UI always reflects what is stored. Autostart is updated before
 * the setting is saved and rolled back if the save fails.
 */
export function useSettings(): SettingsController {
  const [settings, setSettings] = useState<Settings>({ ...DEFAULT_SETTINGS });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [savingKey, setSavingKey] = useState<keyof Settings | null>(null);
  const settingsRef = useRef<Settings>(settings);
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    try {
      const loaded = await loadSettings();
      if (!mountedRef.current || requestId !== requestIdRef.current) {
        return;
      }
      settingsRef.current = loaded;
      setSettings(loaded);
      setLanguage(loaded.language);
      void setTrayLanguage(loaded.language).catch((cause: unknown) => {
        console.error("Failed to sync tray language", cause);
      });
      setError(false);
      setLoading(false);
      try {
        await setCheckInterval(loaded.checkIntervalMinutes);
      } catch (cause: unknown) {
        console.error("Failed to sync check interval", cause);
      }
    } catch (cause: unknown) {
      if (mountedRef.current && requestId === requestIdRef.current) {
        console.error("Failed to load settings", cause);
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
    const requestId = ++requestIdRef.current;
    loadSettings()
      .then((loaded) => {
        if (!mountedRef.current || requestId !== requestIdRef.current) {
          return;
        }
        settingsRef.current = loaded;
        setSettings(loaded);
        setLanguage(loaded.language);
        setTrayLanguage(loaded.language).catch((cause: unknown) => {
          console.error("Failed to sync tray language", cause);
        });
        setError(false);
        setLoading(false);
        setCheckInterval(loaded.checkIntervalMinutes).catch((cause: unknown) => {
          console.error("Failed to sync check interval", cause);
        });
      })
      .catch((cause: unknown) => {
        if (mountedRef.current && requestId === requestIdRef.current) {
          console.error("Failed to load settings", cause);
          setError(true);
          setLoading(false);
        }
      });
  }, []);

  const update = useCallback(async (change: SettingsUpdate): Promise<void> => {
    function apply(patch: Partial<Settings>): void {
      const next = { ...settingsRef.current, ...patch };
      settingsRef.current = next;
      if (mountedRef.current) {
        setSettings(next);
      }
    }

    setSavingKey(change.key);
    try {
      switch (change.key) {
        case "language":
          await saveSetting("language", change.value, nowSeconds());
          apply({ language: change.value });
          setLanguage(change.value);
          try {
            await setTrayLanguage(change.value);
          } catch (cause: unknown) {
            console.error("Failed to sync tray language", cause);
          }
          break;
        case "notificationsEnabled":
          await saveSetting("notificationsEnabled", change.value, nowSeconds());
          apply({ notificationsEnabled: change.value });
          break;
        case "notifyOnlyFavorites":
          await saveSetting("notifyOnlyFavorites", change.value, nowSeconds());
          apply({ notifyOnlyFavorites: change.value });
          break;
        case "notificationDelayMinutes":
          await saveSetting("notificationDelayMinutes", change.value, nowSeconds());
          apply({ notificationDelayMinutes: change.value });
          break;
        case "checkIntervalMinutes":
          await saveSetting("checkIntervalMinutes", change.value, nowSeconds());
          apply({ checkIntervalMinutes: change.value });
          try {
            await setCheckInterval(change.value);
          } catch (cause: unknown) {
            console.error("Failed to sync check interval", cause);
          }
          break;
        case "preferredPlatforms":
          await saveSetting("preferredPlatforms", change.value, nowSeconds());
          apply({ preferredPlatforms: change.value });
          break;
        case "autoUpdate":
          await saveSetting("autoUpdate", change.value, nowSeconds());
          apply({ autoUpdate: change.value });
          break;
        case "startWithSystem": {
          const previous = settingsRef.current.startWithSystem;
          await setAutostart(change.value);
          try {
            await saveSetting("startWithSystem", change.value, nowSeconds());
          } catch (cause: unknown) {
            try {
              await setAutostart(previous);
            } catch (rollbackCause: unknown) {
              console.error("Failed to roll back autostart", rollbackCause);
            }
            throw cause;
          }
          apply({ startWithSystem: change.value });
          break;
        }
      }
    } finally {
      if (mountedRef.current) {
        setSavingKey(null);
      }
    }
  }, []);

  return { settings, loading, error, savingKey, refresh, retry, update };
}
