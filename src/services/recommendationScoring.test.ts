import { describe, expect, it } from "vitest";

import {
  MAX_SOURCE_CONTRIBUTION,
  recommendationFollowedSignature,
  scoreRecommendations,
  sourceContribution,
} from "@/services/recommendationScoring";
import { makeAnimeMetadata } from "@/test/fixtures";
import type { AnimeMetadata } from "@/types/domain";
import type {
  RecommendationCandidate,
  RecommendationScoringFollowed,
  RecommendationSourceResult,
} from "@/types/recommendations";

function makeCandidate(
  id: number,
  overrides: Partial<AnimeMetadata> = {},
  relations: RecommendationCandidate["relations"] = [],
  isAdult = false,
): RecommendationCandidate {
  return {
    anime: makeAnimeMetadata({
      id,
      titleRomaji: `Anime ${String(id)}`,
      titleEnglish: null,
      ...overrides,
    }),
    isAdult,
    relations,
  };
}

function makeSource(
  sourceId: number,
  edges: [number, RecommendationCandidate][],
): RecommendationSourceResult {
  return {
    sourceId,
    recommendations: edges.map(([rating, candidate]) => ({ rating, candidate })),
  };
}

function makeFollowed(
  overrides: Partial<RecommendationScoringFollowed> = {},
): RecommendationScoringFollowed {
  return {
    id: 1,
    title: "Source Anime",
    genres: ["Action"],
    isFavorite: false,
    ...overrides,
  };
}

describe("recommendation scoring", () => {
  it("sums positive contributions across sources and orders reasons by contribution", () => {
    const candidate = makeCandidate(100);
    const result = scoreRecommendations({
      following: [
        makeFollowed({ id: 1, title: "First Source" }),
        makeFollowed({ id: 2, title: "Favorite Source", isFavorite: true }),
      ],
      sources: [makeSource(1, [[20, candidate]]), makeSource(2, [[20, candidate]])],
    });

    expect(result).toHaveLength(1);
    expect(result[0]?.score).toBeCloseTo(
      sourceContribution(20, false) + sourceContribution(20, true),
    );
    expect(result[0]?.sources).toEqual([
      { id: 2, title: "Favorite Source" },
      { id: 1, title: "First Source" },
    ]);
  });

  it("weighs favorites higher and ignores negative or zero ratings", () => {
    const favoriteCandidate = makeCandidate(101);
    const regularCandidate = makeCandidate(102);
    const negativeOnly = makeCandidate(103);
    const mixed = makeCandidate(104);

    const result = scoreRecommendations({
      following: [
        makeFollowed({ id: 1, isFavorite: true }),
        makeFollowed({ id: 2, isFavorite: false }),
      ],
      sources: [
        makeSource(1, [[10, favoriteCandidate], [10, mixed]]),
        makeSource(2, [
          [10, regularCandidate],
          [-50, negativeOnly],
          [0, negativeOnly],
          [-10, mixed],
        ]),
      ],
    });

    expect(result.map((item) => item.anime.id)).toEqual([101, 104, 102]);
    expect(sourceContribution(10, true)).toBe(sourceContribution(10, false) * 2);
    expect(result.find((item) => item.anime.id === 104)?.score).toBeCloseTo(
      sourceContribution(10, true),
    );
    expect(result.some((item) => item.anime.id === 103)).toBe(false);
  });

  it("dampens very high ratings so one source cannot dominate several smaller ones", () => {
    expect(sourceContribution(100, false)).toBe(MAX_SOURCE_CONTRIBUTION);
    expect(sourceContribution(100, false)).toBeGreaterThan(sourceContribution(50, false));
    expect(sourceContribution(Number.NaN, false)).toBe(0);

    const singleHigh = makeCandidate(110);
    const severalModerate = makeCandidate(111);
    const result = scoreRecommendations({
      following: [
        makeFollowed({ id: 1 }),
        makeFollowed({ id: 2 }),
        makeFollowed({ id: 3 }),
        makeFollowed({ id: 4 }),
      ],
      sources: [
        makeSource(1, [[100, singleHigh]]),
        makeSource(2, [[10, severalModerate]]),
        makeSource(3, [[10, severalModerate]]),
        makeSource(4, [[10, severalModerate]]),
      ],
    });

    expect(result.map((item) => item.anime.id)).toEqual([111, 110]);
  });

  it("excludes followed, dismissed, and adult recommendations", () => {
    const followedCandidate = makeCandidate(1);
    const dismissedCandidate = makeCandidate(202);
    const adultCandidate = makeCandidate(203, {}, [], true);
    const validCandidate = makeCandidate(204);

    const result = scoreRecommendations({
      following: [makeFollowed({ id: 1 })],
      sources: [
        makeSource(1, [
          [50, followedCandidate],
          [50, dismissedCandidate],
          [50, adultCandidate],
          [10, validCandidate],
        ]),
      ],
      dismissedIds: new Set([202]),
    });

    expect(result.map((item) => item.anime.id)).toEqual([204]);
  });

  it("breaks score ties with shared genres before average score", () => {
    const sharedGenre = makeCandidate(301, {
      genres: ["Action"],
      averageScore: 70,
    });
    const noSharedGenre = makeCandidate(302, {
      genres: ["Comedy"],
      averageScore: 99,
    });
    const equalGenresHigherScore = makeCandidate(303, {
      genres: ["Action"],
      averageScore: 95,
    });

    const result = scoreRecommendations({
      following: [makeFollowed({ id: 1, genres: ["Action", "Fantasy"] })],
      sources: [
        makeSource(1, [
          [30, sharedGenre],
          [30, noSharedGenre],
          [30, equalGenresHigherScore],
        ]),
      ],
    });

    expect(result.map((item) => item.anime.id)).toEqual([303, 301, 302]);
  });

  it("keeps only one season per related franchise", () => {
    const seasonOne = makeCandidate(
      401,
      { averageScore: 90 },
      [{ relationType: "SEQUEL", nodeId: 402, nodeType: "ANIME" }],
    );
    const seasonTwo = makeCandidate(
      402,
      { averageScore: 80 },
      [{ relationType: "PREQUEL", nodeId: 401, nodeType: "ANIME" }],
    );
    const unrelated = makeCandidate(403, { averageScore: 70 });

    const result = scoreRecommendations({
      following: [makeFollowed()],
      sources: [makeSource(1, [[30, seasonTwo], [30, seasonOne], [30, unrelated]])],
    });

    expect(result.map((item) => item.anime.id)).toEqual([401, 403]);
  });

  it("builds a stable followed signature that includes favorite state", () => {
    expect(recommendationFollowedSignature([])).toBe("");
    expect(
      recommendationFollowedSignature([
        { id: 2, isFavorite: false },
        { id: 1, isFavorite: true },
      ]),
    ).toBe("1:1,2:0");
    expect(
      recommendationFollowedSignature([
        { id: 1, isFavorite: true },
        { id: 2, isFavorite: false },
      ]),
    ).toBe(
      recommendationFollowedSignature([
        { id: 2, isFavorite: false },
        { id: 1, isFavorite: true },
      ]),
    );
    expect(recommendationFollowedSignature([{ id: 1, isFavorite: true }])).not.toBe(
      recommendationFollowedSignature([{ id: 1, isFavorite: false }]),
    );
  });

  it("distinguishes completed sources in the signature and keeps them excluded as candidates", () => {
    expect(
      recommendationFollowedSignature([{ id: 21, isFavorite: false, isCompleted: true }]),
    ).toBe("21:0:1");
    expect(recommendationFollowedSignature([{ id: 21, isFavorite: false }])).not.toBe(
      recommendationFollowedSignature([{ id: 21, isFavorite: false, isCompleted: true }]),
    );

    const completedCandidate = makeCandidate(1);
    const validCandidate = makeCandidate(205);
    const result = scoreRecommendations({
      following: [makeFollowed({ id: 1, isFavorite: true, isCompleted: true })],
      sources: [makeSource(1, [[12, completedCandidate], [12, validCandidate]])],
    });

    expect(result.map((item) => item.anime.id)).toEqual([205]);
    expect(result[0]?.score).toBeCloseTo(sourceContribution(12, true));
  });
});
