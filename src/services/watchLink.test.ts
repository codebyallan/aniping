import { describe, expect, it } from "vitest";

import {
  orderPlatformLinks,
  parseStreamingEpisodeNumber,
  resolveEpisodeLink,
  resolveNextEpisodeLink,
  resolveWatchLink,
} from "@/services/watchLink";
import { makeAnime } from "@/test/fixtures";

const SERIES_URL = "https://anilist.co/anime/21";
const CRUNCHYROLL_12 = "https://www.crunchyroll.com/watch/crunchyroll-12";
const NETFLIX_12 = "https://www.netflix.com/watch/netflix-12";
const HIDIVE_12 = "https://www.hidive.com/stream/hidive-12";

describe("parseStreamingEpisodeNumber", () => {
  it.each([
    ["Episode 12 - The Finale", 12],
    ["Episode 130", 130],
    ["Ep. 7 - Title", 7],
    ["Ep 7", 7],
    ["Episódio 12 - Título", 12],
    ["  episode 12 – title", 12],
    ["EPISODE 1", 1],
  ])("parses %s as episode %i", (title, expected) => {
    expect(parseStreamingEpisodeNumber(title)).toBe(expected);
  });

  it.each([
    "Episode 12.5 - Special",
    "Episode",
    "Special 12",
    "Episode 0",
    "Season 2 Episode 12",
    "12 - Title",
    "",
  ])("returns null for %s", (title) => {
    expect(parseStreamingEpisodeNumber(title)).toBeNull();
  });
});

describe("resolveWatchLink", () => {
  it("prefers a saved manual https link over every AniList link", () => {
    const anime = makeAnime({
      manualWatchUrl: "https://example.com/my-link",
      nextEpisodeNumber: 13,
      streamingEpisodes: [{ title: "Episode 12 - Finale", url: CRUNCHYROLL_12, site: "Crunchyroll" }],
    });

    expect(resolveWatchLink(anime, ["Crunchyroll"])).toEqual({
      url: "https://example.com/my-link",
      source: "manual",
      site: null,
    });
  });

  it("ignores an unsafe stored manual link and falls through to streaming", () => {
    const anime = makeAnime({
      manualWatchUrl: "http://example.com/not-https",
      nextEpisodeNumber: 13,
      streamingEpisodes: [{ title: "Episode 12 - Finale", url: CRUNCHYROLL_12, site: "Crunchyroll" }],
    });

    expect(resolveWatchLink(anime, ["Crunchyroll"])).toEqual({
      url: CRUNCHYROLL_12,
      source: "streaming",
      site: "Crunchyroll",
    });
  });

  it("matches the latest aired episode and orders by preferred platforms", () => {
    const anime = makeAnime({
      nextEpisodeNumber: 13,
      streamingEpisodes: [
        { title: "Episode 12 - The Finale", url: CRUNCHYROLL_12, site: "Crunchyroll" },
        { title: "Episode 12 - The Finale", url: NETFLIX_12, site: "Netflix" },
        { title: "Episode 12 - The Finale", url: HIDIVE_12, site: "HIDIVE" },
      ],
    });

    expect(resolveWatchLink(anime, ["Netflix", "Crunchyroll"])).toEqual({
      url: NETFLIX_12,
      source: "streaming",
      site: "Netflix",
    });
    expect(resolveWatchLink(anime, ["HIDIVE", "Netflix"])).toEqual({
      url: HIDIVE_12,
      source: "streaming",
      site: "HIDIVE",
    });
    expect(resolveWatchLink(anime, ["Crunchyroll", "Netflix"])).toEqual({
      url: CRUNCHYROLL_12,
      source: "streaming",
      site: "Crunchyroll",
    });
  });

  it("keeps original order for ties and falls back when no platform is checked", () => {
    const anime = makeAnime({
      nextEpisodeNumber: 13,
      streamingEpisodes: [
        { title: "Episode 12", url: CRUNCHYROLL_12, site: "Crunchyroll" },
        { title: "Episode 12", url: NETFLIX_12, site: "Netflix" },
      ],
    });

    expect(resolveWatchLink(anime, [])?.url).toBe(SERIES_URL);
    expect(resolveWatchLink(anime, ["Unknown Site", "Crunchyroll"])?.url).toBe(CRUNCHYROLL_12);

    const tied = makeAnime({
      nextEpisodeNumber: 13,
      streamingEpisodes: [
        { title: "Episode 12", url: CRUNCHYROLL_12, site: "Crunchyroll" },
        { title: "Episode 12", url: NETFLIX_12, site: "Crunchyroll" },
      ],
    });
    expect(resolveWatchLink(tied, ["Crunchyroll"])?.url).toBe(CRUNCHYROLL_12);
  });

  it("never selects an automatic link from an unchecked platform", () => {
    const anime = makeAnime({
      nextEpisodeNumber: 13,
      streamingEpisodes: [
        { title: "Episode 12", url: NETFLIX_12, site: "Netflix" },
        { title: "Episode 12", url: CRUNCHYROLL_12, site: "Crunchyroll" },
      ],
    });

    expect(resolveWatchLink(anime, ["Crunchyroll"])).toEqual({
      url: CRUNCHYROLL_12,
      source: "streaming",
      site: "Crunchyroll",
    });
    expect(resolveWatchLink(anime, [])).toMatchObject({ source: "series", url: SERIES_URL });
  });

  it("rejects http streaming links instead of upgrading them", () => {
    const anime = makeAnime({
      nextEpisodeNumber: 13,
      streamingEpisodes: [
        { title: "Episode 12 - The Finale", url: "http://www.crunchyroll.com/watch/old", site: "Crunchyroll" },
        { title: "Episode 12 - The Finale", url: NETFLIX_12, site: "Netflix" },
      ],
    });

    expect(resolveWatchLink(anime, ["Crunchyroll", "Netflix"])).toEqual({
      url: NETFLIX_12,
      source: "streaming",
      site: "Netflix",
    });

    const onlyHttp = makeAnime({
      nextEpisodeNumber: 13,
      streamingEpisodes: [
        { title: "Episode 12 - The Finale", url: "http://www.crunchyroll.com/watch/old", site: "Crunchyroll" },
      ],
    });
    expect(resolveWatchLink(onlyHttp, ["Crunchyroll"])).toEqual({
      url: SERIES_URL,
      source: "series",
      site: null,
    });
  });

  it("never uses streaming links for other episodes or when the latest episode is unknown", () => {
    const otherEpisodes = makeAnime({
      nextEpisodeNumber: 13,
      streamingEpisodes: [
        { title: "Episode 11 - Previous", url: CRUNCHYROLL_12, site: "Crunchyroll" },
        { title: "Episode 12.5 - Recap", url: NETFLIX_12, site: "Netflix" },
      ],
    });
    expect(resolveWatchLink(otherEpisodes, ["Crunchyroll"])).toEqual({
      url: SERIES_URL,
      source: "series",
      site: null,
    });

    const unknownLatest = makeAnime({
      status: "RELEASING",
      nextEpisodeNumber: null,
      totalEpisodes: null,
      streamingEpisodes: [{ title: "Episode 12 - Finale", url: CRUNCHYROLL_12, site: "Crunchyroll" }],
    });
    expect(resolveWatchLink(unknownLatest, ["Crunchyroll"])).toEqual({
      url: SERIES_URL,
      source: "series",
      site: null,
    });
  });

  it("uses the total episode count for finished series", () => {
    const finished = makeAnime({
      status: "FINISHED",
      nextEpisodeNumber: null,
      totalEpisodes: 12,
      streamingEpisodes: [
        { title: "Episode 12 - Finale", url: CRUNCHYROLL_12, site: "Crunchyroll" },
        { title: "Episode 11 - Previous", url: NETFLIX_12, site: "Netflix" },
      ],
    });

    expect(resolveWatchLink(finished, ["Netflix", "Crunchyroll"])).toEqual({
      url: CRUNCHYROLL_12,
      source: "streaming",
      site: "Crunchyroll",
    });
  });

  it("falls back to the AniList series page when nothing else is valid", () => {
    const anime = makeAnime({
      status: "FINISHED",
      nextEpisodeNumber: null,
      totalEpisodes: 12,
      streamingEpisodes: [],
    });

    expect(resolveWatchLink(anime, ["Crunchyroll"])).toEqual({
      url: SERIES_URL,
      source: "series",
      site: null,
    });
  });

  it("returns null when even the stored series URL is unsafe", () => {
    const anime = makeAnime({
      siteUrl: "http://anilist.co/anime/21",
      nextEpisodeNumber: 13,
      streamingEpisodes: [],
    });

    expect(resolveWatchLink(anime, [])).toBeNull();
  });

  it("keeps a null site when AniList does not report one", () => {
    const anime = makeAnime({
      nextEpisodeNumber: 13,
      streamingEpisodes: [{ title: "Episode 12 - Finale", url: CRUNCHYROLL_12, site: "  " }],
    });

    expect(resolveWatchLink(anime, ["Other platforms"])).toEqual({
      url: CRUNCHYROLL_12,
      source: "streaming",
      site: null,
    });
  });

});

describe("resolveNextEpisodeLink", () => {
  it("targets the next unwatched episode instead of the latest aired one", () => {
    const anime = makeAnime({
      nextEpisodeNumber: 13,
      lastWatchedEpisode: 3,
      streamingEpisodes: [
        { title: "Episode 4 - New", url: NETFLIX_12, site: "Netflix" },
        { title: "Episode 12 - Finale", url: CRUNCHYROLL_12, site: "Crunchyroll" },
      ],
    });

    expect(resolveNextEpisodeLink(anime, ["Crunchyroll", "Netflix"])).toEqual({
      episodeNumber: 4,
      link: {
        url: NETFLIX_12,
        source: "streaming",
        site: "Netflix",
      },
    });
  });

  it("returns null when a known aired count has no remaining episodes", () => {
    const finished = makeAnime({
      status: "FINISHED",
      nextEpisodeNumber: null,
      totalEpisodes: 12,
      lastWatchedEpisode: 12,
    });

    expect(resolveNextEpisodeLink(finished, ["Crunchyroll"])).toBeNull();
  });

  it("returns null when every known total episode is watched even if aired counts are unknown", () => {
    const releasing = makeAnime({
      status: "RELEASING",
      nextEpisodeNumber: null,
      totalEpisodes: 12,
      lastWatchedEpisode: 12,
    });

    expect(resolveNextEpisodeLink(releasing, ["Crunchyroll"])).toBeNull();
  });

  it("targets episode one for a never-watched finished series", () => {
    const finished = makeAnime({
      status: "FINISHED",
      nextEpisodeNumber: null,
      totalEpisodes: 12,
      lastWatchedEpisode: 0,
      streamingEpisodes: [
        { title: "Episode 1 - Start", url: "https://www.crunchyroll.com/watch/example-1", site: "Crunchyroll" },
        { title: "Episode 12 - Finale", url: CRUNCHYROLL_12, site: "Crunchyroll" },
      ],
    });

    expect(resolveNextEpisodeLink(finished, ["Crunchyroll"])).toEqual({
      episodeNumber: 1,
      link: {
        url: "https://www.crunchyroll.com/watch/example-1",
        source: "streaming",
        site: "Crunchyroll",
      },
    });
  });

  it("offers the next number without a link when counts or episode links are unknown", () => {
    const unknown = makeAnime({
      status: "RELEASING",
      nextEpisodeNumber: null,
      totalEpisodes: null,
      lastWatchedEpisode: 3,
      streamingEpisodes: [
        { title: "Episode 2 - Old", url: CRUNCHYROLL_12, site: "Crunchyroll" },
      ],
    });

    expect(resolveNextEpisodeLink(unknown, ["Crunchyroll"])).toEqual({
      episodeNumber: 4,
      link: null,
    });
  });

  it("rejects unsafe links and unchecked platforms for the next episode", () => {
    const anime = makeAnime({
      nextEpisodeNumber: 13,
      lastWatchedEpisode: 3,
      streamingEpisodes: [
        { title: "Episode 4", url: "http://www.netflix.com/watch/old", site: "Netflix" },
        { title: "Episode 4", url: CRUNCHYROLL_12, site: "Crunchyroll" },
      ],
    });

    expect(resolveEpisodeLink(anime, ["Netflix", "Crunchyroll"], 4)).toEqual({
      url: CRUNCHYROLL_12,
      source: "streaming",
      site: "Crunchyroll",
    });
    expect(resolveNextEpisodeLink(anime, ["Netflix"])).toEqual({
      episodeNumber: 4,
      link: null,
    });
    expect(resolveEpisodeLink(anime, ["Crunchyroll"], 0)).toBeNull();
    expect(resolveEpisodeLink(anime, ["Crunchyroll"], 4.5)).toBeNull();
  });
});

describe("orderPlatformLinks", () => {
  it("matches preferred names case-insensitively, handles aliases, and keeps other platforms", () => {
    const links = [
      { site: "Crunchyroll", url: CRUNCHYROLL_12, language: null },
      {
        site: "Amazon Prime Video",
        url: "https://www.primevideo.com/detail/example",
        language: "English",
      },
      { site: "HBO Max", url: "https://www.max.com/shows/example", language: null },
      { site: "Netflix", url: "https://www.netflix.com/title/example", language: "Portuguese" },
      { site: "Disney Plus", url: "https://www.disneyplus.com/series/example", language: null },
      { site: "Prime Video", url: "https://www.primevideo.com/detail/duplicate", language: null },
      { site: "Other Platform", url: "https://example.com/series", language: null },
    ];

    expect(
      orderPlatformLinks(
        links,
        ["Disney+", "netflix", "Max", "Prime Video", "Crunchyroll", "Other platforms"],
      ).map(({ site }) => site),
    ).toEqual([
      "Disney Plus",
      "Netflix",
      "HBO Max",
      "Amazon Prime Video",
      "Crunchyroll",
      "Other Platform",
    ]);
  });

  it("filters unchecked known and unknown platforms unless explicitly requested", () => {
    const links = [
      { site: "Netflix", url: NETFLIX_12, language: null },
      { site: "New Service", url: "https://example.com/series", language: null },
    ];

    expect(orderPlatformLinks(links, ["Netflix"]).map(({ site }) => site)).toEqual(["Netflix"]);
    expect(orderPlatformLinks(links, ["Netflix", "Other platforms"]).map(({ site }) => site)).toEqual([
      "Netflix",
      "New Service",
    ]);
  });
});
