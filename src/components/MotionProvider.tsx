import { LazyMotion, MotionConfig } from "motion/react";
import type { ReactNode } from "react";

import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";

const loadMotionFeatures = () =>
  import("@/lib/motionFeatures").then((module) => module.default);

interface MotionProviderProps {
  children: ReactNode;
}

/** Loads only the animation features AniPing uses and respects reduced motion globally. */
export function MotionProvider({ children }: MotionProviderProps) {
  const reducedMotion = usePrefersReducedMotion();

  return (
    <MotionConfig reducedMotion={reducedMotion ? "always" : "user"}>
      <LazyMotion features={loadMotionFeatures} strict>
        {children}
      </LazyMotion>
    </MotionConfig>
  );
}
