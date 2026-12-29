import type * as React from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import { useAutoHideScrollbar } from "@/hooks/useAutoHideScrollbar";

const SCROLLBAR_PADDING = 2;
const SCROLLBAR_HOT_ZONE_PX = 12;
const MIN_THUMB_HEIGHT = 18;

interface ScrollbarGeometry {
  thumbHeight: number;
  thumbOffset: number;
  maxScrollTop: number;
  maxThumbOffset: number;
}

const EMPTY_GEOMETRY: ScrollbarGeometry = {
  thumbHeight: 0,
  thumbOffset: 0,
  maxScrollTop: 0,
  maxThumbOffset: 0,
};

function setViewportScrollTop(viewport: HTMLElement, scrollTop: number): void {
  viewport.scrollTop = scrollTop;
}

interface OverlayScrollbarProps {
  viewport: HTMLElement | null;
}

/**
 * Lightweight overlay scrollbar for native scroll containers whose internal
 * scrolling must remain intact (such as the Radix Select viewport).
 */
function OverlayScrollbar({ viewport }: OverlayScrollbarProps) {
  const {
    visible,
    dragging,
    show,
    onPointerEnter,
    onPointerLeave,
    onPointerDown,
    onPointerUp,
  } = useAutoHideScrollbar();
  const [geometry, setGeometry] = useState<ScrollbarGeometry>(EMPTY_GEOMETRY);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const edgeHoverRef = useRef(false);

  const measure = useCallback(() => {
    if (viewport === null) {
      setGeometry(EMPTY_GEOMETRY);
      return;
    }
    const clientHeight = viewport.clientHeight;
    const scrollHeight = viewport.scrollHeight;
    if (clientHeight <= 0 || scrollHeight <= clientHeight) {
      setGeometry(EMPTY_GEOMETRY);
      return;
    }
    const trackHeight = Math.max(1, clientHeight - SCROLLBAR_PADDING * 2);
    const thumbHeight = Math.min(
      trackHeight,
      Math.max(MIN_THUMB_HEIGHT, (clientHeight / scrollHeight) * trackHeight),
    );
    const maxThumbOffset = Math.max(0, trackHeight - thumbHeight);
    const maxScrollTop = scrollHeight - clientHeight;
    const ratio = maxScrollTop > 0 ? viewport.scrollTop / maxScrollTop : 0;
    const clampedRatio = Math.min(1, Math.max(0, ratio));
    setGeometry({
      thumbHeight,
      thumbOffset: clampedRatio * maxThumbOffset,
      maxScrollTop,
      maxThumbOffset,
    });
  }, [viewport]);

  useEffect(() => {
    if (viewport === null) {
      return;
    }
    const handleScroll = () => {
      measure();
      if (viewport.scrollHeight > viewport.clientHeight) {
        show();
      }
    };
    const handlePointerMove = (event: PointerEvent) => {
      const rect = viewport.getBoundingClientRect();
      const inHotZone =
        event.clientX >= rect.right - SCROLLBAR_HOT_ZONE_PX &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      const scrollable = viewport.scrollHeight > viewport.clientHeight;
      if (inHotZone && scrollable) {
        edgeHoverRef.current = true;
        onPointerEnter();
      } else if (edgeHoverRef.current) {
        edgeHoverRef.current = false;
        onPointerLeave();
      }
    };
    const handlePointerLeave = () => {
      edgeHoverRef.current = false;
      onPointerLeave();
    };

    viewport.addEventListener("scroll", handleScroll, { passive: true });
    viewport.addEventListener("pointermove", handlePointerMove);
    viewport.addEventListener("pointerleave", handlePointerLeave);
    const observer =
      typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(viewport);
    const frame = window.requestAnimationFrame(measure);
    return () => {
      window.cancelAnimationFrame(frame);
      viewport.removeEventListener("scroll", handleScroll);
      viewport.removeEventListener("pointermove", handlePointerMove);
      viewport.removeEventListener("pointerleave", handlePointerLeave);
      observer?.disconnect();
    };
  }, [measure, onPointerEnter, onPointerLeave, show, viewport]);

  useEffect(
    () => () => {
      dragCleanupRef.current?.();
    },
    [],
  );

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 || viewport === null || geometry.maxScrollTop <= 0) {
        return;
      }
      const scrollbar = event.currentTarget;
      const rect = scrollbar.getBoundingClientRect();
      const localY = event.clientY - rect.top;
      const thumbStart = SCROLLBAR_PADDING + geometry.thumbOffset;
      const pointerOffset =
        localY >= thumbStart && localY <= thumbStart + geometry.thumbHeight
          ? localY - thumbStart
          : geometry.thumbHeight / 2;

      const scrollToPointer = (clientY: number) => {
        const pointerY = clientY - rect.top - SCROLLBAR_PADDING - pointerOffset;
        const clampedY = Math.min(geometry.maxThumbOffset, Math.max(0, pointerY));
        const ratio =
          geometry.maxThumbOffset > 0 ? clampedY / geometry.maxThumbOffset : 0;
        setViewportScrollTop(viewport, ratio * geometry.maxScrollTop);
        measure();
      };

      event.preventDefault();
      onPointerDown();
      dragCleanupRef.current?.();
      scrollToPointer(event.clientY);

      const handleMove = (moveEvent: PointerEvent) => {
        scrollToPointer(moveEvent.clientY);
      };
      const cleanup = () => {
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", cleanup);
        window.removeEventListener("pointercancel", cleanup);
        dragCleanupRef.current = null;
        onPointerUp();
      };
      dragCleanupRef.current = cleanup;
      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", cleanup);
      window.addEventListener("pointercancel", cleanup);
    },
    [geometry, measure, onPointerDown, onPointerUp, viewport],
  );

  if (geometry.maxScrollTop <= 0) {
    return null;
  }

  return (
    <div
      data-slot="overlay-scrollbar"
      data-visible={visible ? "true" : "false"}
      data-dragging={dragging ? "true" : "false"}
      className="app-scrollbar"
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onPointerDown={handlePointerDown}
    >
      <div
        data-slot="overlay-scrollbar-thumb"
        className="app-scrollbar__thumb"
        style={{
          height: `${String(geometry.thumbHeight)}px`,
          transform: `translate3d(0, ${String(geometry.thumbOffset)}px, 0)`,
        }}
      />
    </div>
  );
}

export { OverlayScrollbar };
