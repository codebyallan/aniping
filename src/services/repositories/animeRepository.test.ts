import { beforeEach, describe, expect, it, vi } from "vitest";

import { getDb, type SqlExecutor } from "@/services/db";
import {
  followAnime,
  getAnimeById,
  listFollowing,
  refreshAnime,
  setManualWatchUrl,
  unfollowAnime,
} from "@/services/repositories/animeRepository";
import { makeAnime, makeAnimeMetadata, makeAnimeRow } from "@/test/fixtures";

vi.mock("@/services/db", () => ({ getDb: vi.fn() }));

function mockExecutor() {
  const select = vi.fn<SqlExecutor["select"]>();
  const execute = vi.fn<SqlExecutor["execute"]>();
  const db: SqlExecutor = { select, execute };
  vi.mocked(getDb).mockResolvedValue(db);
  return { select, execute };
}

describe("animeRepository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists followed anime from validated rows", async () => {
    const { select } = mockExecutor();
    select.mockResolvedValueOnce([makeAnimeRow()]);

    await expect(listFollowing()).resolves.toEqual([makeAnime()]);
    const [query] = select.mock.calls[0] ?? [];
    expect(query).toContain("WHERE is_following = 1");
    expect(query).toContain("ORDER BY title_romaji COLLATE NOCASE ASC");
  });

  it("rejects corrupted rows instead of returning them", async () => {
    const { select } = mockExecutor();
    select.mockResolvedValueOnce([makeAnimeRow({ manual_watch_url: "javascript:alert(1)" })]);

    await expect(listFollowing()).rejects.toThrow();
  });

  it("returns null when an anime is not stored", async () => {
    const { select } = mockExecutor();
    select.mockResolvedValueOnce([]);

    await expect(getAnimeById(999)).resolves.toBeNull();
    expect(select.mock.calls[0]?.[1]).toEqual([999]);
  });

  it("follows with a baseline and JSON-encoded columns", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 });

    await followAnime(makeAnimeMetadata(), { followedAt: 1_700_000_500, followedAtEpisode: 1181 });

    const [query, values] = execute.mock.calls[0] ?? [];
    expect(query).toContain("INSERT INTO anime");
    expect(query).toContain("ON CONFLICT (id) DO UPDATE");
    expect(query).toContain("CASE WHEN anime.is_following = 1 THEN anime.followed_at ELSE excluded.followed_at END");
    expect(values).toHaveLength(24);
    expect(values?.[0]).toBe(21);
    expect(values?.[14]).toBe(JSON.stringify(makeAnimeMetadata().genres));
    expect(values?.[18]).toBe(JSON.stringify(makeAnimeMetadata().streamingEpisodes));
    expect(values?.[19]).toBe(JSON.stringify(makeAnimeMetadata().platformLinks));
    expect(values?.slice(20)).toEqual([1, 1_700_000_500, 1181, 1_700_000_500]);
  });

  it("refuses to follow an anime with an unsafe URL", async () => {
    const { execute } = mockExecutor();

    await expect(
      followAnime(makeAnimeMetadata({ siteUrl: "http://anilist.co/anime/21" }), {
        followedAt: 1,
        followedAtEpisode: null,
      }),
    ).rejects.toThrow();

    expect(execute).not.toHaveBeenCalled();
  });

  it("soft-deletes on unfollow and keeps the row for history", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 });

    await unfollowAnime(21, 1_700_000_900);

    const [query, values] = execute.mock.calls[0] ?? [];
    expect(query).toContain("SET is_following = 0");
    expect(query).not.toContain("DELETE");
    expect(values).toEqual([21, 1_700_000_900]);
  });

  it("validates manual watch links before writing", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValue({ rowsAffected: 1 });

    await expect(setManualWatchUrl(21, "http://crunchyroll.com/watch/x", 10)).rejects.toThrow();
    await expect(setManualWatchUrl(21, "javascript:alert(1)", 10)).rejects.toThrow();
    expect(execute).not.toHaveBeenCalled();

    await setManualWatchUrl(21, "https://www.crunchyroll.com/watch/x", 10);
    expect(execute).toHaveBeenCalledWith(expect.stringContaining("SET manual_watch_url = $2"), [
      21,
      "https://www.crunchyroll.com/watch/x",
      10,
    ]);

    await setManualWatchUrl(21, null, 11);
    expect(execute).toHaveBeenLastCalledWith(expect.any(String), [21, null, 11]);
  });

  it("refreshes metadata without touching follow state or manual link", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 });

    const metadata = makeAnimeMetadata({
      nextEpisodeNumber: 1182,
      platformLinks: [
        {
          site: "Crunchyroll",
          url: "https://www.crunchyroll.com/series/example",
          language: "English",
        },
      ],
    });
    await refreshAnime(metadata, 1_700_000_700);

    const [query, values] = execute.mock.calls[0] ?? [];
    expect(query).toContain("UPDATE anime SET");
    expect(query).toContain("WHERE id = $1 AND is_following = 1");
    expect(query).toContain("platform_links = $20");
    expect(query).not.toContain("manual_watch_url");
    expect(query).not.toContain("is_following = 0");
    expect(values).toHaveLength(21);
    expect(values?.[0]).toBe(21);
    expect(values?.[19]).toBe(JSON.stringify(metadata.platformLinks));
    expect(values?.[20]).toBe(1_700_000_700);
  });
});
