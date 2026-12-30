import { describe, expect, it } from "vitest";

import {
  airedEpisodeLimit,
  clampWatchedEpisode,
  completionAfterProgressChange,
  completionInvalidatedByMetadata,
  getWatchProgress,
  isEligibleForAutoCompletion,
} from "@/services/watchProgress";
import { makeAnime, makeAnimeMetadata } from "@/test/fixtures";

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


describe("completion rules", () => {
  it("auto-completes only finished series with a known positive total and every episode watched", () => {
    const eligible = {
      status: "FINISHED" as const,
      totalEpisodes: 12,
      lastWatchedEpisode: 12,
      completionManualOverride: false,
    };
    expect(isEligibleForAutoCompletion(eligible)).toBe(true);
    expect(isEligibleForAutoCompletion({ ...eligible, lastWatchedEpisode: 13 })).toBe(true);
    expect(isEligibleForAutoCompletion({ ...eligible, lastWatchedEpisode: 11 })).toBe(false);
    expect(isEligibleForAutoCompletion({ ...eligible, status: "RELEASING" })).toBe(false);
    expect(isEligibleForAutoCompletion({ ...eligible, status: "CANCELLED" })).toBe(false);
    expect(isEligibleForAutoCompletion({ ...eligible, status: "HIATUS" })).toBe(false);
    expect(isEligibleForAutoCompletion({ ...eligible, status: "NOT_YET_RELEASED" })).toBe(false);
    expect(isEligibleForAutoCompletion({ ...eligible, totalEpisodes: null })).toBe(false);
    expect(isEligibleForAutoCompletion({ ...eligible, totalEpisodes: 0 })).toBe(false);
    expect(isEligibleForAutoCompletion({ ...eligible, completionManualOverride: true })).toBe(false);
  });

  it("transitions to completed when progress reaches the total of a finished series", () => {
    const anime = makeAnime({ status: "FINISHED", totalEpisodes: 12, lastWatchedEpisode: 11 });
    expect(completionAfterProgressChange(anime, 12)).toBe("complete");
    expect(completionAfterProgressChange(anime, 11)).toBe("none");
    expect(
      completionAfterProgressChange(
        makeAnime({ status: "RELEASING", totalEpisodes: 12, lastWatchedEpisode: 11 }),
        12,
      ),
    ).toBe("none");
    expect(
      completionAfterProgressChange(
        makeAnime({
          status: "FINISHED",
          totalEpisodes: 12,
          lastWatchedEpisode: 11,
          completionManualOverride: true,
        }),
        12,
      ),
    ).toBe("none");
  });

  it("clears automatic completion when progress is lowered but keeps manual completion", () => {
    const autoCompleted = makeAnime({
      status: "FINISHED",
      totalEpisodes: 12,
      lastWatchedEpisode: 12,
      completedAt: 1_700_000_100,
      completionSource: "auto",
    });
    expect(completionAfterProgressChange(autoCompleted, 11)).toBe("clear");
    expect(completionAfterProgressChange(autoCompleted, 12)).toBe("none");

    const manualCompleted = makeAnime({
      status: "FINISHED",
      totalEpisodes: 12,
      lastWatchedEpisode: 12,
      completedAt: 1_700_000_100,
      completionSource: "manual",
    });
    expect(completionAfterProgressChange(manualCompleted, 5)).toBe("none");
    expect(completionAfterProgressChange(manualCompleted, 0)).toBe("none");
  });

  it("clears automatic completion when a non-finished status loses applicability", () => {
    const autoCompleted = makeAnime({
      status: "RELEASING",
      totalEpisodes: 12,
      lastWatchedEpisode: 12,
      completedAt: 1_700_000_100,
      completionSource: "auto",
    });
    expect(completionAfterProgressChange(autoCompleted, 12)).toBe("clear");
  });

  it("invalidates completion when fresh metadata changes status or total", () => {
    const stored = makeAnime({ status: "FINISHED", totalEpisodes: 12 });
    expect(
      completionInvalidatedByMetadata(stored, makeAnimeMetadata({ status: "RELEASING", totalEpisodes: 12 })),
    ).toBe(true);
    expect(
      completionInvalidatedByMetadata(stored, makeAnimeMetadata({ status: "FINISHED", totalEpisodes: 13 })),
    ).toBe(true);
    expect(
      completionInvalidatedByMetadata(stored, makeAnimeMetadata({ status: "FINISHED", totalEpisodes: 12 })),
    ).toBe(false);
  });
});
