import { ChevronLeft, ChevronRight } from "lucide-react";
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
  /** Slide items, normally `<li>` elements with a `snap-start` class. */
  children: ReactNode;
}

interface DragState {
  startX: number;
  startScrollLeft: number;
  dragged: boolean;
}

const DRAG_THRESHOLD = 6;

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
  children,
}: CarouselProps) {
  const headingId = useId();
  const trackId = useId();
  const trackRef = useRef<HTMLUListElement>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const suppressClickRef = useRef(false);
  const suppressClickTimerRef = useRef<number | null>(null);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const isEmpty = itemCount === 0;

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

  const scrollByPage = useCallback((direction: 1 | -1) => {
    const track = trackRef.current;
    if (!track) {
      return;
    }
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const amount = Math.max(280, Math.round(track.clientWidth * 0.85));
    track.scrollBy({ left: direction * amount, behavior: reducedMotion ? "auto" : "smooth" });
  }, []);

  const handleWheel = useCallback(
    (event: WheelEvent) => {
      const track = trackRef.current;
      if (!track || event.ctrlKey || event.shiftKey || event.deltaX !== 0 || event.deltaY === 0) {
        return;
      }

      const maxScrollLeft = track.scrollWidth - track.clientWidth;
      if (
        maxScrollLeft <= 0 ||
        (event.deltaY < 0 && track.scrollLeft <= 0) ||
        (event.deltaY > 0 && track.scrollLeft >= maxScrollLeft)
      ) {
        return;
      }

      const delta =
        event.deltaMode === 1
          ? event.deltaY * 16
          : event.deltaMode === 2
            ? event.deltaY * track.clientWidth
            : event.deltaY;
      event.preventDefault();
      track.scrollLeft = Math.max(0, Math.min(maxScrollLeft, track.scrollLeft + delta));
      updateArrows();
    },
    [updateArrows],
  );

  const handleMouseDown = useCallback(
    (event: ReactMouseEvent<HTMLUListElement>) => {
      if (event.button !== 0) {
        return;
      }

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
    [updateArrows],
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
    const track = trackRef.current;
    if (!track || isEmpty) {
      return;
    }
    track.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      track.removeEventListener("wheel", handleWheel);
    };
  }, [handleWheel, isEmpty]);

  useEffect(
    () => () => {
      dragCleanupRef.current?.();
      if (suppressClickTimerRef.current !== null) {
        window.clearTimeout(suppressClickTimerRef.current);
      }
    },
    [],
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
          <span className="mr-1 text-xs font-medium text-muted-foreground">{countLabel}</span>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={prevLabel}
            aria-controls={isEmpty ? undefined : trackId}
            disabled={isEmpty || !canScrollPrev}
            onClick={() => {
              scrollByPage(-1);
            }}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={nextLabel}
            aria-controls={isEmpty ? undefined : trackId}
            disabled={isEmpty || !canScrollNext}
            onClick={() => {
              scrollByPage(1);
            }}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </header>

      {isEmpty ? (
        empty
      ) : (
        <ul
          id={trackId}
          ref={trackRef}
          role="list"
          aria-label={ariaLabel}
          tabIndex={0}
          onScroll={updateArrows}
          onKeyDown={handleKeyDown}
          onMouseDown={handleMouseDown}
          onClickCapture={handleClickCapture}
          onDragStart={(event) => {
            event.preventDefault();
          }}
          className={cn(
            "no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto rounded-2xl p-1 pb-2 outline-none",
            isDragging && "select-none",
            "focus-visible:ring-2 focus-visible:ring-ring/70",
          )}
        >
          {children}
        </ul>
      )}
    </section>
  );
}
