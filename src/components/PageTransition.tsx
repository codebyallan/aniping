import * as m from "motion/react-m";
import type { ReactNode } from "react";

import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { motionTokens, motionTween } from "@/lib/motion";

interface PageTransitionProps {
  children: ReactNode;
}

/** Fades each page in from 6px below with no exit delay. */
export function PageTransition({ children }: PageTransitionProps) {
  const reducedMotion = usePrefersReducedMotion();
  const offset = motionTokens.distancePx.page;

  return (
    <m.div
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: offset }}
      animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
      transition={motionTween("base")}
    >
      {children}
    </m.div>
  );
}
