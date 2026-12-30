import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { ui } from "@/i18n";
import { checkForNewEpisodes } from "@/services/episodeChecker";
import { setCheckInterval } from "@/services/native";
import { loadSettings } from "@/services/repositories/settingsRepository";

export const CHECK_EVENT = "aniping://check";

interface EpisodeCheckerOptions {
  /** Called after a successful check so pages can reload fresh rows. */
  onChecked?: () => void;
  /** Undoes an automatic move to Completed from the notification toast. */
  onUndoAutoComplete?: (id: number) => Promise<void>;
}

export interface EpisodeCheckerController {
  checking: boolean;
  checkNow: () => Promise<void>;
}

/**
 * Runs an initial check, listens for Rust timer and tray "check now" events and
 * syncs the stored interval into the Rust timer. Overlapping checks are skipped.
 */
export function useEpisodeChecker({
  onChecked,
  onUndoAutoComplete,
}: EpisodeCheckerOptions = {}): EpisodeCheckerController {
  const onCheckedRef = useRef(onChecked);
  const onUndoAutoCompleteRef = useRef(onUndoAutoComplete);
  const runningRef = useRef(false);
  const disposedRef = useRef(false);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    onCheckedRef.current = onChecked;
  }, [onChecked]);

  useEffect(() => {
    onUndoAutoCompleteRef.current = onUndoAutoComplete;
  }, [onUndoAutoComplete]);

  const checkNow = useCallback(async (): Promise<void> => {
    if (runningRef.current) {
      return;
    }
    runningRef.current = true;
    setChecking(true);
    try {
      const result = await checkForNewEpisodes();
      if (!disposedRef.current) {
        onCheckedRef.current?.();
        for (const item of result.autoCompleted) {
          const undo = onUndoAutoCompleteRef.current;
          toast.success(ui.completed.autoCompleteToast(item.title), {
            action:
              undo === undefined
                ? undefined
                : {
                    label: ui.common.undo,
                    onClick: () => {
                      void undo(item.id).catch((cause: unknown) => {
                        console.error("Failed to undo automatic completion", cause);
                        toast.error(ui.completed.undoError);
                      });
                    },
                  },
          });
        }
      }
    } catch (cause: unknown) {
      console.error("Episode check failed", cause);
    } finally {
      runningRef.current = false;
      if (!disposedRef.current) {
        setChecking(false);
      }
    }
  }, []);

  useEffect(() => {
    disposedRef.current = false;
    let unlisten: UnlistenFn | undefined;

    loadSettings()
      .then((settings) => setCheckInterval(settings.checkIntervalMinutes))
      .catch((cause: unknown) => {
        console.error("Failed to sync check interval", cause);
      });

    listen(CHECK_EVENT, () => {
      void checkNow();
    })
      .then((stop) => {
        if (disposedRef.current) {
          stop();
        } else {
          unlisten = stop;
        }
      })
      .catch((cause: unknown) => {
        console.error("Failed to listen for check events", cause);
      });

    void checkNow();

    return () => {
      disposedRef.current = true;
      unlisten?.();
    };
  }, [checkNow]);

  return { checking, checkNow };
}
