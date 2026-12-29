import { useCallback, useEffect, useRef, useState } from "react";

export const SCROLLBAR_HIDE_DELAY_MS = 1000;

export interface AutoHideScrollbarState {
  visible: boolean;
  dragging: boolean;
  show: () => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onPointerDown: () => void;
  onPointerUp: () => void;
}

/** Shows a scrollbar during scrolling or pointer interaction and fades it after a delay. */
export function useAutoHideScrollbar(): AutoHideScrollbarState {
  const [visible, setVisible] = useState(false);
  const [dragging, setDragging] = useState(false);
  const hoveringRef = useRef(false);
  const draggingRef = useRef(false);
  const hideTimerRef = useRef<number | null>(null);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    clearHideTimer();
    if (hoveringRef.current || draggingRef.current) {
      return;
    }
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      if (!hoveringRef.current && !draggingRef.current) {
        setVisible(false);
      }
    }, SCROLLBAR_HIDE_DELAY_MS);
  }, [clearHideTimer]);

  const show = useCallback(() => {
    setVisible(true);
    scheduleHide();
  }, [scheduleHide]);

  const onPointerEnter = useCallback(() => {
    hoveringRef.current = true;
    clearHideTimer();
    setVisible(true);
  }, [clearHideTimer]);

  const onPointerLeave = useCallback(() => {
    hoveringRef.current = false;
    scheduleHide();
  }, [scheduleHide]);

  const onPointerDown = useCallback(() => {
    draggingRef.current = true;
    setDragging(true);
    clearHideTimer();
    setVisible(true);
  }, [clearHideTimer]);

  const onPointerUp = useCallback(() => {
    draggingRef.current = false;
    setDragging(false);
    scheduleHide();
  }, [scheduleHide]);

  useEffect(() => clearHideTimer, [clearHideTimer]);

  return {
    visible,
    dragging,
    show,
    onPointerEnter,
    onPointerLeave,
    onPointerDown,
    onPointerUp,
  };
}
