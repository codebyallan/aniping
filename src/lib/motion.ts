import type { Transition } from "motion/react";

export type MotionDurationName = "fast" | "base" | "slow";

interface MotionTokens {
  durationMs: Record<MotionDurationName, number>;
  easeOut: [number, number, number, number];
  spring: { type: "spring"; stiffness: number; damping: number; mass: number };
  distancePx: { page: number; reveal: number; sheet: number; notificationExit: number; arrowNudge: number };
  scale: { press: number; coverHover: number; starPop: number; badgePop: number };
  liftCardPx: number;
  staggerStepMs: number;
  staggerMaxItems: number;
  loopMs: number;
  revealThreshold: number;
  carouselScrollMsPerPx: number;
}

/** Single source of truth for every animation timing, easing and distance in the UI. */
export const motionTokens: MotionTokens = {
  durationMs: { fast: 120, base: 180, slow: 250 },
  easeOut: [0.22, 1, 0.36, 1],
  spring: { type: "spring", stiffness: 320, damping: 34, mass: 0.9 },
  distancePx: { page: 6, reveal: 12, sheet: 24, notificationExit: 24, arrowNudge: 2 },
  scale: { press: 0.98, coverHover: 1.04, starPop: 1.18, badgePop: 1.16 },
  liftCardPx: 4,
  staggerStepMs: 40,
  staggerMaxItems: 6,
  loopMs: 3600,
  revealThreshold: 0.15,
  carouselScrollMsPerPx: 0.45,
};

export function durationSeconds(name: MotionDurationName): number {
  return motionTokens.durationMs[name] / 1000;
}

const tweenTransitions: Partial<Record<MotionDurationName, Transition>> = {};

export function motionTween(name: MotionDurationName = "base"): Transition {
  const cached = tweenTransitions[name];
  if (cached !== undefined) {
    return cached;
  }
  const tween: Transition = {
    duration: durationSeconds(name),
    ease: [...motionTokens.easeOut],
  };
  tweenTransitions[name] = tween;
  return tween;
}

const springTransition: Transition = { ...motionTokens.spring };

export function motionSpring(): Transition {
  return springTransition;
}

function sampleBezier(t: number, p1: number, p2: number): number {
  const inverse = 1 - t;
  return 3 * inverse * inverse * t * p1 + 3 * inverse * t * t * p2 + t * t * t;
}

const BEZIER_SOLVER_ITERATIONS = 16;
const BEZIER_SOLVER_EPSILON = 0.0001;

/** Evaluates the shared ease-out curve for imperative animations such as carousel scrolling. */
export function motionEaseOut(progress: number): number {
  const clamped = Math.min(1, Math.max(0, progress));
  const [x1, y1, x2, y2] = motionTokens.easeOut;
  let lower = 0;
  let upper = 1;
  let t = clamped;

  for (let iteration = 0; iteration < BEZIER_SOLVER_ITERATIONS; iteration += 1) {
    const x = sampleBezier(t, x1, x2);
    if (Math.abs(x - clamped) < BEZIER_SOLVER_EPSILON) {
      break;
    }
    if (x < clamped) {
      lower = t;
    } else {
      upper = t;
    }
    t = (lower + upper) / 2;
  }

  return sampleBezier(t, y1, y2);
}

/** Stagger delay capped after the first six items so long lists never feel slow. */
export function staggerDelaySeconds(index: number): number {
  const cappedIndex = Math.min(Math.max(index, 0), motionTokens.staggerMaxItems - 1);
  return (cappedIndex * motionTokens.staggerStepMs) / 1000;
}

const cssEaseOut = `cubic-bezier(${motionTokens.easeOut.join(", ")})`;

export const motionCssVariables = {
  "--motion-duration-fast": `${String(motionTokens.durationMs.fast)}ms`,
  "--motion-duration-base": `${String(motionTokens.durationMs.base)}ms`,
  "--motion-duration-slow": `${String(motionTokens.durationMs.slow)}ms`,
  "--motion-ease-out": cssEaseOut,
  "--motion-distance-page": `${String(motionTokens.distancePx.page)}px`,
  "--motion-distance-reveal": `${String(motionTokens.distancePx.reveal)}px`,
  "--motion-distance-sheet": `${String(motionTokens.distancePx.sheet)}px`,
  "--motion-distance-notification-exit": `${String(motionTokens.distancePx.notificationExit)}px`,
  "--motion-distance-arrow-nudge": `${String(motionTokens.distancePx.arrowNudge)}px`,
  "--motion-scale-press": String(motionTokens.scale.press),
  "--motion-scale-cover-hover": String(motionTokens.scale.coverHover),
  "--motion-scale-star-pop": String(motionTokens.scale.starPop),
  "--motion-scale-badge-pop": String(motionTokens.scale.badgePop),
  "--motion-lift-card": `${String(motionTokens.liftCardPx)}px`,
  "--motion-stagger-step": `${String(motionTokens.staggerStepMs)}ms`,
  "--motion-loop-duration": `${String(motionTokens.loopMs)}ms`,
} as const;

/** Installs the CSS custom properties generated from the typed tokens. */
export function installMotionTokens(root: HTMLElement = document.documentElement): void {
  for (const [name, value] of Object.entries(motionCssVariables)) {
    root.style.setProperty(name, value);
  }
}
