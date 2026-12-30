import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ui } from "@/i18n";
import { runEpisodeCheck, type EpisodeCheckDependencies } from "@/services/episodeChecker";
import type {
  ClaimNotificationInput,
  PendingEpisodeNotification,
} from "@/services/repositories/notificationRepository";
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
  notifyOnlyFavorites: false,
  notificationDelayMinutes: 0,
  checkIntervalMinutes: 60,
  preferredPlatforms: [],
  startWithSystem: false,
  autoUpdate: false,
};

function createDeps(overrides: Partial<EpisodeCheckDependencies> = {}): EpisodeCheckDependencies {
  return {
    listFollowing: resolved<Anime[]>([]),
    listCompleted: resolved<Anime[]>([]),
    fetchMetadata: vi.fn<(ids: number[]) => Promise<AnimeMetadata[]>>().mockResolvedValue([]),
    loadSettings: resolved({ ...DEFAULT_SETTINGS }),
    refreshAnime: vi.fn<(metadata: AnimeMetadata, updatedAt: number) => Promise<void>>().mockResolvedValue(undefined),
    claimNotification: vi
      .fn<(input: ClaimNotificationInput) => Promise<boolean>>()
      .mockResolvedValue(true),
    listFailedNotifications: resolved<number[]>([]),
    markNotificationDelivered: vi
      .fn<(animeId: number, episodeNumber: number) => Promise<void>>()
      .mockResolvedValue(undefined),
    markNotificationFailed: vi
      .fn<(animeId: number, episodeNumber: number) => Promise<void>>()
      .mockResolvedValue(undefined),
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

type FakeNotificationStatus = "pending" | "delivered" | "failed" | "skipped";

interface FakeNotificationRow {
  status: FakeNotificationStatus;
  notifiedAt: number;
  airedAt: number | null;
}

/** In-memory stand-in for the SQLite notification repository used by fake-clock checks. */
function createFakeNotifications() {
  const rows = new Map<string, FakeNotificationRow>();
  const keyFor = (animeId: number, episodeNumber: number) => `${String(animeId)}:${String(episodeNumber)}`;

  return {
    getRow(animeId: number, episodeNumber: number): FakeNotificationRow | undefined {
      return rows.get(keyFor(animeId, episodeNumber));
    },
    claimNotification(input: ClaimNotificationInput): Promise<boolean> {
      const key = keyFor(input.animeId, input.episodeNumber);
      const existing = rows.get(key);
      if (existing === undefined) {
        rows.set(key, {
          status: input.deliveryStatus,
          notifiedAt: input.notifiedAt,
          airedAt: input.airedAt ?? null,
        });
        return Promise.resolve(true);
      }
      if (input.deliveryStatus === "skipped" || input.airedAt !== undefined) {
        return Promise.resolve(false);
      }
      if (existing.status === "failed") {
        existing.status = "pending";
        return Promise.resolve(true);
      }
      return Promise.resolve(false);
    },
    listPendingNotifications(animeId: number): Promise<PendingEpisodeNotification[]> {
      const prefix = `${String(animeId)}:`;
      const pending = [...rows.entries()]
        .filter(([key, row]) => key.startsWith(prefix) && row.status === "pending")
        .map(([key, row]) => ({
          episodeNumber: Number(key.slice(prefix.length)),
          notifiedAt: row.notifiedAt,
          airedAt: row.airedAt,
        }))
        .sort((left, right) => left.episodeNumber - right.episodeNumber);
      return Promise.resolve(pending);
    },
    markNotificationSkipped(animeId: number, episodeNumber: number): Promise<void> {
      const row = rows.get(keyFor(animeId, episodeNumber));
      if (row?.status !== "pending") {
        return Promise.reject(new Error("Could not mark episode notification as skipped"));
      }
      row.status = "skipped";
      return Promise.resolve();
    },
    listFailedNotifications(animeId: number): Promise<number[]> {
      const prefix = `${String(animeId)}:`;
      return Promise.resolve(
        [...rows.entries()]
          .filter(([key, row]) => key.startsWith(prefix) && row.status === "failed")
          .map(([key]) => Number(key.slice(prefix.length)))
          .sort((left, right) => left - right),
      );
    },
    markNotificationDelivered(animeId: number, episodeNumber: number, notifiedAt?: number): Promise<void> {
      const row = rows.get(keyFor(animeId, episodeNumber));
      if (row?.status !== "pending") {
        return Promise.reject(new Error("Could not mark episode notification as delivered"));
      }
      row.status = "delivered";
      if (notifiedAt !== undefined) {
        row.notifiedAt = notifiedAt;
      }
      return Promise.resolve();
    },
    markNotificationFailed(animeId: number, episodeNumber: number): Promise<void> {
      const row = rows.get(keyFor(animeId, episodeNumber));
      if (row?.status !== "pending") {
        return Promise.reject(new Error("Could not mark episode notification as failed"));
      }
      row.status = "failed";
      return Promise.resolve();
    },
  };
}

function createDelayedHarness(initialSettings: Partial<Settings> = {}) {
  const notifications = createFakeNotifications();
  const state: {
    following: Anime[];
    fresh: AnimeMetadata[];
    settings: Settings;
    now: number;
  } = {
    following: [],
    fresh: [],
    settings: { ...DEFAULT_SETTINGS, ...initialSettings },
    now: NOW,
  };
  const notify = vi.fn<(title: string, body: string) => Promise<void>>().mockResolvedValue(undefined);

  function deps(): EpisodeCheckDependencies {
    return createDeps({
      listFollowing: () => Promise.resolve(state.following),
      fetchMetadata: () => Promise.resolve(state.fresh),
      loadSettings: () => Promise.resolve(state.settings),
      refreshAnime: (metadata: AnimeMetadata, updatedAt: number) => {
        state.following = state.following.map((anime) =>
          anime.id === metadata.id ? { ...anime, ...metadata, updatedAt } : anime,
        );
        return Promise.resolve();
      },
      claimNotification: (input) => notifications.claimNotification(input),
      listPendingNotifications: (animeId) => notifications.listPendingNotifications(animeId),
      markNotificationSkipped: (animeId, episodeNumber) =>
        notifications.markNotificationSkipped(animeId, episodeNumber),
      listFailedNotifications: (animeId) => notifications.listFailedNotifications(animeId),
      markNotificationDelivered: (animeId, episodeNumber, notifiedAt) =>
        notifications.markNotificationDelivered(animeId, episodeNumber, notifiedAt),
      markNotificationFailed: (animeId, episodeNumber) =>
        notifications.markNotificationFailed(animeId, episodeNumber),
      notify,
      nowSeconds: () => state.now,
    });
  }

  return { state, notifications, notify, deps };
}

const AIR_TIME = NOW;

function scheduledEpisode(overrides: Partial<Anime> = {}): Anime {
  return makeAnime({
    status: "RELEASING",
    totalEpisodes: null,
    nextEpisodeNumber: 12,
    nextEpisodeAiringAt: AIR_TIME,
    followedAtEpisode: 11,
    ...overrides,
  });
}

function afterAiring(overrides: Partial<AnimeMetadata> = {}): AnimeMetadata {
  return makeAnimeMetadata({
    status: "RELEASING",
    totalEpisodes: null,
    nextEpisodeNumber: 13,
    nextEpisodeAiringAt: AIR_TIME + 7 * 86_400,
    ...overrides,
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

    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 0,
      newEpisodes: 0,
      notified: 0,
      autoCompleted: [],
    });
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

    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 1,
      notified: 1,
      autoCompleted: [],
    });
    expect(deps.refreshAnime).toHaveBeenCalledWith(fresh, NOW);
    expect(deps.claimNotification).toHaveBeenCalledTimes(1);
    expect(deps.claimNotification).toHaveBeenCalledWith({
      animeId: 21,
      episodeNumber: 12,
      notifiedAt: NOW,
      deliveryStatus: "pending",
    });
    expect(deps.notify).toHaveBeenCalledWith("One Piece", ui.notifications.newEpisodeBody(12));
    expect(deps.markNotificationDelivered).toHaveBeenCalledWith(21, 12);
  });

  it("refreshes platform links for followed anime without replaying episodes", async () => {
    const stored = makeAnime({ followedAtEpisode: 12 });
    const fresh = makeAnimeMetadata({
      nextEpisodeNumber: 13,
      platformLinks: [
        {
          site: "Crunchyroll",
          url: "https://www.crunchyroll.com/series/example",
          language: "English",
        },
      ],
    });
    const deps = createDeps({
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 0,
      notified: 0,
      autoCompleted: [],
    });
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

    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 0,
      notified: 0,
      autoCompleted: [],
    });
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

    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 1,
      notified: 1,
      autoCompleted: [],
    });
    expect(deps.claimNotification).toHaveBeenCalledWith({
      animeId: 21,
      episodeNumber: 1,
      notifiedAt: NOW,
      deliveryStatus: "pending",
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

    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 1,
      notified: 1,
      autoCompleted: [],
    });
    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 0,
      notified: 0,
      autoCompleted: [],
    });
    expect(deps.notify).toHaveBeenCalledTimes(1);
  });

  it("marks skipped episodes as seen and only notifies the latest one", async () => {
    const stored = makeAnime({ followedAtEpisode: 11 });
    const fresh = makeAnimeMetadata({ nextEpisodeNumber: 15 });
    const deps = createDeps({
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 1,
      notified: 1,
      autoCompleted: [],
    });
    const claims = vi.mocked(deps.claimNotification).mock.calls.map(([input]) => input);
    expect(claims).toEqual([
      { animeId: 21, episodeNumber: 12, notifiedAt: NOW, deliveryStatus: "skipped" },
      { animeId: 21, episodeNumber: 13, notifiedAt: NOW, deliveryStatus: "skipped" },
      { animeId: 21, episodeNumber: 14, notifiedAt: NOW, deliveryStatus: "pending" },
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
    await expect(runEpisodeCheck(disabled)).resolves.toEqual({
      checked: 1,
      newEpisodes: 1,
      notified: 0,
      autoCompleted: [],
    });
    expect(claimNotification).toHaveBeenCalledWith({
      animeId: 21,
      episodeNumber: 12,
      notifiedAt: NOW,
      deliveryStatus: "skipped",
    });
    expect(notify).not.toHaveBeenCalled();

    const enabled = createDeps({
      ...base,
      loadSettings: resolved({ ...DEFAULT_SETTINGS, notificationsEnabled: true }),
    });
    await expect(runEpisodeCheck(enabled)).resolves.toEqual({
      checked: 1,
      newEpisodes: 0,
      notified: 0,
      autoCompleted: [],
    });
    expect(notify).not.toHaveBeenCalled();
  });

  it("records new episodes as skipped for muted anime even when favorited", async () => {
    const stored = makeAnime({ followedAtEpisode: 11, notificationsMuted: true, isFavorite: true });
    const fresh = makeAnimeMetadata({ nextEpisodeNumber: 15 });
    const claimNotification = dedupeClaim();
    const notify = vi.fn<(title: string, body: string) => Promise<void>>().mockResolvedValue(undefined);
    const deps = createDeps({
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
      claimNotification,
      notify,
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 1,
      notified: 0,
      autoCompleted: [],
    });
    const claims = vi.mocked(claimNotification).mock.calls.map(([input]) => input);
    expect(claims).toEqual([
      { animeId: 21, episodeNumber: 12, notifiedAt: NOW, deliveryStatus: "skipped" },
      { animeId: 21, episodeNumber: 13, notifiedAt: NOW, deliveryStatus: "skipped" },
      { animeId: 21, episodeNumber: 14, notifiedAt: NOW, deliveryStatus: "skipped" },
    ]);
    expect(notify).not.toHaveBeenCalled();
    expect(deps.listFailedNotifications).not.toHaveBeenCalled();
  });

  it("records new episodes as skipped when notifying only favorites and the anime is not a favorite", async () => {
    const stored = makeAnime({ followedAtEpisode: 11, isFavorite: false });
    const fresh = makeAnimeMetadata({ nextEpisodeNumber: 13 });
    const notify = vi.fn<(title: string, body: string) => Promise<void>>().mockResolvedValue(undefined);
    const deps = createDeps({
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
      loadSettings: resolved({ ...DEFAULT_SETTINGS, notifyOnlyFavorites: true }),
      notify,
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 1,
      notified: 0,
      autoCompleted: [],
    });
    expect(deps.claimNotification).toHaveBeenCalledWith({
      animeId: 21,
      episodeNumber: 12,
      notifiedAt: NOW,
      deliveryStatus: "skipped",
    });
    expect(notify).not.toHaveBeenCalled();
  });

  it("notifies favorites when favorites-only mode is enabled", async () => {
    const stored = makeAnime({ followedAtEpisode: 11, isFavorite: true });
    const fresh = makeAnimeMetadata({ nextEpisodeNumber: 13 });
    const deps = createDeps({
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
      loadSettings: resolved({ ...DEFAULT_SETTINGS, notifyOnlyFavorites: true }),
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 1,
      notified: 1,
      autoCompleted: [],
    });
    expect(deps.claimNotification).toHaveBeenCalledWith({
      animeId: 21,
      episodeNumber: 12,
      notifiedAt: NOW,
      deliveryStatus: "pending",
    });
    expect(deps.notify).toHaveBeenCalledWith("One Piece", ui.notifications.newEpisodeBody(12));
  });

  it("does not send old episodes after unmuting or clearing the favorites-only filter", async () => {
    const stored = makeAnime({ followedAtEpisode: 11, notificationsMuted: true, isFavorite: false });
    const fresh = makeAnimeMetadata({ nextEpisodeNumber: 13 });
    const claimNotification = dedupeClaim();
    const notify = vi.fn<(title: string, body: string) => Promise<void>>().mockResolvedValue(undefined);
    const base = {
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
      claimNotification,
      notify,
    };

    const muted = createDeps({
      ...base,
      loadSettings: resolved({ ...DEFAULT_SETTINGS, notifyOnlyFavorites: true }),
    });
    await expect(runEpisodeCheck(muted)).resolves.toEqual({
      checked: 1,
      newEpisodes: 1,
      notified: 0,
      autoCompleted: [],
    });
    expect(notify).not.toHaveBeenCalled();

    const unmuted = makeAnime({ followedAtEpisode: 11, notificationsMuted: false, isFavorite: true });
    const unmutedDeps = createDeps({
      ...base,
      listFollowing: resolved([unmuted]),
      loadSettings: resolved({ ...DEFAULT_SETTINGS, notifyOnlyFavorites: false }),
    });
    await expect(runEpisodeCheck(unmutedDeps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 0,
      notified: 0,
      autoCompleted: [],
    });
    expect(notify).not.toHaveBeenCalled();
  });

  it("does not retry failed notifications while muted or filtered out", async () => {
    const stored = makeAnime({ followedAtEpisode: 12, notificationsMuted: true });
    const fresh = makeAnimeMetadata({ nextEpisodeNumber: 13 });
    const deps = createDeps({
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
      listFailedNotifications: resolved([12]),
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 0,
      notified: 0,
      autoCompleted: [],
    });
    expect(deps.listFailedNotifications).not.toHaveBeenCalled();
    expect(deps.claimNotification).not.toHaveBeenCalled();
    expect(deps.notify).not.toHaveBeenCalled();
  });

  it("retries failed deliveries, including episodes before the latest one", async () => {
    const stored = makeAnime({ followedAtEpisode: 11 });
    const fresh = makeAnimeMetadata({ nextEpisodeNumber: 13 });
    const statuses = new Map<string, "pending" | "failed" | "delivered" | "skipped">();
    const keyFor = (animeId: number, episodeNumber: number) => `${animeId}:${episodeNumber}`;
    const claimNotification = vi
      .fn<(input: ClaimNotificationInput) => Promise<boolean>>()
      .mockImplementation((input) => {
        const key = keyFor(input.animeId, input.episodeNumber);
        const status = statuses.get(key);
        if (status === undefined) {
          statuses.set(key, input.deliveryStatus);
          return Promise.resolve(true);
        }
        if (input.deliveryStatus === "pending" && status === "failed") {
          statuses.set(key, "pending");
          return Promise.resolve(true);
        }
        return Promise.resolve(false);
      });
    const notify = vi
      .fn<(title: string, body: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error("dbus unavailable"))
      .mockResolvedValue(undefined);
    const deps = createDeps({
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
      claimNotification,
      listFailedNotifications: vi
        .fn<(animeId: number) => Promise<number[]>>()
        .mockImplementation((animeId) =>
          Promise.resolve(
            [...statuses.entries()]
              .filter(([key, status]) => key.startsWith(`${animeId}:`) && status === "failed")
              .map(([key]) => Number(key.split(":")[1])),
          ),
        ),
      markNotificationFailed: vi
        .fn<(animeId: number, episodeNumber: number) => Promise<void>>()
        .mockImplementation((animeId, episodeNumber) => {
          statuses.set(keyFor(animeId, episodeNumber), "failed");
          return Promise.resolve();
        }),
      markNotificationDelivered: vi
        .fn<(animeId: number, episodeNumber: number) => Promise<void>>()
        .mockImplementation((animeId, episodeNumber) => {
          statuses.set(keyFor(animeId, episodeNumber), "delivered");
          return Promise.resolve();
        }),
      notify,
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 1,
      notified: 0,
      autoCompleted: [],
    });
    expect(statuses.get(keyFor(21, 12))).toBe("failed");
    expect(deps.markNotificationFailed).toHaveBeenCalledWith(21, 12);
    expect(deps.markNotificationDelivered).not.toHaveBeenCalled();

    const laterEpisode = makeAnimeMetadata({ nextEpisodeNumber: 14 });
    vi.mocked(deps.fetchMetadata).mockResolvedValue([laterEpisode]);
    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 1,
      notified: 2,
      autoCompleted: [],
    });
    expect(notify).toHaveBeenCalledTimes(3);
    expect(notify).toHaveBeenNthCalledWith(2, "One Piece", ui.notifications.newEpisodeBody(12));
    expect(notify).toHaveBeenNthCalledWith(3, "One Piece", ui.notifications.newEpisodeBody(13));
    expect(statuses.get(keyFor(21, 12))).toBe("delivered");
    expect(deps.markNotificationDelivered).toHaveBeenCalledWith(21, 12);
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

    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 2,
      newEpisodes: 1,
      notified: 1,
      autoCompleted: [],
    });
    expect(deps.claimNotification).toHaveBeenCalledTimes(1);
    expect(deps.claimNotification).toHaveBeenCalledWith({
      animeId: 2,
      episodeNumber: 12,
      notifiedAt: NOW,
      deliveryStatus: "pending",
    });
    expect(deps.notify).toHaveBeenCalledWith("Second", ui.notifications.newEpisodeBody(12));
  });

  it("skips anime that AniList did not return", async () => {
    const stored = makeAnime();
    const deps = createDeps({ listFollowing: resolved([stored]), fetchMetadata: resolved([]) });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 0,
      notified: 0,
      autoCompleted: [],
    });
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


  it("auto-completes a finished series after every episode is watched", async () => {
    const stored = makeAnime({
      status: "RELEASING",
      totalEpisodes: 12,
      nextEpisodeNumber: 12,
      nextEpisodeAiringAt: NOW,
      lastWatchedEpisode: 12,
    });
    const fresh = makeAnimeMetadata({
      status: "FINISHED",
      totalEpisodes: 12,
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
    });
    const setAnimeCompleted = vi
      .fn<(id: number, source: "auto" | "manual", completedAt: number) => Promise<void>>()
      .mockResolvedValue(undefined);
    const deps = createDeps({
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
      setAnimeCompleted,
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 0,
      notified: 0,
      autoCompleted: [{ id: 21, title: "One Piece" }],
    });
    expect(deps.refreshAnime).toHaveBeenCalledWith(fresh, NOW);
    expect(setAnimeCompleted).toHaveBeenCalledWith(21, "auto", NOW);
  });

  it.each([
    ["still releasing", { status: "RELEASING" as const, totalEpisodes: 12, lastWatchedEpisode: 12, completionManualOverride: false }],
    ["cancelled", { status: "CANCELLED" as const, totalEpisodes: 12, lastWatchedEpisode: 12, completionManualOverride: false }],
    ["unknown total", { status: "FINISHED" as const, totalEpisodes: null, lastWatchedEpisode: 12, completionManualOverride: false }],
    ["zero total", { status: "FINISHED" as const, totalEpisodes: 0, lastWatchedEpisode: 0, completionManualOverride: false }],
    ["partial progress", { status: "FINISHED" as const, totalEpisodes: 12, lastWatchedEpisode: 11, completionManualOverride: false }],
    ["manual override", { status: "FINISHED" as const, totalEpisodes: 12, lastWatchedEpisode: 12, completionManualOverride: true }],
  ])("does not auto-complete when %s", async (_label, overrides) => {
    const stored = makeAnime({
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      ...overrides,
    });
    const fresh = makeAnimeMetadata({
      status: overrides.status,
      totalEpisodes: overrides.totalEpisodes,
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
    });
    const setAnimeCompleted = vi.fn().mockResolvedValue(undefined);
    const deps = createDeps({
      listFollowing: resolved([stored]),
      fetchMetadata: resolved([fresh]),
      setAnimeCompleted,
    });

    await expect(runEpisodeCheck(deps)).resolves.toMatchObject({
      checked: 1,
      autoCompleted: [],
    });
    expect(setAnimeCompleted).not.toHaveBeenCalled();
  });

  it("checks completed anime without re-completing them or notifying old episodes", async () => {
    const stored = makeAnime({
      status: "FINISHED",
      totalEpisodes: 12,
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      lastWatchedEpisode: 12,
      completedAt: 1_700_000_100,
      completionSource: "manual",
    });
    const fresh = makeAnimeMetadata({
      status: "FINISHED",
      totalEpisodes: 12,
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
    });
    const clearAnimeCompletion = vi
      .fn<(id: number, updatedAt: number, manualOverride: boolean) => Promise<void>>()
      .mockResolvedValue(undefined);
    const setAnimeCompleted = vi.fn().mockResolvedValue(undefined);
    const deps = createDeps({
      listFollowing: resolved([]),
      listCompleted: resolved([stored]),
      fetchMetadata: resolved([fresh]),
      clearAnimeCompletion,
      setAnimeCompleted,
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 0,
      notified: 0,
      autoCompleted: [],
    });
    expect(deps.refreshAnime).toHaveBeenCalledWith(fresh, NOW);
    expect(clearAnimeCompletion).not.toHaveBeenCalled();
    expect(setAnimeCompleted).not.toHaveBeenCalled();
  });

  it.each([
    ["status changes", "RELEASING" as const, null],
    ["episode total changes", "FINISHED" as const, 13],
  ])("returns completed anime to Following when fresh metadata %s", async (_label, status, totalEpisodes) => {
    const stored = makeAnime({
      status: "FINISHED",
      totalEpisodes: 12,
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      lastWatchedEpisode: 12,
      completedAt: 1_700_000_100,
      completionSource: "manual",
    });
    const fresh = makeAnimeMetadata({
      status,
      totalEpisodes,
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
    });
    const clearAnimeCompletion = vi
      .fn<(id: number, updatedAt: number, manualOverride: boolean) => Promise<void>>()
      .mockResolvedValue(undefined);
    const setAnimeCompleted = vi.fn().mockResolvedValue(undefined);
    const deps = createDeps({
      listFollowing: resolved([]),
      listCompleted: resolved([stored]),
      fetchMetadata: resolved([fresh]),
      clearAnimeCompletion,
      setAnimeCompleted,
    });

    await expect(runEpisodeCheck(deps)).resolves.toEqual({
      checked: 1,
      newEpisodes: 0,
      notified: 0,
      autoCompleted: [],
    });
    expect(clearAnimeCompletion).toHaveBeenCalledWith(21, NOW, false);
    expect(setAnimeCompleted).not.toHaveBeenCalled();
  });

  describe("notification delay", () => {
    it("waits until air time plus the global delay and delivers exactly once", async () => {
      const harness = createDelayedHarness({ notificationDelayMinutes: 60 });
      harness.state.following = [scheduledEpisode()];
      harness.state.fresh = [afterAiring()];
      harness.state.now = AIR_TIME + 120;

      await expect(runEpisodeCheck(harness.deps())).resolves.toEqual({
        checked: 1,
        newEpisodes: 1,
        notified: 0,
        autoCompleted: [],

      });
      expect(harness.notify).not.toHaveBeenCalled();
      expect(harness.notifications.getRow(21, 12)).toEqual({
        status: "pending",
        notifiedAt: AIR_TIME + 120,
        airedAt: AIR_TIME,
      });

      harness.state.now = AIR_TIME + 3599;
      await expect(runEpisodeCheck(harness.deps())).resolves.toEqual({
        checked: 1,
        newEpisodes: 0,
        notified: 0,
        autoCompleted: [],

      });
      expect(harness.notifications.getRow(21, 12)?.status).toBe("pending");

      harness.state.now = AIR_TIME + 3600;
      await expect(runEpisodeCheck(harness.deps())).resolves.toEqual({
        checked: 1,
        newEpisodes: 0,
        notified: 1,
        autoCompleted: [],

      });
      expect(harness.notify).toHaveBeenCalledTimes(1);
      expect(harness.notify).toHaveBeenCalledWith("One Piece", ui.notifications.newEpisodeBody(12));
      expect(harness.notifications.getRow(21, 12)).toEqual({
        status: "delivered",
        notifiedAt: AIR_TIME + 3600,
        airedAt: AIR_TIME,
      });

      harness.state.now = AIR_TIME + 7200;
      await expect(runEpisodeCheck(harness.deps())).resolves.toEqual({
        checked: 1,
        newEpisodes: 0,
        notified: 0,
        autoCompleted: [],

      });
      expect(harness.notify).toHaveBeenCalledTimes(1);
    });

    it("uses a per-anime delay override instead of the global setting", async () => {
      const harness = createDelayedHarness({ notificationDelayMinutes: 360 });
      harness.state.following = [scheduledEpisode({ notificationDelayMinutes: 60 })];
      harness.state.fresh = [afterAiring()];
      harness.state.now = AIR_TIME + 120;

      await runEpisodeCheck(harness.deps());
      harness.state.now = AIR_TIME + 3600;
      await expect(runEpisodeCheck(harness.deps())).resolves.toMatchObject({ notified: 1 });

      const overrideLater = createDelayedHarness({ notificationDelayMinutes: 0 });
      overrideLater.state.following = [scheduledEpisode({ notificationDelayMinutes: 60 })];
      overrideLater.state.fresh = [afterAiring()];
      overrideLater.state.now = AIR_TIME + 120;
      await runEpisodeCheck(overrideLater.deps());
      overrideLater.state.now = AIR_TIME + 3599;
      await expect(runEpisodeCheck(overrideLater.deps())).resolves.toMatchObject({ notified: 0 });
    });

    it("delivers after an app restart when the due time passed while closed", async () => {
      const harness = createDelayedHarness({ notificationDelayMinutes: 360 });
      harness.state.following = [scheduledEpisode()];
      harness.state.fresh = [afterAiring()];
      harness.state.now = AIR_TIME + 60;

      await runEpisodeCheck(harness.deps());
      expect(harness.notifications.getRow(21, 12)?.status).toBe("pending");

      // A new dependency instance models a fresh app process reading the persisted pending row.
      harness.state.now = AIR_TIME + 21_600;
      await expect(runEpisodeCheck(harness.deps())).resolves.toEqual({
        checked: 1,
        newEpisodes: 0,
        notified: 1,
        autoCompleted: [],

      });
      expect(harness.notify).toHaveBeenCalledTimes(1);
      expect(harness.notifications.getRow(21, 12)?.status).toBe("delivered");
    });

    it("postpones waiting episodes when the delay increases and never re-notifies delivered ones", async () => {
      const harness = createDelayedHarness({ notificationDelayMinutes: 60 });
      harness.state.following = [scheduledEpisode()];
      harness.state.fresh = [afterAiring()];
      harness.state.now = AIR_TIME + 120;
      await runEpisodeCheck(harness.deps());

      harness.state.settings = { ...harness.state.settings, notificationDelayMinutes: 180 };
      harness.state.now = AIR_TIME + 3600;
      await expect(runEpisodeCheck(harness.deps())).resolves.toMatchObject({ notified: 0 });
      harness.state.now = AIR_TIME + 10_800;
      await expect(runEpisodeCheck(harness.deps())).resolves.toMatchObject({ notified: 1 });

      harness.state.settings = { ...harness.state.settings, notificationDelayMinutes: 0 };
      harness.state.now = AIR_TIME + 20_000;
      await expect(runEpisodeCheck(harness.deps())).resolves.toMatchObject({ notified: 0 });
      expect(harness.notify).toHaveBeenCalledTimes(1);
    });

    it("delivers an already-due waiting episode once when the delay is reduced", async () => {
      const harness = createDelayedHarness({ notificationDelayMinutes: 360 });
      harness.state.following = [scheduledEpisode()];
      harness.state.fresh = [afterAiring()];
      harness.state.now = AIR_TIME + 120;
      await runEpisodeCheck(harness.deps());

      harness.state.settings = { ...harness.state.settings, notificationDelayMinutes: 60 };
      harness.state.now = AIR_TIME + 4000;
      await expect(runEpisodeCheck(harness.deps())).resolves.toMatchObject({ notified: 1 });
      await expect(runEpisodeCheck(harness.deps())).resolves.toMatchObject({ notified: 0 });
      expect(harness.notify).toHaveBeenCalledTimes(1);
    });

    it("keeps the last episode of a finished series pending until its delay elapses", async () => {
      const harness = createDelayedHarness({ notificationDelayMinutes: 1440 });
      harness.state.following = [
        scheduledEpisode({ status: "RELEASING", totalEpisodes: 12, nextEpisodeNumber: 12 }),
      ];
      harness.state.fresh = [
        makeAnimeMetadata({
          status: "FINISHED",
          totalEpisodes: 12,
          nextEpisodeNumber: null,
          nextEpisodeAiringAt: null,
        }),
      ];
      harness.state.now = AIR_TIME + 120;

      await expect(runEpisodeCheck(harness.deps())).resolves.toMatchObject({
        newEpisodes: 1,
        notified: 0,
      });
      expect(harness.notifications.getRow(21, 12)).toEqual({
        status: "pending",
        notifiedAt: AIR_TIME + 120,
        airedAt: AIR_TIME,
      });

      harness.state.now = AIR_TIME + 86_400 - 1;
      await expect(runEpisodeCheck(harness.deps())).resolves.toMatchObject({ notified: 0 });

      harness.state.now = AIR_TIME + 86_400;
      await expect(runEpisodeCheck(harness.deps())).resolves.toMatchObject({ notified: 1 });
      await expect(runEpisodeCheck(harness.deps())).resolves.toMatchObject({ notified: 0 });
      expect(harness.notify).toHaveBeenCalledTimes(1);
      expect(harness.notify).toHaveBeenCalledWith("One Piece", ui.notifications.newEpisodeBody(12));
    });

    it("preserves earlier waiting episodes while newer episodes air", async () => {
      const nextAirTime = AIR_TIME + 3600;
      const harness = createDelayedHarness({ notificationDelayMinutes: 1440 });
      harness.state.following = [scheduledEpisode()];
      harness.state.fresh = [
        afterAiring({ nextEpisodeNumber: 13, nextEpisodeAiringAt: nextAirTime }),
      ];
      harness.state.now = AIR_TIME + 60;
      await runEpisodeCheck(harness.deps());

      harness.state.fresh = [
        afterAiring({ nextEpisodeNumber: 14, nextEpisodeAiringAt: nextAirTime + 7 * 86_400 }),
      ];
      harness.state.now = nextAirTime + 60;
      await expect(runEpisodeCheck(harness.deps())).resolves.toMatchObject({ notified: 0 });
      expect(harness.notifications.getRow(21, 12)?.status).toBe("pending");
      expect(harness.notifications.getRow(21, 13)).toEqual({
        status: "pending",
        notifiedAt: nextAirTime + 60,
        airedAt: nextAirTime,
      });

      harness.state.now = AIR_TIME + 86_400;
      await expect(runEpisodeCheck(harness.deps())).resolves.toMatchObject({ notified: 1 });
      expect(harness.notifications.getRow(21, 12)?.status).toBe("delivered");
      expect(harness.notifications.getRow(21, 13)?.status).toBe("pending");

      harness.state.now = nextAirTime + 86_400;
      await expect(runEpisodeCheck(harness.deps())).resolves.toMatchObject({ notified: 1 });
      expect(harness.notifications.getRow(21, 13)?.status).toBe("delivered");
    });

    it("marks waiting episodes skipped when notifications are muted before the due time", async () => {
      const harness = createDelayedHarness({ notificationDelayMinutes: 60 });
      harness.state.following = [scheduledEpisode()];
      harness.state.fresh = [afterAiring()];
      harness.state.now = AIR_TIME + 120;
      await runEpisodeCheck(harness.deps());

      harness.state.following = harness.state.following.map((anime) => ({
        ...anime,
        notificationsMuted: true,
      }));
      harness.state.now = AIR_TIME + 3600;
      await expect(runEpisodeCheck(harness.deps())).resolves.toMatchObject({ notified: 0 });
      expect(harness.notify).not.toHaveBeenCalled();
      expect(harness.notifications.getRow(21, 12)?.status).toBe("skipped");

      harness.state.now = AIR_TIME + 7200;
      await expect(runEpisodeCheck(harness.deps())).resolves.toMatchObject({ notified: 0 });
      expect(harness.notifications.getRow(21, 12)?.status).toBe("skipped");
    });

    it("uses check time conservatively when no scheduled air time was observed", async () => {
      const harness = createDelayedHarness({ notificationDelayMinutes: 60 });
      harness.state.following = [
        makeAnime({
          status: "NOT_YET_RELEASED",
          totalEpisodes: 12,
          nextEpisodeNumber: null,
          nextEpisodeAiringAt: null,
          followedAtEpisode: 0,
        }),
      ];
      harness.state.fresh = [
        makeAnimeMetadata({
          status: "RELEASING",
          totalEpisodes: 12,
          nextEpisodeNumber: 2,
          nextEpisodeAiringAt: AIR_TIME + 7 * 86_400,
        }),
      ];
      harness.state.now = AIR_TIME + 100;

      await runEpisodeCheck(harness.deps());
      expect(harness.notifications.getRow(21, 1)).toEqual({
        status: "pending",
        notifiedAt: AIR_TIME + 100,
        airedAt: AIR_TIME + 100,
      });
      harness.state.now = AIR_TIME + 3699;
      await expect(runEpisodeCheck(harness.deps())).resolves.toMatchObject({ notified: 0 });
      harness.state.now = AIR_TIME + 3700;
      await expect(runEpisodeCheck(harness.deps())).resolves.toMatchObject({ notified: 1 });
    });
  });
});
