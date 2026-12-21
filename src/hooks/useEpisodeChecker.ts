import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useEffect, useRef } from "react";

import { checkForNewEpisodes } from "@/services/episodeChecker";
import { setCheckInterval } from "@/services/native";
import { loadSettings } from "@/services/repositories/settingsRepository";

export const CHECK_EVENT = "aniping://check";

interface EpisodeCheckerOptions {
  /** Called after a successful check so pages can reload fresh rows. */
  onChecked?: () => void;
}

/**
 * Runs an initial check, listens for Rust timer and tray "check now" events and
 * syncs the stored interval into the Rust timer. Overlapping checks are skipped.
 */
export function useEpisodeChecker({ onChecked }: EpisodeCheckerOptions = {}): void {
  const onCheckedRef = useRef(onChecked);
  const runningRef = useRef(false);

  useEffect(() => {
    onCheckedRef.current = onChecked;
  }, [onChecked]);

  useEffect(() => {
    let disposed = false;
    let unlisten: UnlistenFn | undefined;

    async function runCheck(): Promise<void> {
      if (runningRef.current) {
        return;
      }
      runningRef.current = true;
      try {
        await checkForNewEpisodes();
        if (!disposed) {
          onCheckedRef.current?.();
        }
      } catch (cause: unknown) {
        console.error("Episode check failed", cause);
      } finally {
        runningRef.current = false;
      }
    }

    loadSettings()
      .then((settings) => setCheckInterval(settings.checkIntervalMinutes))
      .catch((cause: unknown) => {
        console.error("Failed to sync check interval", cause);
      });

    listen(CHECK_EVENT, () => {
      void runCheck();
    })
      .then((stop) => {
        if (disposed) {
          stop();
        } else {
          unlisten = stop;
        }
      })
      .catch((cause: unknown) => {
        console.error("Failed to listen for check events", cause);
      });

    void runCheck();

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
}
