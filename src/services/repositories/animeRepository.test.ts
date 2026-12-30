import { beforeEach, describe, expect, it, vi } from "vitest";

import { getDb, type SqlExecutor } from "@/services/db";
import {
  clearAnimeCompletion,
  followAnime,
  getAnimeById,
  listCompleted,
  listFollowing,
  refreshAnime,
  setAnimeCompleted,
  setAnimeFavorite,
  setAnimeLastWatchedEpisode,
  setAnimeNotificationDelay,
  setAnimeNotificationsMuted,
  setManualWatchLink,
  unfollowAnime,
} from "@/services/repositories/animeRepository";
import type { NotificationDelayMinutes } from "@/types/domain";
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
    expect(query).toContain("WHERE is_following = 1 AND completed_at IS NULL");
    expect(query).toContain("ORDER BY is_favorite DESC, title_romaji COLLATE NOCASE ASC");
  });

  it("lists completed anime separately and validates their completion columns", async () => {
    const { select } = mockExecutor();
    const completed = makeAnime({
      status: "FINISHED",
      totalEpisodes: 12,
      lastWatchedEpisode: 12,
      completedAt: 1_700_000_400,
      completionSource: "auto",
    });
    select.mockResolvedValueOnce([
      makeAnimeRow({
        status: "FINISHED",
        total_episodes: 12,
        last_watched_episode: 12,
        completed_at: 1_700_000_400,
        completion_source: "auto",
        completion_manual_override: 0,
      }),
    ]);

    await expect(listCompleted()).resolves.toEqual([completed]);
    const [query] = select.mock.calls[0] ?? [];
    expect(query).toContain("WHERE is_following = 1 AND completed_at IS NOT NULL");
    expect(query).toContain("ORDER BY completed_at DESC, is_favorite DESC, title_romaji COLLATE NOCASE ASC");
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
    expect(query).toContain("is_favorite = CASE WHEN anime.is_following = 1 THEN anime.is_favorite ELSE 0 END");
    expect(query).toContain(
      "notifications_muted = CASE WHEN anime.is_following = 1 THEN anime.notifications_muted ELSE 0 END",
    );
    expect(query).toContain(
      "notification_delay_minutes = CASE WHEN anime.is_following = 1 THEN anime.notification_delay_minutes ELSE NULL END",
    );
    expect(query).toContain(
      "last_watched_episode = CASE WHEN anime.is_following = 1 THEN anime.last_watched_episode ELSE 0 END",
    );
    expect(query).toContain(
      "completed_at = CASE WHEN anime.is_following = 1 THEN anime.completed_at ELSE NULL END",
    );
    expect(query).toContain(
      "completion_source = CASE WHEN anime.is_following = 1 THEN anime.completion_source ELSE NULL END",
    );
    expect(query).toContain(
      "completion_manual_override = CASE WHEN anime.is_following = 1 THEN anime.completion_manual_override ELSE 0 END",
    );
    expect(query).not.toContain("manual_watch_url");
    expect(query).not.toContain("manual_watch_label");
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

  it("soft-deletes on unfollow, clears favorite, mute, delay and watched progress, and keeps the row for history", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 });

    await unfollowAnime(21, 1_700_000_900);

    const [query, values] = execute.mock.calls[0] ?? [];
    expect(query).toContain(
      "SET is_following = 0, is_favorite = 0, notifications_muted = 0, notification_delay_minutes = NULL, last_watched_episode = 0",
    );
    expect(query).not.toContain("DELETE");
    expect(query).toContain("completed_at = NULL, completion_source = NULL, completion_manual_override = 0");
    expect(values).toEqual([21, 1_700_000_900]);
  });

  it("updates watched progress only for followed anime and validates its range", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 }).mockResolvedValueOnce({ rowsAffected: 1 });

    await setAnimeLastWatchedEpisode(21, 12, 100);
    expect(execute.mock.calls[0]?.[0]).toContain(
      "SET last_watched_episode = $2, updated_at = $3 WHERE id = $1 AND is_following = 1",
    );
    expect(execute.mock.calls[0]?.[1]).toEqual([21, 12, 100]);

    await setAnimeLastWatchedEpisode(21, 0, 101);
    expect(execute.mock.calls[1]?.[1]).toEqual([21, 0, 101]);

    execute.mockResolvedValueOnce({ rowsAffected: 0 });
    await expect(setAnimeLastWatchedEpisode(21, 3, 102)).rejects.toThrow("Anime must be followed");
    await expect(setAnimeLastWatchedEpisode(21, -1, 103)).rejects.toThrow();
    await expect(setAnimeLastWatchedEpisode(21, 20_001, 104)).rejects.toThrow();
    await expect(setAnimeLastWatchedEpisode(21, 1.5, 105)).rejects.toThrow();
  });

  it("toggles favorite only for followed anime", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 }).mockResolvedValueOnce({ rowsAffected: 1 });

    await setAnimeFavorite(21, true, 100);
    expect(execute.mock.calls[0]?.[0]).toContain("SET is_favorite = $2, updated_at = $3 WHERE id = $1 AND is_following = 1");
    expect(execute.mock.calls[0]?.[1]).toEqual([21, 1, 100]);

    await setAnimeFavorite(21, false, 101);
    expect(execute.mock.calls[1]?.[1]).toEqual([21, 0, 101]);

    execute.mockResolvedValueOnce({ rowsAffected: 0 });
    await expect(setAnimeFavorite(21, true, 102)).rejects.toThrow("Anime must be followed");
  });

  it("toggles notification mute only for followed anime", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 }).mockResolvedValueOnce({ rowsAffected: 1 });

    await setAnimeNotificationsMuted(21, true, 100);
    expect(execute.mock.calls[0]?.[0]).toContain(
      "SET notifications_muted = $2, updated_at = $3 WHERE id = $1 AND is_following = 1",
    );
    expect(execute.mock.calls[0]?.[1]).toEqual([21, 1, 100]);

    await setAnimeNotificationsMuted(21, false, 101);
    expect(execute.mock.calls[1]?.[1]).toEqual([21, 0, 101]);

    execute.mockResolvedValueOnce({ rowsAffected: 0 });
    await expect(setAnimeNotificationsMuted(21, true, 102)).rejects.toThrow("Anime must be followed");
  });

  it("updates a per-anime notification delay override only for followed anime", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 }).mockResolvedValueOnce({ rowsAffected: 1 });

    await setAnimeNotificationDelay(21, 360, 100);
    expect(execute.mock.calls[0]?.[0]).toContain(
      "SET notification_delay_minutes = $2, updated_at = $3 WHERE id = $1 AND is_following = 1",
    );
    expect(execute.mock.calls[0]?.[1]).toEqual([21, 360, 100]);

    await setAnimeNotificationDelay(21, null, 101);
    expect(execute.mock.calls[1]?.[1]).toEqual([21, null, 101]);

    execute.mockResolvedValueOnce({ rowsAffected: 0 });
    await expect(setAnimeNotificationDelay(21, 60, 102)).rejects.toThrow("Anime must be followed");
    await expect(
      setAnimeNotificationDelay(21, 45 as NotificationDelayMinutes, 102),
    ).rejects.toThrow();
  });

  it("validates manual watch links and labels before writing", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValue({ rowsAffected: 1 });

    await expect(
      setManualWatchLink(21, { url: "http://crunchyroll.com/watch/x", label: "Crunchyroll" }, 10),
    ).rejects.toThrow();
    await expect(
      setManualWatchLink(21, { url: "javascript:alert(1)", label: "Crunchyroll" }, 10),
    ).rejects.toThrow();
    await expect(
      setManualWatchLink(21, { url: "https://www.crunchyroll.com/watch/x", label: "   " }, 10),
    ).rejects.toThrow();
    await expect(
      setManualWatchLink(
        21,
        { url: "https://www.crunchyroll.com/watch/x", label: "a".repeat(81) },
        10,
      ),
    ).rejects.toThrow();
    expect(execute).not.toHaveBeenCalled();

    await setManualWatchLink(
      21,
      { url: "https://www.crunchyroll.com/watch/x", label: "  Animesonline  " },
      10,
    );
    expect(execute).toHaveBeenCalledWith(
      expect.stringContaining("SET manual_watch_url = $2, manual_watch_label = $3, updated_at = $4"),
      [21, "https://www.crunchyroll.com/watch/x", "Animesonline", 10],
    );

    await setManualWatchLink(
      21,
      { url: "https://www.crunchyroll.com/watch/y", label: null },
      11,
    );
    expect(execute).toHaveBeenLastCalledWith(expect.any(String), [
      21,
      "https://www.crunchyroll.com/watch/y",
      null,
      11,
    ]);

    await setManualWatchLink(21, null, 12);
    expect(execute).toHaveBeenLastCalledWith(expect.any(String), [21, null, null, 12]);
  });

  it("refreshes metadata without touching follow, favorite, manual link, delay or watched progress state", async () => {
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
    expect(query).not.toContain("manual_watch_label");
    expect(query).not.toContain("is_favorite");
    expect(query).not.toContain("notifications_muted");
    expect(query).not.toContain("notification_delay_minutes");
    expect(query).not.toContain("last_watched_episode");
    expect(query).not.toContain("completed_at");
    expect(query).not.toContain("completion_source");
    expect(query).not.toContain("completion_manual_override");
    expect(query).not.toContain("is_following = 0");
    expect(values).toHaveLength(21);
    expect(values?.[0]).toBe(21);
    expect(values?.[19]).toBe(JSON.stringify(metadata.platformLinks));
    expect(values?.[20]).toBe(1_700_000_700);
  });

  it("moves a followed anime to completed with the chosen source", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValue({ rowsAffected: 1 });

    await setAnimeCompleted(21, "manual", 1_700_000_500);
    expect(execute).toHaveBeenLastCalledWith(
      expect.stringContaining(
        "SET completed_at = $2, completion_source = $3, completion_manual_override = 0",
      ),
      [21, 1_700_000_500, "manual"],
    );
    expect(execute.mock.calls[0]?.[0]).toContain("WHERE id = $1 AND is_following = 1");

    await setAnimeCompleted(21, "auto", 1_700_000_501);
    expect(execute.mock.calls[1]?.[1]).toEqual([21, 1_700_000_501, "auto"]);

    await expect(setAnimeCompleted(21, "other" as "auto", 1)).rejects.toThrow();
    await expect(setAnimeCompleted(0, "auto", 1)).rejects.toThrow();
    await expect(setAnimeCompleted(21, "auto", -1)).rejects.toThrow();

    execute.mockResolvedValueOnce({ rowsAffected: 0 });
    await expect(setAnimeCompleted(999, "auto", 1)).rejects.toThrow("Anime must be followed");
  });

  it("clears completion with an explicit manual override flag", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValue({ rowsAffected: 1 });

    await clearAnimeCompletion(21, 1_700_000_600, true);
    expect(execute).toHaveBeenLastCalledWith(
      expect.stringContaining(
        "SET completed_at = NULL, completion_source = NULL, completion_manual_override = $3",
      ),
      [21, 1_700_000_600, 1],
    );

    await clearAnimeCompletion(21, 1_700_000_601, false);
    expect(execute.mock.calls[1]?.[1]).toEqual([21, 1_700_000_601, 0]);

    await expect(clearAnimeCompletion(0, 1, false)).rejects.toThrow();
    await expect(clearAnimeCompletion(21, -1, false)).rejects.toThrow();

    execute.mockResolvedValueOnce({ rowsAffected: 0 });
    await expect(clearAnimeCompletion(999, 1, false)).rejects.toThrow("Anime must be followed");
  });
});
