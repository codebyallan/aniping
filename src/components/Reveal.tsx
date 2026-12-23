import * as m from "motion/react-m";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { motionTokens, motionTween, staggerDelaySeconds } from "@/lib/motion";
import { cn } from "@/lib/utils";

const ScrollContainerContext = createContext<RefObject<HTMLElement | null> | null>(null);

const REVEAL_INITIAL = { opacity: 0, y: motionTokens.distancePx.reveal };
const REVEAL_VISIBLE = { opacity: 1, y: 0 };

interface ScrollRevealMotion {
  initial: typeof REVEAL_INITIAL | false;
  animate: typeof REVEAL_INITIAL | typeof REVEAL_VISIBLE;
  transition: ReturnType<typeof motionTween>;
  visible: boolean;
}

function useScrollReveal(
  index: number,
  elementRef: RefObject<HTMLElement | null>,
): ScrollRevealMotion {
  const reducedMotion = usePrefersReducedMotion();
  const scrollContainer = useContext(ScrollContainerContext);
  const supportsObserver = typeof IntersectionObserver === "function";
  const skipAnimation = reducedMotion || !supportsObserver;
  const [observedVisible, setObservedVisible] = useState(skipAnimation);
  const visible = observedVisible || skipAnimation;

  useEffect(() => {
    if (skipAnimation) {
      return;
    }
    const revealWithoutObserver = () => {
      const timer = window.setTimeout(() => {
        setObservedVisible(true);
      }, 0);
      return () => {
        window.clearTimeout(timer);
      };
    };

    const element = elementRef.current;
    if (element === null) {
      return revealWithoutObserver();
    }
    const root = scrollContainer?.current ?? null;
    if (scrollContainer !== null && root === null) {
      return revealWithoutObserver();
    }

    let observer: IntersectionObserver;
    try {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            setObservedVisible(true);
            observer.disconnect();
          }
        },
        { root, threshold: motionTokens.revealThreshold },
      );
      observer.observe(element);
    } catch {
      return revealWithoutObserver();
    }

    return () => {
      observer.disconnect();
    };
  }, [elementRef, scrollContainer, skipAnimation]);

  const transition = useMemo(
    () => ({
      ...motionTween("base"),
      delay: skipAnimation ? 0 : staggerDelaySeconds(index),
    }),
    [index, skipAnimation],
  );

  return {
    initial: skipAnimation ? false : REVEAL_INITIAL,
    animate: visible ? REVEAL_VISIBLE : REVEAL_INITIAL,
    transition,
    visible,
  };
}

interface ScrollRevealProps {
  children: ReactNode;
  index?: number;
  className?: string;
}

/** Fades content up 12px once it enters the app scroll container. */
export function ScrollReveal({ children, index = 0, className }: ScrollRevealProps) {
  const elementRef = useRef<HTMLDivElement | null>(null);
  const reveal = useScrollReveal(index, elementRef);
  return (
    <m.div
      ref={elementRef}
      initial={reveal.initial}
      animate={reveal.animate}
      transition={reveal.transition}
      data-scroll-reveal={reveal.visible ? "visible" : "hidden"}
      className={className}
    >
      {children}
    </m.div>
  );
}

interface ScrollRevealItemProps {
  children: ReactNode;
  index?: number;
  className?: string;
}

/** List-item variant of ScrollReveal so list semantics stay intact. */
export function ScrollRevealItem({ children, index = 0, className }: ScrollRevealItemProps) {
  const elementRef = useRef<HTMLLIElement | null>(null);
  const reveal = useScrollReveal(index, elementRef);
  return (
    <m.li
      ref={elementRef}
      initial={reveal.initial}
      animate={reveal.animate}
      transition={reveal.transition}
      data-scroll-reveal={reveal.visible ? "visible" : "hidden"}
      className={className}
    >
      {children}
    </m.li>
  );
}

interface EnterRevealProps {
  children: ReactNode;
  index?: number;
  className?: string;
}

/** Staggered fade-up for content that enters without waiting for scroll. */
export function EnterReveal({ children, index = 0, className }: EnterRevealProps) {
  const reducedMotion = usePrefersReducedMotion();
  const transition = useMemo(
    () => ({
      ...motionTween("base"),
      delay: reducedMotion ? 0 : staggerDelaySeconds(index),
    }),
    [index, reducedMotion],
  );

  return (
    <m.div
      initial={reducedMotion ? false : REVEAL_INITIAL}
      animate={REVEAL_VISIBLE}
      transition={transition}
      data-enter-reveal="true"
      className={className}
    >
      {children}
    </m.div>
  );
}

interface ScrollRevealScopeProps {
  children: ReactNode;
  className?: string;
}

/** Marks the app scroll container as the IntersectionObserver root and layout scroll parent. */
export function ScrollRevealScope({ children, className }: ScrollRevealScopeProps) {
  const containerRef = useRef<HTMLElement | null>(null);
  return (
    <ScrollContainerContext.Provider value={containerRef}>
      <m.main ref={containerRef} layoutScroll className={cn("min-w-0 flex-1 overflow-y-auto", className)}>
        {children}
      </m.main>
    </ScrollContainerContext.Provider>
  );
}
