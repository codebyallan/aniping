export type Countdown =
  | { kind: "available" }
  | { kind: "less-than-minute" }
  | { kind: "remaining"; days: number; hours: number; minutes: number };

/**
 * Countdown to an airing time given in Unix seconds. Pure so the UI and tests
 * share the same rounding rules.
 */
export function getCountdown(airingAtSeconds: number, nowMs: number): Countdown {
  const diffMs = airingAtSeconds * 1000 - nowMs;
  if (diffMs <= 0) {
    return { kind: "available" };
  }

  const totalMinutes = Math.floor(diffMs / 60_000);
  if (totalMinutes < 1) {
    return { kind: "less-than-minute" };
  }

  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  return { kind: "remaining", days, hours, minutes };
}
