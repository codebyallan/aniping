import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { ui } from "@/i18n";
import {
  cancelUpdateDownload,
  checkForUpdate,
  downloadUpdate,
  getUpdateContext,
  installUpdate,
  parseUpdateError,
  type DownloadProgress,
  type UpdateCheck,
  type UpdateContext,
  type UpdateError,
} from "@/services/native";

export type UpdatePhase =
  | "idle"
  | "checking"
  | "upToDate"
  | "available"
  | "downloading"
  | "ready"
  | "installing"
  | "error";

export const AUTO_UPDATE_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const AUTO_UPDATE_STARTUP_DELAY_MS = 3000;
export const AUTO_UPDATE_POLL_MS = 60 * 60 * 1000;

const LAST_CHECKED_KEY = "aniping:update-last-check";
const NOTIFIED_VERSION_KEY = "aniping:update-notified-version";

type UpdateBusyAction = "check" | "download" | "install";

interface UseUpdaterOptions {
  autoUpdateEnabled: boolean;
  settingsReady: boolean;
}

export interface UpdaterController {
  context: UpdateContext | null;
  contextLoading: boolean;
  contextError: boolean;
  check: UpdateCheck | null;
  phase: UpdatePhase;
  progress: DownloadProgress | null;
  error: UpdateError | null;
  lastCheckedAt: number | null;
  hasUpdate: boolean;
  loadContext: () => Promise<void>;
  checkNow: () => Promise<void>;
  download: () => Promise<void>;
  cancelDownload: () => Promise<void>;
  install: () => Promise<void>;
}

function readStoredString(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStoredString(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage is optional; update checks still work without persistence.
  }
}

function readStoredTimestamp(): number | null {
  const raw = readStoredString(LAST_CHECKED_KEY);
  if (raw === null) {
    return null;
  }
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * Owns update checks, background downloads and installation. Mounted once at
 * the app shell so navigation never interrupts an in-progress download.
 */
export function useUpdater({
  autoUpdateEnabled,
  settingsReady,
}: UseUpdaterOptions): UpdaterController {
  const [context, setContext] = useState<UpdateContext | null>(null);
  const [contextLoading, setContextLoading] = useState(true);
  const [contextError, setContextError] = useState(false);
  const [check, setCheck] = useState<UpdateCheck | null>(null);
  const [phase, setPhase] = useState<UpdatePhase>("idle");
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [error, setError] = useState<UpdateError | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(readStoredTimestamp);

  const mountedRef = useRef(true);
  const busyRef = useRef<UpdateBusyAction | null>(null);
  const checkRef = useRef<UpdateCheck | null>(null);
  const phaseRef = useRef<UpdatePhase>("idle");
  const lastCheckedAtRef = useRef<number | null>(lastCheckedAt);
  const autoUpdateEnabledRef = useRef(autoUpdateEnabled);
  const contextRequestIdRef = useRef(0);
  const downloadOperationIdRef = useRef(0);
  const cancellingRef = useRef(false);
  const previousAutoStateRef = useRef({ ready: false, enabled: false });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const setUpdatePhase = useCallback((next: UpdatePhase): void => {
    phaseRef.current = next;
    if (mountedRef.current) {
      setPhase(next);
    }
  }, []);

  const fetchContext = useCallback(async (): Promise<void> => {
    const requestId = ++contextRequestIdRef.current;
    try {
      const loaded = await getUpdateContext();
      if (!mountedRef.current || requestId !== contextRequestIdRef.current) {
        return;
      }
      setContext(loaded);
      setContextError(false);
    } catch (cause: unknown) {
      console.error("Failed to load update context", cause);
      if (mountedRef.current && requestId === contextRequestIdRef.current) {
        setContextError(true);
      }
    } finally {
      if (mountedRef.current && requestId === contextRequestIdRef.current) {
        setContextLoading(false);
      }
    }
  }, []);

  const loadContext = useCallback(async (): Promise<void> => {
    setContextLoading(true);
    setContextError(false);
    await fetchContext();
  }, [fetchContext]);

  useEffect(() => {
    void Promise.resolve().then(fetchContext);
  }, [fetchContext]);

  const notifyAvailable = useCallback((result: UpdateCheck): void => {
    if (!result.available) {
      return;
    }
    if (readStoredString(NOTIFIED_VERSION_KEY) === result.latestVersion) {
      return;
    }
    writeStoredString(NOTIFIED_VERSION_KEY, result.latestVersion);
    toast.info(ui.updates.availableToast(result.latestVersion));
  }, []);

  const performCheck = useCallback(async (): Promise<UpdateCheck | null> => {
    if (busyRef.current !== null) {
      return null;
    }
    busyRef.current = "check";
    cancellingRef.current = false;
    setUpdatePhase("checking");
    if (mountedRef.current) {
      setError(null);
      setProgress(null);
    }
    try {
      const result = await checkForUpdate();
      if (!mountedRef.current) {
        return result;
      }
      checkRef.current = result;
      setCheck(result);
      setError(null);

      const checkedAt = Date.now();
      lastCheckedAtRef.current = checkedAt;
      writeStoredString(LAST_CHECKED_KEY, String(checkedAt));
      setLastCheckedAt(checkedAt);

      if (!result.available) {
        setUpdatePhase("upToDate");
      } else {
        setUpdatePhase(
          result.downloadedVersion === result.latestVersion ? "ready" : "available",
        );
        notifyAvailable(result);
      }
      return result;
    } catch (cause: unknown) {
      const info = parseUpdateError(cause);
      console.error("Failed to check for updates", cause);
      if (mountedRef.current) {
        setError(info);
        setUpdatePhase("error");
      }
      return null;
    } finally {
      if (busyRef.current === "check") {
        busyRef.current = null;
      }
    }
  }, [notifyAvailable, setUpdatePhase]);

  const performDownload = useCallback(async (): Promise<boolean> => {
    const current = checkRef.current;
    if (
      busyRef.current !== null ||
      current === null ||
      !current.available ||
      !current.canInstall ||
      current.asset === null ||
      current.downloadedVersion === current.latestVersion
    ) {
      return false;
    }

    const operationId = ++downloadOperationIdRef.current;
    busyRef.current = "download";
    cancellingRef.current = false;
    setUpdatePhase("downloading");
    if (mountedRef.current) {
      setError(null);
      setProgress({ downloadedBytes: 0, totalBytes: current.asset.size });
    }

    try {
      const result = await downloadUpdate((update) => {
        if (mountedRef.current && downloadOperationIdRef.current === operationId) {
          setProgress(update);
        }
      });
      if (downloadOperationIdRef.current !== operationId) {
        return false;
      }
      const next = {
        ...current,
        latestVersion: result.version,
        downloadedVersion: result.version,
      };
      checkRef.current = next;
      if (mountedRef.current) {
        setCheck(next);
        setProgress({ downloadedBytes: result.size, totalBytes: result.size });
      }
      setUpdatePhase("ready");
      return true;
    } catch (cause: unknown) {
      if (downloadOperationIdRef.current !== operationId) {
        return false;
      }
      const info = parseUpdateError(cause);
      if (info.code === "downloadCancelled" || cancellingRef.current) {
        if (mountedRef.current) {
          setProgress(null);
          setError(null);
        }
        setUpdatePhase("available");
        return false;
      }
      console.error("Failed to download update", cause);
      if (mountedRef.current) {
        setError(info);
        setProgress(null);
        setUpdatePhase("error");
      }
      return false;
    } finally {
      if (busyRef.current === "download") {
        busyRef.current = null;
      }
      cancellingRef.current = false;
    }
  }, [setUpdatePhase]);

  const performInstall = useCallback(async (): Promise<boolean> => {
    const current = checkRef.current;
    if (
      busyRef.current !== null ||
      current === null ||
      !current.available ||
      current.downloadedVersion !== current.latestVersion
    ) {
      return false;
    }

    busyRef.current = "install";
    setUpdatePhase("installing");
    if (mountedRef.current) {
      setError(null);
    }
    try {
      await installUpdate(current.latestVersion);
      return true;
    } catch (cause: unknown) {
      const info = parseUpdateError(cause);
      console.error("Failed to install update", cause);
      if (info.code === "noDownloadedUpdate" || info.code === "checksumMismatch") {
        const cleared = { ...current, downloadedVersion: null };
        checkRef.current = cleared;
        if (mountedRef.current) {
          setCheck(cleared);
          setProgress(null);
        }
      }
      if (mountedRef.current) {
        setError(info);
      }
      setUpdatePhase("error");
      return false;
    } finally {
      if (busyRef.current === "install") {
        busyRef.current = null;
      }
    }
  }, [setUpdatePhase]);

  const checkNow = useCallback(async (): Promise<void> => {
    await performCheck();
  }, [performCheck]);

  const download = useCallback(async (): Promise<void> => {
    await performDownload();
  }, [performDownload]);

  const cancelDownload = useCallback(async (): Promise<void> => {
    if (busyRef.current !== "download") {
      return;
    }
    cancellingRef.current = true;
    try {
      await cancelUpdateDownload();
    } catch (cause: unknown) {
      cancellingRef.current = false;
      console.error("Failed to cancel update download", cause);
    }
  }, []);

  const install = useCallback(async (): Promise<void> => {
    await performInstall();
  }, [performInstall]);

  const runAutoUpdate = useCallback(async (): Promise<void> => {
    if (!autoUpdateEnabledRef.current || busyRef.current !== null) {
      return;
    }
    const result = await performCheck();
    if (
      !autoUpdateEnabledRef.current ||
      busyRef.current !== null ||
      result === null ||
      !result.available ||
      !result.canInstall ||
      result.asset === null ||
      result.downloadedVersion === result.latestVersion
    ) {
      return;
    }
    await performDownload();
  }, [performCheck, performDownload]);

  useEffect(() => {
    autoUpdateEnabledRef.current = autoUpdateEnabled;
    const previous = previousAutoStateRef.current;
    previousAutoStateRef.current = { ready: settingsReady, enabled: autoUpdateEnabled };
    if (!settingsReady || !autoUpdateEnabled) {
      return;
    }

    const justEnabled = previous.ready && !previous.enabled;
    const lastChecked = lastCheckedAtRef.current;
    const due =
      justEnabled ||
      lastChecked === null ||
      Date.now() - lastChecked >= AUTO_UPDATE_INTERVAL_MS;
    if (!due) {
      return;
    }

    const timer = window.setTimeout(() => {
      void runAutoUpdate();
    }, AUTO_UPDATE_STARTUP_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [autoUpdateEnabled, runAutoUpdate, settingsReady]);

  useEffect(() => {
    autoUpdateEnabledRef.current = autoUpdateEnabled;
    if (!settingsReady || !autoUpdateEnabled) {
      return;
    }
    const interval = window.setInterval(() => {
      if (!autoUpdateEnabledRef.current || busyRef.current !== null) {
        return;
      }
      const lastChecked = lastCheckedAtRef.current;
      if (lastChecked !== null && Date.now() - lastChecked < AUTO_UPDATE_INTERVAL_MS) {
        return;
      }
      void runAutoUpdate();
    }, AUTO_UPDATE_POLL_MS);
    return () => {
      window.clearInterval(interval);
    };
  }, [autoUpdateEnabled, runAutoUpdate, settingsReady]);

  return {
    context,
    contextLoading,
    contextError,
    check,
    phase,
    progress,
    error,
    lastCheckedAt,
    hasUpdate: check?.available === true,
    loadContext,
    checkNow,
    download,
    cancelDownload,
    install,
  };
}
