import { LazyMotion, MotionConfig } from "motion/react";
import type { ReactNode } from "react";

const loadMotionFeatures = () =>
  import("@/lib/motionFeatures").then((module) => module.default);

interface MotionProviderProps {
  children: ReactNode;
}

/** Loads only the animation features AniPing uses and respects reduced motion globally. */
export function MotionProvider({ children }: MotionProviderProps) {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={loadMotionFeatures} strict>
        {children}
      </LazyMotion>
    </MotionConfig>
  );
}
