import { describe, expect, it } from "vitest";

import {
  RECOMMENDATION_CACHE_TTL_MS,
  isRecommendationCacheFresh,
} from "@/services/recommendationCache";

describe("recommendation cache TTL", () => {
  const HOUR_MS = 60 * 60 * 1000;

  it("stays between 24 and 48 hours", () => {
    expect(RECOMMENDATION_CACHE_TTL_MS).toBeGreaterThanOrEqual(24 * HOUR_MS);
    expect(RECOMMENDATION_CACHE_TTL_MS).toBeLessThanOrEqual(48 * HOUR_MS);
  });

  it("treats entries as fresh until the TTL expires", () => {
    const now = 1_800_000_000_000;
    expect(isRecommendationCacheFresh(now, now)).toBe(true);
    expect(isRecommendationCacheFresh(now - RECOMMENDATION_CACHE_TTL_MS + 1, now)).toBe(true);
    expect(isRecommendationCacheFresh(now - RECOMMENDATION_CACHE_TTL_MS, now)).toBe(false);
    expect(isRecommendationCacheFresh(now - RECOMMENDATION_CACHE_TTL_MS - 1, now)).toBe(false);
  });

  it("rejects future and non-finite timestamps", () => {
    const now = 1_800_000_000_000;
    expect(isRecommendationCacheFresh(now + 1, now)).toBe(false);
    expect(isRecommendationCacheFresh(Number.NaN, now)).toBe(false);
    expect(isRecommendationCacheFresh(now, Number.POSITIVE_INFINITY)).toBe(false);
  });
});
