import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ui } from "@/i18n";
import { runEpisodeCheck, type EpisodeCheckDependencies } from "@/services/episodeChecker";
import type { ClaimNotificationInput } from "@/services/repositories/notificationRepository";
import { makeAnime, makeAnimeMetadata } from "@/test/fixtures";
import type { Anime, AnimeMetadata } from "@/types/domain";
import type { Settings } from "@/types/settings";

const NOW = 1_800_000_000;

function resolved<T>(value: T) {
  return vi.fn<() => Promise<T>>().mockImplementation(() => Promise.resolve(value));
}

const DEFAULT_SETTINGS: Settings = {
  language: "en-US",
  notificationsEnabled: true,
  checkIntervalMinutes: 60,
  preferredPlatforms: [],
  startWithSystem: false,
};

function createDeps(overrides: Partial<EpisodeCheckDependencies> = {}): EpisodeCheckDependencies {
  return {
    listFollowing: resolved<Anime[]>([]),
    fetchMetadata: vi.fn<(ids: number[]) => Promise<AnimeMetadata[]>>().mockResolvedValue([]),
    loadSettings: resolved({ ...DEFAULT_SETTINGS }),
    refreshAnime: vi.fn<(metadata: AnimeMetadata, updatedAt: number) => Promise<void>>().mockResolvedValue(undefined),
    claimNotification: vi
      .fn<(input: ClaimNotificationInput) => Promise<boolean>>()
      .mockResolvedValue(true),
    notify: vi.fn<(title: string, body: string) => Promise<void>>().mockResolvedValue(undefined),
    nowSeconds: () => NOW,
    ...overrides,
  };
}

function dedupeClaim() {
  const claimed = new Set<string>();
  return vi.fn<(input: ClaimNotificationInput) => Promise<boolean>>().mockImplementation((input) => {
    const key = `${String(input.animeId)}:${String(input.episodeNumber)}`;
    if (claimed.has(key)) {
      return Promise.resolve(false);
    }
    claimed.add(key);
    return Promise.resolve(true);
  });
}

describe("runEpisodeCheck", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("does nothing when no anime is followed", async () => {
    const deps = createDeps();

    await expect(runEpisodeCheck(deps)).resolves.toEqual({ checked: 0, newEpisodes: 0, notified: 0 });
    expect(deps.fetchMetadata).not.toHaveBeenCalled();
    expect(deps.loadSettings).not.toHaveBeenCalled();
  });

  it("refreshes metadata and notifies once for a new episode", async () => {
    const stored = makeAnime({ followedAtEpisode: 11 });
    const fresh = makeAnimeMetadata({ nextEpisodeNumber: 13 });
    const deps = createDeps({
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({ checked: 1, newEpisodes: 1, notified: 1 });
    expect(deps.refreshAnime).toHaveBeenCalledWith(fresh, NOW);
    expect(deps.claimNotification).toHaveBeenCalledTimes(1);
    expect(deps.claimNotification).toHaveBeenCalledWith({
      animeId: 21,
      episodeNumber: 12,
      notifiedAt: NOW,
      delivered: true,
    });
    expect(deps.notify).toHaveBeenCalledWith("One Piece", ui.notifications.newEpisodeBody(12));
  });

  it("does not notify episodes at or below the follow baseline", async () => {
    const stored = makeAnime({ followedAtEpisode: 12 });
    const fresh = makeAnimeMetadata({ nextEpisodeNumber: 13 });
    const deps = createDeps({
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({ checked: 1, newEpisodes: 0, notified: 0 });
    expect(deps.refreshAnime).toHaveBeenCalledWith(fresh, NOW);
    expect(deps.claimNotification).not.toHaveBeenCalled();
    expect(deps.notify).not.toHaveBeenCalled();
  });

  it("never notifies when the follow baseline is unknown", async () => {
    const stored = makeAnime({ followedAtEpisode: null });
    const fresh = makeAnimeMetadata({ nextEpisodeNumber: 13 });
    const deps = createDeps({
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({ checked: 1, newEpisodes: 0, notified: 0 });
    expect(deps.claimNotification).not.toHaveBeenCalled();
    expect(deps.notify).not.toHaveBeenCalled();
  });

  it("notifies the first episode of an anime followed before release", async () => {
    const stored = makeAnime({
      status: "NOT_YET_RELEASED",
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      totalEpisodes: 12,
      followedAtEpisode: 0,
    });
    const fresh = makeAnimeMetadata({ status: "RELEASING", nextEpisodeNumber: 2 });
    const deps = createDeps({
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({ checked: 1, newEpisodes: 1, notified: 1 });
    expect(deps.claimNotification).toHaveBeenCalledWith({
      animeId: 21,
      episodeNumber: 1,
      notifiedAt: NOW,
      delivered: true,
    });
    expect(deps.notify).toHaveBeenCalledWith("One Piece", ui.notifications.newEpisodeBody(1));
  });

  it("does not notify again when the same episode is checked twice", async () => {
    const stored = makeAnime({ followedAtEpisode: 11 });
    const fresh = makeAnimeMetadata({ nextEpisodeNumber: 13 });
    const deps = createDeps({
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
      claimNotification: dedupeClaim(),
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({ checked: 1, newEpisodes: 1, notified: 1 });
    await expect(runEpisodeCheck(deps)).resolves.toEqual({ checked: 1, newEpisodes: 0, notified: 0 });
    expect(deps.notify).toHaveBeenCalledTimes(1);
  });

  it("marks skipped episodes as seen and only notifies the latest one", async () => {
    const stored = makeAnime({ followedAtEpisode: 11 });
    const fresh = makeAnimeMetadata({ nextEpisodeNumber: 15 });
    const deps = createDeps({
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({ checked: 1, newEpisodes: 1, notified: 1 });
    const claims = vi.mocked(deps.claimNotification).mock.calls.map(([input]) => input);
    expect(claims).toEqual([
      { animeId: 21, episodeNumber: 12, notifiedAt: NOW, delivered: false },
      { animeId: 21, episodeNumber: 13, notifiedAt: NOW, delivered: false },
      { animeId: 21, episodeNumber: 14, notifiedAt: NOW, delivered: true },
    ]);
    expect(deps.notify).toHaveBeenCalledTimes(1);
    expect(deps.notify).toHaveBeenCalledWith("One Piece", ui.notifications.newEpisodeBody(14));
  });

  it("records episodes without notifying when notifications are disabled and does not backfill later", async () => {
    const stored = makeAnime({ followedAtEpisode: 11 });
    const fresh = makeAnimeMetadata({ nextEpisodeNumber: 13 });
    const claimNotification = dedupeClaim();
    const notify = vi.fn<(title: string, body: string) => Promise<void>>().mockResolvedValue(undefined);
    const base = {
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
      claimNotification,
      notify,
    };

    const disabled = createDeps({
      ...base,
      loadSettings: resolved({ ...DEFAULT_SETTINGS, notificationsEnabled: false }),
    });
    await expect(runEpisodeCheck(disabled)).resolves.toEqual({ checked: 1, newEpisodes: 1, notified: 0 });
    expect(claimNotification).toHaveBeenCalledWith({
      animeId: 21,
      episodeNumber: 12,
      notifiedAt: NOW,
      delivered: false,
    });
    expect(notify).not.toHaveBeenCalled();

    const enabled = createDeps({
      ...base,
      loadSettings: resolved({ ...DEFAULT_SETTINGS, notificationsEnabled: true }),
    });
    await expect(runEpisodeCheck(enabled)).resolves.toEqual({ checked: 1, newEpisodes: 0, notified: 0 });
    expect(notify).not.toHaveBeenCalled();
  });

  it("does not retry a notification whose delivery failed", async () => {
    const stored = makeAnime({ followedAtEpisode: 11 });
    const fresh = makeAnimeMetadata({ nextEpisodeNumber: 13 });
    const claimNotification = dedupeClaim();
    const notify = vi
      .fn<(title: string, body: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error("dbus unavailable"))
      .mockResolvedValue(undefined);
    const deps = createDeps({
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
      claimNotification,
      notify,
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({ checked: 1, newEpisodes: 1, notified: 0 });
    await expect(runEpisodeCheck(deps)).resolves.toEqual({ checked: 1, newEpisodes: 0, notified: 0 });
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("keeps processing other anime when one row fails to refresh", async () => {
    const first = makeAnime({ id: 1, titleRomaji: "First", titleEnglish: "First", followedAtEpisode: 11 });
    const second = makeAnime({ id: 2, titleRomaji: "Second", titleEnglish: "Second", followedAtEpisode: 11 });
    const firstFresh = makeAnimeMetadata({ id: 1, titleRomaji: "First", titleEnglish: "First", nextEpisodeNumber: 13 });
    const secondFresh = makeAnimeMetadata({ id: 2, titleRomaji: "Second", titleEnglish: "Second", nextEpisodeNumber: 13 });
    const deps = createDeps({
      listFollowing: resolved([first, second]),
      fetchMetadata: resolved([firstFresh, secondFresh]),
      refreshAnime: vi
        .fn<(metadata: AnimeMetadata, updatedAt: number) => Promise<void>>()
        .mockImplementation((metadata) => {
          if (metadata.id === 1) {
            return Promise.reject(new Error("row locked"));
          }
          return Promise.resolve();
        }),
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({ checked: 2, newEpisodes: 1, notified: 1 });
    expect(deps.claimNotification).toHaveBeenCalledTimes(1);
    expect(deps.claimNotification).toHaveBeenCalledWith({
      animeId: 2,
      episodeNumber: 12,
      notifiedAt: NOW,
      delivered: true,
    });
    expect(deps.notify).toHaveBeenCalledWith("Second", ui.notifications.newEpisodeBody(12));
  });

  it("skips anime that AniList did not return", async () => {
    const stored = makeAnime();
    const deps = createDeps({ listFollowing: resolved([stored]), fetchMetadata: resolved([]) });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({ checked: 1, newEpisodes: 0, notified: 0 });
    expect(deps.refreshAnime).not.toHaveBeenCalled();
    expect(deps.notify).not.toHaveBeenCalled();
  });

  it("propagates a failed metadata fetch without notifying", async () => {
    const stored = makeAnime();
    const deps = createDeps({
      listFollowing: resolved([stored]),
      fetchMetadata: vi.fn<() => Promise<AnimeMetadata[]>>().mockRejectedValue(new Error("network down")),
    });

    await expect(runEpisodeCheck(deps)).rejects.toThrow("network down");
    expect(deps.refreshAnime).not.toHaveBeenCalled();
    expect(deps.notify).not.toHaveBeenCalled();
  });
});
