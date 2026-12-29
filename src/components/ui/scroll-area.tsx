import * as ScrollAreaPrimitive from "@radix-ui/react-scroll-area";
import type * as React from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import { useAutoHideScrollbar } from "@/hooks/useAutoHideScrollbar";
import { cn } from "@/lib/utils";

const SCROLLBAR_HOT_ZONE_PX = 12;

interface ScrollAreaProps
  extends Omit<
    React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.Root>,
    "children" | "type"
  > {
  children: React.ReactNode;
  viewportClassName?: string;
  contentClassName?: string;
  /**
   * Uses a custom element as the native scrolling viewport (e.g. motion.main)
   * so existing scroll refs, layout handling and semantics are preserved.
   */
  renderViewport?: (content: React.ReactNode) => React.ReactElement;
}

function ScrollArea({
  className,
  children,
  viewportClassName,
  contentClassName,
  renderViewport,
  onPointerLeave: onRootPointerLeave,
  onPointerMove: onRootPointerMove,
  ...props
}: ScrollAreaProps) {
  const {
    visible,
    dragging,
    show,
    onPointerEnter,
    onPointerLeave,
    onPointerDown,
    onPointerUp,
  } = useAutoHideScrollbar();
  const [viewport, setViewport] = useState<HTMLElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [hasOverflow, setHasOverflow] = useState(false);
  const edgeHoverRef = useRef(false);

  const updateOverflow = useCallback(() => {
    if (viewport === null) {
      setHasOverflow(false);
      return;
    }
    setHasOverflow(viewport.scrollHeight > viewport.clientHeight);
  }, [viewport]);

  useEffect(() => {
    if (viewport === null) {
      return;
    }
    const observer =
      typeof ResizeObserver === "function" ? new ResizeObserver(updateOverflow) : null;
    observer?.observe(viewport);
    if (contentRef.current !== null) {
      observer?.observe(contentRef.current);
    }
    const frame = window.requestAnimationFrame(updateOverflow);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [updateOverflow, viewport]);

  const handleScroll = useCallback(
    (event: React.UIEvent<HTMLElement>) => {
      const target = event.currentTarget;
      if (target.scrollHeight > target.clientHeight) {
        setHasOverflow(true);
        show();
      }
    },
    [show],
  );

  const handleRootPointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      onRootPointerMove?.(event);
      if (event.defaultPrevented) {
        return;
      }
      if (viewport === null) {
        return;
      }
      const rect = event.currentTarget.getBoundingClientRect();
      const inHotZone =
        event.clientX >= rect.right - SCROLLBAR_HOT_ZONE_PX &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      const scrollable = viewport.scrollHeight > viewport.clientHeight;
      if (inHotZone && scrollable) {
        setHasOverflow(true);
        edgeHoverRef.current = true;
        onPointerEnter();
      } else if (edgeHoverRef.current) {
        edgeHoverRef.current = false;
        onPointerLeave();
      }
    },
    [onPointerEnter, onPointerLeave, onRootPointerMove, viewport],
  );

  const handleRootPointerLeave = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      onRootPointerLeave?.(event);
      if (event.defaultPrevented) {
        return;
      }
      edgeHoverRef.current = false;
      onPointerLeave();
    },
    [onPointerLeave, onRootPointerLeave],
  );

  const content = (
    <ScrollAreaPrimitive.Content
      ref={contentRef}
      data-slot="scroll-area-content"
      className={cn("min-w-full", contentClassName)}
      style={{ display: "block" }}
    >
      {children}
    </ScrollAreaPrimitive.Content>
  );

  return (
    <ScrollAreaPrimitive.Root
      data-slot="scroll-area"
      className={cn("relative", className)}
      {...props}
      type="always"
      onPointerMove={handleRootPointerMove}
      onPointerLeave={handleRootPointerLeave}
    >
      <ScrollAreaPrimitive.Viewport
        ref={setViewport}
        data-slot="scroll-area-viewport"
        className={cn("size-full rounded-[inherit] outline-none", viewportClassName)}
        disableImplicitContentElement
        asChild={renderViewport !== undefined}
        onScroll={handleScroll}
      >
        {renderViewport ? renderViewport(content) : content}
      </ScrollAreaPrimitive.Viewport>
      <ScrollAreaPrimitive.ScrollAreaScrollbar
        data-slot="scroll-area-scrollbar"
        orientation="vertical"
        data-visible={visible ? "true" : "false"}
        data-dragging={dragging ? "true" : "false"}
        data-overflow={hasOverflow ? "true" : "false"}
        className="app-scrollbar"
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onLostPointerCapture={onPointerUp}
      >
        <ScrollAreaPrimitive.ScrollAreaThumb
          data-slot="scroll-area-thumb"
          className="app-scrollbar__thumb"
        />
      </ScrollAreaPrimitive.ScrollAreaScrollbar>
    </ScrollAreaPrimitive.Root>
  );
}

export { ScrollArea };
