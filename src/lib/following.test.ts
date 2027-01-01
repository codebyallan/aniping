import { describe, expect, it } from "vitest";

import {
  filterFollowingAnime,
  sortFollowingAnime,
  sortSeriesGroups,
  type FollowingFilter,
} from "@/lib/following";
import { makeAnime } from "@/test/fixtures";

describe("Following filters and sorting", () => {
  const anime = [
    makeAnime({
      id: 21,
      titleEnglish: "Pokémon",
      status: "RELEASING",
      totalEpisodes: 20,
      lastWatchedEpisode: 4,
      nextEpisodeAiringAt: 1_800_000_100,
      followedAt: 1_700_000_100,
      isFavorite: true,
    }),
    makeAnime({
      id: 22,
      titleEnglish: "Frieren",
      status: "FINISHED",
      totalEpisodes: 12,
      lastWatchedEpisode: 12,
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      followedAt: 1_700_000_300,
    }),
    makeAnime({
      id: 23,
      titleEnglish: "Upcoming title",
      status: "NOT_YET_RELEASED",
      totalEpisodes: 0,
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      followedAt: 1_700_000_200,
    }),
  ];

  it("combines case/accent-insensitive search with status, pending, and favorite filters", () => {
    expect(filterFollowingAnime(anime, "pokemon", new Set<FollowingFilter>(["airing", "pending", "favorites"])))
      .toEqual([anime[0]]);
    expect(filterFollowingAnime(anime, "", new Set<FollowingFilter>(["finished", "pending"]))).toEqual([]);
    expect(filterFollowingAnime(anime, "upcoming", new Set<FollowingFilter>(["upcoming"]))).toEqual([anime[2]]);
  });

  it("sorts anime by air time, pending count, recent follow, and name", () => {
    expect(sortFollowingAnime(anime, "nextEpisode").map((entry) => entry.id)).toEqual([21, 22, 23]);
    expect(sortFollowingAnime(anime, "pending").map((entry) => entry.id)).toEqual([21, 22, 23]);
    expect(sortFollowingAnime(anime, "recentlyAdded").map((entry) => entry.id)).toEqual([22, 23, 21]);
    expect(sortFollowingAnime(anime, "name").map((entry) => entry.id)).toEqual([22, 21, 23]);
  });

  it("sorts series groups by aggregate air time, pending count, recent follow, and name", () => {
    const groups = [
      { id: "series-a", name: "Zeta", anime: [anime[0]!] },
      { id: "series-b", name: "Alpha", anime: [anime[1]!] },
    ];

    expect(sortSeriesGroups(groups, "nextEpisode").map((group) => group.id)).toEqual(["series-a", "series-b"]);
    expect(sortSeriesGroups(groups, "pending").map((group) => group.id)).toEqual(["series-a", "series-b"]);
    expect(sortSeriesGroups(groups, "recentlyAdded").map((group) => group.id)).toEqual(["series-b", "series-a"]);
    expect(sortSeriesGroups(groups, "name").map((group) => group.id)).toEqual(["series-b", "series-a"]);
  });
});
