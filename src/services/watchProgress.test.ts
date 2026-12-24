import { describe, expect, it } from "vitest";

import {
  airedEpisodeLimit,
  clampWatchedEpisode,
  getWatchProgress,
} from "@/services/watchProgress";
import { makeAnime } from "@/test/fixtures";

describe("airedEpisodeLimit", () => {
  it("uses the previous episode for a scheduled next episode", () => {
    expect(airedEpisodeLimit(makeAnime({ nextEpisodeNumber: 13, totalEpisodes: 24 }))).toBe(12);
  });

  it("uses the total for finished and cancelled series", () => {
    expect(
      airedEpisodeLimit(
        makeAnime({ status: "FINISHED", nextEpisodeNumber: null, totalEpisodes: 12 }),
      ),
    ).toBe(12);
    expect(
      airedEpisodeLimit(
        makeAnime({ status: "CANCELLED", nextEpisodeNumber: null, totalEpisodes: 6 }),
      ),
    ).toBe(6);
  });

  it("knows unreleased series have zero aired episodes", () => {
    expect(
      airedEpisodeLimit(
        makeAnime({
          status: "NOT_YET_RELEASED",
          nextEpisodeNumber: null,
          totalEpisodes: null,
        }),
      ),
    ).toBe(0);
  });

  it("stays null when the aired count is unknown", () => {
    expect(
      airedEpisodeLimit(
        makeAnime({ status: "RELEASING", nextEpisodeNumber: null, totalEpisodes: null }),
      ),
    ).toBeNull();
  });
});

describe("clampWatchedEpisode", () => {
  it("clamps to aired episodes for releasing series", () => {
    const anime = makeAnime({ nextEpisodeNumber: 13, totalEpisodes: null });
    expect(clampWatchedEpisode(12, anime)).toBe(12);
    expect(clampWatchedEpisode(99, anime)).toBe(12);
    expect(clampWatchedEpisode(-5, anime)).toBe(0);
    expect(clampWatchedEpisode(5.9, anime)).toBe(5);
    expect(clampWatchedEpisode(Number.NaN, anime)).toBe(0);
  });

  it("clamps finished series to their total episode count", () => {
    const anime = makeAnime({ status: "FINISHED", nextEpisodeNumber: null, totalEpisodes: 12 });
    expect(clampWatchedEpisode(99, anime)).toBe(12);
  });

  it("clamps to zero for unreleased series", () => {
    const anime = makeAnime({
      status: "NOT_YET_RELEASED",
      nextEpisodeNumber: null,
      totalEpisodes: 12,
    });
    expect(clampWatchedEpisode(1, anime)).toBe(0);
  });

  it("allows any value up to the stored maximum when counts are unknown", () => {
    const anime = makeAnime({
      status: "RELEASING",
      nextEpisodeNumber: null,
      totalEpisodes: null,
    });
    expect(clampWatchedEpisode(5_000, anime)).toBe(5_000);
    expect(clampWatchedEpisode(25_000, anime)).toBe(20_000);
  });
});

describe("getWatchProgress", () => {
  it("reports all episodes pending for a never-watched finished series", () => {
    const progress = getWatchProgress(
      makeAnime({
        status: "FINISHED",
        nextEpisodeNumber: null,
        totalEpisodes: 12,
        lastWatchedEpisode: 0,
      }),
    );

    expect(progress).toMatchObject({
      watched: 0,
      total: 12,
      aired: 12,
      remaining: 12,
      max: 12,
      barMax: 12,
      percent: 0,
    });
  });

  it("computes remaining episodes and a rounded percentage", () => {
    const progress = getWatchProgress(
      makeAnime({
        status: "FINISHED",
        nextEpisodeNumber: null,
        totalEpisodes: 12,
        lastWatchedEpisode: 5,
      }),
    );

    expect(progress).toMatchObject({
      watched: 5,
      total: 12,
      aired: 12,
      remaining: 7,
      barMax: 12,
      percent: 42,
    });
  });

  it("does not invent totals or air counts when AniList has none", () => {
    const progress = getWatchProgress(
      makeAnime({
        status: "RELEASING",
        nextEpisodeNumber: null,
        totalEpisodes: null,
        lastWatchedEpisode: 3,
      }),
    );

    expect(progress).toMatchObject({
      watched: 3,
      total: null,
      aired: null,
      remaining: null,
      max: 20_000,
      barMax: null,
      percent: null,
    });
  });

  it("clamps a stored value that exceeds the known aired count", () => {
    const progress = getWatchProgress(
      makeAnime({
        status: "FINISHED",
        nextEpisodeNumber: null,
        totalEpisodes: 12,
        lastWatchedEpisode: 99,
      }),
    );

    expect(progress.watched).toBe(12);
    expect(progress.remaining).toBe(0);
  });

  it("uses the total as the meter limit before any episode airs", () => {
    const progress = getWatchProgress(
      makeAnime({
        status: "NOT_YET_RELEASED",
        nextEpisodeNumber: null,
        totalEpisodes: 12,
        lastWatchedEpisode: 0,
      }),
    );

    expect(progress).toMatchObject({
      aired: 0,
      remaining: 0,
      max: 0,
      barMax: 12,
      percent: 0,
    });
  });
});
