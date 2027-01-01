import { describe, expect, it } from "vitest";

import { getHomeToWatchAnime, getPendingEpisodeCount, HOME_TO_WATCH_LIMIT } from "@/lib/home";
import { makeAnime } from "@/test/fixtures";

describe("Home to-watch preview", () => {
  it("shows only pending entries, favorites first, and caps the preview", () => {
    const finished = makeAnime({
      id: 99,
      titleEnglish: "Already watched",
      status: "FINISHED",
      totalEpisodes: 12,
      lastWatchedEpisode: 12,
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
    });
    const anime = Array.from({ length: HOME_TO_WATCH_LIMIT + 2 }, (_, index) =>
      makeAnime({
        id: index + 1,
        titleEnglish: `Anime ${String(index + 1)}`,
        totalEpisodes: 12,
        nextEpisodeNumber: 12,
        nextEpisodeAiringAt: 1_800_000_000 + index,
        isFavorite: index === 1,
      }),
    );

    expect(getHomeToWatchAnime([...anime, finished])).toHaveLength(HOME_TO_WATCH_LIMIT);
    expect(getHomeToWatchAnime([...anime, finished])[0]?.id).toBe(2);
    expect(getHomeToWatchAnime([...anime, finished])).not.toContain(finished);
  });

  it("counts pending episodes across the complete followed list", () => {
    const first = makeAnime({
      id: 1,
      nextEpisodeNumber: 5,
      lastWatchedEpisode: 2,
    });
    const second = makeAnime({
      id: 2,
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      status: "FINISHED",
      totalEpisodes: 12,
      lastWatchedEpisode: 12,
    });

    expect(getPendingEpisodeCount([first, second])).toBe(2);
  });
});
