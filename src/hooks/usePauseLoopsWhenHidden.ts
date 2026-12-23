import { useEffect } from "react";

export const WINDOW_HIDDEN_ATTRIBUTE = "data-window-hidden";

/** Pauses every CSS looped animation while the window is not visible. */
export function usePauseLoopsWhenHidden(): void {
  useEffect(() => {
    const root = document.documentElement;
    const update = () => {
      if (document.visibilityState === "hidden") {
        root.setAttribute(WINDOW_HIDDEN_ATTRIBUTE, "true");
      } else {
        root.removeAttribute(WINDOW_HIDDEN_ATTRIBUTE);
      }
    };

    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      root.removeAttribute(WINDOW_HIDDEN_ATTRIBUTE);
    };
  }, []);
}
