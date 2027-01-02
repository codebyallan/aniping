import { ChevronLeft, ChevronRight } from "lucide-react";
import * as m from "motion/react-m";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";

import { Button } from "@/components/ui/button";
import { motionEaseOut, motionTokens } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface CarouselProps {
  title: string;
  subtitle: string;
  countLabel: string;
  ariaLabel: string;
  prevLabel: string;
  nextLabel: string;
  /** Number of slides; when zero the `empty` node is rendered instead of the track. */
  itemCount: number;
  empty?: ReactNode;
  headerAction?: ReactNode;
  wheelScroll?: boolean;
  /** Slide items, normally `<li>` elements with a `snap-start` class. */
  children: ReactNode;
}

interface DragState {
  startX: number;
  startScrollLeft: number;
  dragged: boolean;
}

const DRAG_THRESHOLD = 6;
const MIN_PAGE_SCROLL = 280;
const PAGE_SCROLL_RATIO = 0.85;
const SNAP_EPSILON = 1;

function getCardSnapPositions(track: HTMLElement): number[] {
  const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
  if (maxScroll <= 0) {
    return [0];
  }

  const trackRect = track.getBoundingClientRect();
  const styles = window.getComputedStyle(track);
  const scrollPaddingLeft =
    Number.parseFloat(styles.scrollPaddingLeft) || Number.parseFloat(styles.paddingLeft) || 0;
  const positions: number[] = [];

  for (const child of Array.from(track.children)) {
    if (!(child instanceof HTMLElement)) {
      continue;
    }
    const raw = Math.round(child.getBoundingClientRect().left - trackRect.left + track.scrollLeft - scrollPaddingLeft);
    const clamped = Math.max(0, Math.min(maxScroll, raw));
    const prev = positions.at(-1);
    if (prev === undefined || clamped - prev > SNAP_EPSILON) {
      positions.push(clamped);
    }
  }

  // Fallback for layout-less environments (e.g. jsdom) where every child reports 0.
  const last = positions.at(-1);
  if (positions.length <= 1 || last === undefined) {
    return [];
  }

  if (maxScroll - last > SNAP_EPSILON) {
    positions.push(maxScroll);
  }
  return positions;
}

function getPageScrollTarget(track: HTMLElement, currentScrollLeft: number, direction: 1 | -1): number {
  const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
  const pageAmount = Math.max(MIN_PAGE_SCROLL, Math.round(track.clientWidth * PAGE_SCROLL_RATIO));
  const ideal = Math.max(0, Math.min(maxScroll, currentScrollLeft + direction * pageAmount));
  const positions = getCardSnapPositions(track);

  if (positions.length === 0) {
    return ideal;
  }

  if (direction === 1) {
    const forward = positions.filter((pos) => pos > currentScrollLeft + SNAP_EPSILON);
    const firstForward = forward[0];
    if (firstForward === undefined) {
      return maxScroll;
    }
    let best: number | null = null;
    for (const pos of forward) {
      if (pos <= ideal + SNAP_EPSILON) {
        best = pos;
      }
    }
    return best ?? firstForward;
  }

  const backward = positions.filter((pos) => pos < currentScrollLeft - SNAP_EPSILON);
  const lastBackward = backward.at(-1);
  if (lastBackward === undefined) {
    return 0;
  }
  for (const pos of backward) {
    if (pos >= ideal - SNAP_EPSILON) {
      return pos;
    }
  }
  return lastBackward;
}

/**
 * Horizontally scrolling carousel with native scroll-snap, arrow buttons and
 * arrow-key support. No carousel dependency is used (D4).
 */
export function Carousel({
  title,
  subtitle,
  countLabel,
  ariaLabel,
  prevLabel,
  nextLabel,
  itemCount,
  empty,
  headerAction,
  wheelScroll = false,
  children,
}: CarouselProps) {
  const headingId = useId();
  const trackId = useId();
  const trackRef = useRef<HTMLUListElement>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const animTargetRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const isEmpty = itemCount === 0;

  const cancelScrollAnimation = useCallback(() => {
    if (animFrameRef.current !== null) {
      window.cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    animTargetRef.current = null;
    if (trackRef.current) {
      trackRef.current.style.scrollSnapType = "";
    }
  }, []);

  const updateArrows = useCallback(() => {
    const track = trackRef.current;
    if (!track) {
      return;
    }
    setCanScrollPrev(track.scrollLeft > 1);
    setCanScrollNext(track.scrollLeft + track.clientWidth < track.scrollWidth - 1);
  }, []);

  useEffect(() => {
    if (isEmpty) {
      return;
    }
    const track = trackRef.current;
    if (!track) {
      return;
    }

    // Deferred initial measurement and observers keep arrow state in sync with
    // layout and window size without synchronous state updates inside the effect.
    const timer = window.setTimeout(updateArrows, 0);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(updateArrows) : null;
    observer?.observe(track);
    for (const child of Array.from(track.children)) {
      observer?.observe(child);
    }
    window.addEventListener("resize", updateArrows);

    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
      window.removeEventListener("resize", updateArrows);
    };
  }, [isEmpty, itemCount, updateArrows]);

  const scrollByPage = useCallback(
    (direction: 1 | -1) => {
      const track = trackRef.current;
      if (!track) {
        return;
      }

      const origin = animTargetRef.current ?? track.scrollLeft;
      const target = getPageScrollTarget(track, origin, direction);
      const start = track.scrollLeft;
      const distance = target - start;

      cancelScrollAnimation();

      if (Math.abs(distance) <= SNAP_EPSILON) {
        track.scrollLeft = target;
        updateArrows();
        return;
      }

      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reducedMotion) {
        track.scrollLeft = target;
        updateArrows();
        return;
      }

      const durationMs = Math.min(
        motionTokens.durationMs.base,
        Math.max(
          motionTokens.durationMs.fast,
          Math.abs(distance) * motionTokens.carouselScrollMsPerPx,
        ),
      );
      let startTime: number | null = null;
      animTargetRef.current = target;
      // Disable snap synchronously while animating so WebKitGTK does not fight or correct the landing offset.
      track.style.scrollSnapType = "none";

      const step = (timestamp: number) => {
        startTime ??= timestamp;
        const progress = Math.min(1, (timestamp - startTime) / durationMs);
        if (progress >= 1) {
          track.scrollLeft = target;
          track.style.scrollSnapType = "";
          animFrameRef.current = null;
          animTargetRef.current = null;
          updateArrows();
          return;
        }
        track.scrollLeft = start + distance * motionEaseOut(progress);
        updateArrows();
        animFrameRef.current = window.requestAnimationFrame(step);
      };

      animFrameRef.current = window.requestAnimationFrame(step);
    },
    [cancelScrollAnimation, updateArrows],
  );

  const handleMouseDown = useCallback(
    (event: ReactMouseEvent<HTMLUListElement>) => {
      if (event.button !== 0) {
        return;
      }

      cancelScrollAnimation();

      const track = trackRef.current;
      if (!track || track.scrollWidth <= track.clientWidth) {
        return;
      }

      dragCleanupRef.current?.();
      if (suppressClickTimerRef.current !== null) {
        window.clearTimeout(suppressClickTimerRef.current);
        suppressClickTimerRef.current = null;
      }
      suppressClickRef.current = false;

      const dragState: DragState = {
        startX: event.clientX,
        startScrollLeft: track.scrollLeft,
        dragged: false,
      };

      const handleMove = (moveEvent: MouseEvent) => {
        const deltaX = moveEvent.clientX - dragState.startX;
        if (!dragState.dragged && Math.abs(deltaX) < DRAG_THRESHOLD) {
          return;
        }

        if (!dragState.dragged) {
          dragState.dragged = true;
          suppressClickRef.current = true;
          setIsDragging(true);
        }
        moveEvent.preventDefault();
        track.scrollLeft = Math.max(0, dragState.startScrollLeft - deltaX);
        updateArrows();
      };

      const cleanup = () => {
        window.removeEventListener("mousemove", handleMove);
        window.removeEventListener("mouseup", handleUp);
        dragCleanupRef.current = null;
      };

      const handleUp = () => {
        cleanup();
        setIsDragging(false);
        if (dragState.dragged) {
          suppressClickTimerRef.current = window.setTimeout(() => {
            suppressClickRef.current = false;
            suppressClickTimerRef.current = null;
          }, 0);
        }
      };

      dragCleanupRef.current = cleanup;
      window.addEventListener("mousemove", handleMove);
      window.addEventListener("mouseup", handleUp);
    },
    [cancelScrollAnimation, updateArrows],
  );

  const handleClickCapture = useCallback((event: ReactMouseEvent<HTMLUListElement>) => {
    if (!suppressClickRef.current) {
      return;
    }

    suppressClickRef.current = false;
    if (suppressClickTimerRef.current !== null) {
      window.clearTimeout(suppressClickTimerRef.current);
      suppressClickTimerRef.current = null;
    }
    event.preventDefault();
    event.stopPropagation();
  }, []);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLUListElement>) => {
      if (event.key === "ArrowRight") {
        event.preventDefault();
        scrollByPage(1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        scrollByPage(-1);
      }
    },
    [scrollByPage],
  );

  useEffect(() => {
    if (!wheelScroll || isEmpty) {
      return;
    }

    const track = trackRef.current;
    if (!track) {
      return;
    }

    const handleWheel = (event: WheelEvent) => {
      cancelScrollAnimation();
      if (event.ctrlKey || event.deltaX !== 0 || event.deltaY === 0) {
        return;
      }

      if (track.scrollWidth <= track.clientWidth) {
        return;
      }

      event.preventDefault();
      track.scrollLeft += event.deltaY;
      updateArrows();
    };

    track.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      track.removeEventListener("wheel", handleWheel);
    };
  }, [cancelScrollAnimation, isEmpty, updateArrows, wheelScroll]);

  useEffect(
    () => () => {
      cancelScrollAnimation();
      dragCleanupRef.current?.();
      if (suppressClickTimerRef.current !== null) {
        window.clearTimeout(suppressClickTimerRef.current);
      }
    },
    [cancelScrollAnimation],
  );

  return (
    <section aria-labelledby={headingId} className="mb-10">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id={headingId} className="text-xl font-bold tracking-tight text-foreground">
            {title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          {headerAction}
          <span className="mr-1 text-xs font-medium text-muted-foreground">{countLabel}</span>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={prevLabel}
            aria-controls={isEmpty ? undefined : trackId}
            className="group"
            disabled={isEmpty || !canScrollPrev}
            onClick={() => {
              scrollByPage(-1);
            }}
          >
            <ChevronLeft
              aria-hidden="true"
              className="motion-arrow-left"
            />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={nextLabel}
            aria-controls={isEmpty ? undefined : trackId}
            className="group"
            disabled={isEmpty || !canScrollNext}
            onClick={() => {
              scrollByPage(1);
            }}
          >
            <ChevronRight
              aria-hidden="true"
              className="motion-arrow-right"
            />
          </Button>
        </div>
      </header>

      {isEmpty ? (
        empty
      ) : (
        <m.ul
          id={trackId}
          ref={trackRef}
          layoutScroll
          role="list"
          aria-label={ariaLabel}
          tabIndex={0}
          onScroll={updateArrows}
          onWheel={wheelScroll ? undefined : cancelScrollAnimation}
          onTouchStart={cancelScrollAnimation}
          onKeyDown={handleKeyDown}
          onMouseDown={handleMouseDown}
          onClickCapture={handleClickCapture}
          onDragStart={(event) => {
            event.preventDefault();
          }}
          className={cn(
            "no-scrollbar flex snap-x snap-mandatory cursor-grab gap-4 overflow-x-auto scroll-px-1 rounded-2xl px-1 pt-2 pb-3 outline-none",
            isDragging && "cursor-grabbing select-none snap-none",
            "focus-visible:ring-2 focus-visible:ring-ring/70",
          )}
        >
          {children}
        </m.ul>
      )}
    </section>
  );
}
