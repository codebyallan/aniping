import * as m from "motion/react-m";
import { useMemo, type ReactNode } from "react";

import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { motionTokens, motionTween } from "@/lib/motion";

interface PageTransitionProps {
  children: ReactNode;
}

const PAGE_TRANSITION = motionTween("base");
const PAGE_INITIAL = { opacity: 0, y: motionTokens.distancePx.page };
const PAGE_VISIBLE = { opacity: 1, y: 0 };
const REDUCED_INITIAL = { opacity: 0 };
const REDUCED_VISIBLE = { opacity: 1 };

/** Fades each page in from 6px below with no exit delay. */
export function PageTransition({ children }: PageTransitionProps) {
  const reducedMotion = usePrefersReducedMotion();
  const initial = useMemo(() => (reducedMotion ? REDUCED_INITIAL : PAGE_INITIAL), [reducedMotion]);
  const animate = useMemo(() => (reducedMotion ? REDUCED_VISIBLE : PAGE_VISIBLE), [reducedMotion]);

  return (
    <m.div initial={initial} animate={animate} transition={PAGE_TRANSITION}>
      {children}
    </m.div>
  );
}
