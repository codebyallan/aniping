import { describe, expect, it } from "vitest";

import { animeRowSchema, mapAnimeRow } from "@/services/repositories/rowSchemas";
import { makeAnime, makeAnimeRow } from "@/test/fixtures";

describe("animeRowSchema", () => {
  it("validates a row and maps it to the domain model", () => {
    const row = makeAnimeRow();
    const parsed = animeRowSchema.parse(row);

    expect(mapAnimeRow(parsed)).toEqual(makeAnime());
  });

  it("rejects rows with a non-https URL", () => {
    expect(animeRowSchema.safeParse(makeAnimeRow({ manual_watch_url: "http://example.com" })).success).toBe(false);
    expect(animeRowSchema.safeParse(makeAnimeRow({ site_url: "javascript:alert(1)" })).success).toBe(false);
    expect(
      animeRowSchema.safeParse(makeAnimeRow({ cover_url: "https://user:pass@example.com/cover.jpg" })).success,
    ).toBe(false);
  });

  it("validates and trims the manual watch label", () => {
    expect(
      mapAnimeRow(animeRowSchema.parse(makeAnimeRow({ manual_watch_label: "  Animesonline  " })))
        .manualWatchLabel,
    ).toBe("Animesonline");
    expect(animeRowSchema.safeParse(makeAnimeRow({ manual_watch_label: null })).success).toBe(true);
    expect(animeRowSchema.safeParse(makeAnimeRow({ manual_watch_label: "   " })).success).toBe(false);
    expect(
      animeRowSchema.safeParse(makeAnimeRow({ manual_watch_label: "a".repeat(81) })).success,
    ).toBe(false);
  });

  it("rejects unknown status and malformed JSON columns", () => {
    expect(animeRowSchema.safeParse({ ...makeAnimeRow(), status: "UNKNOWN" }).success).toBe(false);
    expect(animeRowSchema.safeParse(makeAnimeRow({ genres: "not json" })).success).toBe(false);
    expect(animeRowSchema.safeParse(makeAnimeRow({ genres: '{"a":1}' })).success).toBe(false);
    expect(animeRowSchema.safeParse(makeAnimeRow({ streaming_episodes: "{]" })).success).toBe(false);
  });

  it("drops streaming entries with unsafe URLs instead of failing the row", () => {
    const row = makeAnimeRow({
      streaming_episodes: JSON.stringify([
        { title: "Episode 12", url: "http://www.crunchyroll.com/watch/old", site: "Crunchyroll" },
        { title: "Episode 12", url: "https://www.crunchyroll.com/watch/ok", site: "Crunchyroll" },
        { title: "Episode 12", url: "file:///etc/passwd", site: "Local" },
        { nope: true },
      ]),
    });

    const parsed = animeRowSchema.parse(row);
    expect(parsed.streaming_episodes).toEqual([
      { title: "Episode 12", url: "https://www.crunchyroll.com/watch/ok", site: "Crunchyroll" },
    ]);
  });

  it("drops invalid platform links individually instead of failing the anime row", () => {
    const row = makeAnimeRow({
      platform_links: JSON.stringify([
        {
          site: "Crunchyroll",
          url: "https://www.crunchyroll.com/series/one-piece",
          language: "English",
        },
        { site: "Netflix", url: "http://www.netflix.com/title/one-piece", language: null },
        { site: "", url: "https://www.example.com/series", language: null },
      ]),
    });

    expect(animeRowSchema.parse(row).platform_links).toEqual([
      {
        site: "Crunchyroll",
        url: "https://www.crunchyroll.com/series/one-piece",
        language: "English",
      },
    ]);
  });

  it("rejects invalid follow and notification flags", () => {
    expect(animeRowSchema.safeParse({ ...makeAnimeRow(), is_following: 2 }).success).toBe(false);
    expect(animeRowSchema.safeParse({ ...makeAnimeRow(), is_favorite: 2 }).success).toBe(false);
    expect(animeRowSchema.safeParse({ ...makeAnimeRow(), notifications_muted: 2 }).success).toBe(false);
    expect(
      animeRowSchema.safeParse({ ...makeAnimeRow(), notification_delay_minutes: 45 }).success,
    ).toBe(false);
    expect(animeRowSchema.safeParse({ ...makeAnimeRow(), last_watched_episode: -1 }).success).toBe(false);
    expect(animeRowSchema.safeParse({ ...makeAnimeRow(), last_watched_episode: 20_001 }).success).toBe(false);
    expect(animeRowSchema.safeParse({ ...makeAnimeRow(), last_watched_episode: 1.5 }).success).toBe(false);
    expect(animeRowSchema.safeParse({ ...makeAnimeRow(), followed_at: -1 }).success).toBe(false);
  });

  it("maps favorite and mute flags to booleans", () => {
    expect(mapAnimeRow(animeRowSchema.parse(makeAnimeRow({ is_favorite: 0 }))).isFavorite).toBe(false);
    expect(mapAnimeRow(animeRowSchema.parse(makeAnimeRow({ is_favorite: 1 }))).isFavorite).toBe(true);
    expect(mapAnimeRow(animeRowSchema.parse(makeAnimeRow({ notifications_muted: 0 }))).notificationsMuted).toBe(
      false,
    );
    expect(mapAnimeRow(animeRowSchema.parse(makeAnimeRow({ notifications_muted: 1 }))).notificationsMuted).toBe(
      true,
    );
    expect(
      mapAnimeRow(animeRowSchema.parse(makeAnimeRow({ notification_delay_minutes: null })))
        .notificationDelayMinutes,
    ).toBeNull();
    expect(
      mapAnimeRow(animeRowSchema.parse(makeAnimeRow({ notification_delay_minutes: 360 })))
        .notificationDelayMinutes,
    ).toBe(360);
    expect(mapAnimeRow(animeRowSchema.parse(makeAnimeRow({ last_watched_episode: 12 }))).lastWatchedEpisode).toBe(
      12,
    );
  });
});
