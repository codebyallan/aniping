import { describe, expect, it } from "vitest";

import {
  getCurrentSeason,
  getNextSeason,
  getPreviousSeason,
  getSeasonApiSort,
  isSameSeason,
  seasonCacheKey,
  sortSeasonAnime,
} from "@/lib/season";
import { makeAnimeMetadata } from "@/test/fixtures";

describe("season calculation", () => {
  it.each([
    ["2026-01-01T12:00:00", { season: "WINTER", year: 2026 }],
    ["2026-01-31T23:59:59", { season: "WINTER", year: 2026 }],
    ["2026-02-15T12:00:00", { season: "WINTER", year: 2026 }],
    ["2026-03-31T23:59:59", { season: "WINTER", year: 2026 }],
    ["2026-04-01T00:00:00", { season: "SPRING", year: 2026 }],
    ["2026-06-30T23:59:59", { season: "SPRING", year: 2026 }],
    ["2026-07-01T00:00:00", { season: "SUMMER", year: 2026 }],
    ["2026-09-30T23:59:59", { season: "SUMMER", year: 2026 }],
    ["2026-10-01T00:00:00", { season: "FALL", year: 2026 }],
    ["2026-11-30T23:59:59", { season: "FALL", year: 2026 }],
    ["2026-12-01T00:00:00", { season: "FALL", year: 2026 }],
    ["2026-12-29T12:00:00", { season: "FALL", year: 2026 }],
    ["2026-12-31T23:59:59", { season: "FALL", year: 2026 }],
    ["2027-01-01T00:00:00", { season: "WINTER", year: 2027 }],
  ] as const)("maps %s to %j", (iso, expected) => {
    expect(getCurrentSeason(new Date(iso))).toEqual(expected);
  });

  it("rolls the year back when stepping before January (Winter)", () => {
    expect(getPreviousSeason({ season: "WINTER", year: 2027 })).toEqual({
      season: "FALL",
      year: 2026,
    });
    expect(getPreviousSeason({ season: "SPRING", year: 2027 })).toEqual({
      season: "WINTER",
      year: 2027,
    });
    expect(getPreviousSeason({ season: "SUMMER", year: 2027 })).toEqual({
      season: "SPRING",
      year: 2027,
    });
    expect(getPreviousSeason({ season: "FALL", year: 2026 })).toEqual({
      season: "SUMMER",
      year: 2026,
    });
  });

  it("rolls the year forward when stepping after December (Fall)", () => {
    expect(getNextSeason({ season: "FALL", year: 2026 })).toEqual({
      season: "WINTER",
      year: 2027,
    });
    expect(getNextSeason({ season: "WINTER", year: 2027 })).toEqual({
      season: "SPRING",
      year: 2027,
    });
    expect(getNextSeason({ season: "SPRING", year: 2027 })).toEqual({
      season: "SUMMER",
      year: 2027,
    });
    expect(getNextSeason({ season: "SUMMER", year: 2027 })).toEqual({
      season: "FALL",
      year: 2027,
    });
  });

  it("compares seasons and builds deterministic cache keys", () => {
    expect(isSameSeason({ season: "FALL", year: 2026 }, { season: "FALL", year: 2026 })).toBe(true);
    expect(isSameSeason({ season: "FALL", year: 2026 }, { season: "WINTER", year: 2026 })).toBe(false);
    expect(isSameSeason({ season: "FALL", year: 2026 }, { season: "FALL", year: 2027 })).toBe(false);

    expect(
      seasonCacheKey({
        season: "FALL",
        year: 2026,
        sort: "POPULARITY_DESC",
        genre: "Action",
        format: "TV",
      }),
    ).toBe("FALL:2026:POPULARITY_DESC:Action:TV");
    expect(
      seasonCacheKey({
        season: "WINTER",
        year: 2027,
        sort: "SCORE_DESC",
        genre: null,
        format: null,
      }),
    ).toBe("WINTER:2027:SCORE_DESC:ALL:ALL");
  });

  it("maps NEXT_EPISODE sort to POPULARITY_DESC API sort", () => {
    expect(getSeasonApiSort("POPULARITY_DESC")).toBe("POPULARITY_DESC");
    expect(getSeasonApiSort("SCORE_DESC")).toBe("SCORE_DESC");
    expect(getSeasonApiSort("NEXT_EPISODE")).toBe("POPULARITY_DESC");
  });

  it("sorts loaded anime by soonest next episode with unscheduled items last", () => {
    const noDateA = makeAnimeMetadata({ id: 1, nextEpisodeAiringAt: null });
    const later = makeAnimeMetadata({ id: 2, nextEpisodeAiringAt: 2_000_000_000 });
    const soonest = makeAnimeMetadata({ id: 3, nextEpisodeAiringAt: 1_800_000_000 });
    const tie = makeAnimeMetadata({ id: 4, nextEpisodeAiringAt: 1_800_000_000 });
    const noDateB = makeAnimeMetadata({ id: 5, nextEpisodeAiringAt: null });

    const original = [noDateA, later, soonest, tie, noDateB];

    expect(sortSeasonAnime(original, "POPULARITY_DESC").map((a) => a.id)).toEqual([1, 2, 3, 4, 5]);
    expect(sortSeasonAnime(original, "NEXT_EPISODE").map((a) => a.id)).toEqual([3, 4, 2, 1, 5]);
  });
});
