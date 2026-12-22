import { useCallback, useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";

function reportWindowError(action: string, error: unknown): void {
  console.error(`Failed to ${action} the main window:`, error);
}

export function useWindowControls() {
  const [appWindow] = useState(getCurrentWindow);
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;

    const updateMaximizedState = async () => {
      try {
        const maximized = await appWindow.isMaximized();
        if (active) {
          setIsMaximized(maximized);
        }
      } catch (error) {
        if (active) {
          reportWindowError("read maximize state for", error);
        }
      }
    };

    void updateMaximizedState();
    void appWindow
      .onResized(() => {
        void updateMaximizedState();
      })
      .then((stopListening) => {
        if (active) {
          unlisten = stopListening;
        } else {
          stopListening();
        }
      })
      .catch((error: unknown) => {
        if (active) {
          reportWindowError("listen for window resizing", error);
        }
      });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [appWindow]);

  const minimize = useCallback(() => {
    void appWindow.minimize().catch((error: unknown) => {
      reportWindowError("minimize", error);
    });
  }, [appWindow]);

  const toggleMaximize = useCallback(() => {
    void appWindow
      .toggleMaximize()
      .then(async () => {
        setIsMaximized(await appWindow.isMaximized());
      })
      .catch((error: unknown) => {
        reportWindowError("toggle maximize for", error);
      });
  }, [appWindow]);

  const close = useCallback(() => {
    void appWindow.close().catch((error: unknown) => {
      reportWindowError("close", error);
    });
  }, [appWindow]);

  const startDragging = useCallback(() => {
    void appWindow.startDragging().catch((error: unknown) => {
      reportWindowError("start dragging", error);
    });
  }, [appWindow]);

  return { isMaximized, minimize, toggleMaximize, close, startDragging };
}
