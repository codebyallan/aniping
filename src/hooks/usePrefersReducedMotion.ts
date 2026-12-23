import { useEffect, useState } from "react";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function readPreference(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

/** Tracks the OS reduced-motion preference and updates when it changes. */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(readPreference);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") {
      return;
    }
    const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
    const update = () => {
      setReduced(mediaQuery.matches);
    };
    update();
    mediaQuery.addEventListener?.("change", update);
    return () => {
      mediaQuery.removeEventListener?.("change", update);
    };
  }, []);

  return reduced;
}
