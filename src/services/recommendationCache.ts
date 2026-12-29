export const RECOMMENDATION_CACHE_TTL_MS = 36 * 60 * 60 * 1000;

/** Cache entries are usable for 36 hours from their successful write. */
export function isRecommendationCacheFresh(updatedAtMs: number, nowMs: number): boolean {
  if (!Number.isFinite(updatedAtMs) || !Number.isFinite(nowMs)) {
    return false;
  }
  const age = nowMs - updatedAtMs;
  return age >= 0 && age < RECOMMENDATION_CACHE_TTL_MS;
}
