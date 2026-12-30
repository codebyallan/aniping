import { ui } from "@/i18n";
import { primaryTitle } from "@/lib/anime";
import { getAniListClient } from "@/services/anilist";
import { latestAiredEpisode } from "@/services/episodes";
import { notifyEpisode } from "@/services/native";
import {
  claimEpisodeNotification,
  listFailedEpisodeNotifications,
  listPendingEpisodeNotifications,
  markEpisodeNotificationDelivered,
  markEpisodeNotificationFailed,
  markEpisodeNotificationSkipped,
  type ClaimNotificationInput,
  type PendingEpisodeNotification,
} from "@/services/repositories/notificationRepository";
import {
  clearAnimeCompletion,
  listCompleted,
  listFollowing,
  refreshAnime,
  setAnimeCompleted,
} from "@/services/repositories/animeRepository";
import { loadSettings } from "@/services/repositories/settingsRepository";
import {
  completionInvalidatedByMetadata,
  isEligibleForAutoCompletion,
} from "@/services/watchProgress";
import type { Anime, AnimeMetadata, NotificationDelayMinutes } from "@/types/domain";
import type { Settings } from "@/types/settings";

/**
 * Upper bound for marking intermediate episodes as seen during one check. A
 * long gap only needs the latest episode to be claimed to prevent duplicates;
 * the bound protects SQLite and the UI from a malformed episode number.
 */
const MAX_BACKFILL_MARKERS = 200;

export interface EpisodeCheckDependencies {
  listFollowing: () => Promise<Anime[]>;
  listCompleted?: () => Promise<Anime[]>;
  fetchMetadata: (ids: number[]) => Promise<AnimeMetadata[]>;
  loadSettings: () => Promise<Settings>;
  refreshAnime: (metadata: AnimeMetadata, updatedAt: number) => Promise<void>;
  clearAnimeCompletion?: (
    id: number,
    updatedAt: number,
    manualOverride: boolean,
  ) => Promise<void>;
  setAnimeCompleted?: (
    id: number,
    source: "auto" | "manual",
    completedAt: number,
  ) => Promise<void>;
  claimNotification: (input: ClaimNotificationInput) => Promise<boolean>;
  listPendingNotifications?: (animeId: number) => Promise<PendingEpisodeNotification[]>;
  markNotificationSkipped?: (animeId: number, episodeNumber: number) => Promise<void>;
  listFailedNotifications: (animeId: number) => Promise<number[]>;
  markNotificationDelivered: (animeId: number, episodeNumber: number, notifiedAt?: number) => Promise<void>;
  markNotificationFailed: (animeId: number, episodeNumber: number) => Promise<void>;
  notify: (title: string, body: string) => Promise<void>;
  nowSeconds: () => number;
}

export interface AutoCompletedAnime {
  id: number;
  title: string;
}

export interface EpisodeCheckResult {
  checked: number;
  newEpisodes: number;
  notified: number;
  autoCompleted: AutoCompletedAnime[];
}

function resolveDelayMinutes(anime: Anime, settings: Settings): NotificationDelayMinutes {
  return anime.notificationDelayMinutes ?? settings.notificationDelayMinutes;
}

/**
 * Finds the scheduled air time for an episode. The stored row holds the
 * schedule observed on the previous check, which is the episode that just
 * aired after AniList advances. If no schedule was observed, detection time is
 * the conservative fallback so a delayed notification is never sent early.
 */
function resolveEpisodeAirTime(
  stored: Anime,
  fresh: AnimeMetadata,
  episodeNumber: number,
  now: number,
): number {
  if (stored.nextEpisodeNumber === episodeNumber && stored.nextEpisodeAiringAt !== null) {
    return stored.nextEpisodeAiringAt;
  }
  if (fresh.nextEpisodeNumber === episodeNumber && fresh.nextEpisodeAiringAt !== null) {
    return fresh.nextEpisodeAiringAt;
  }
  return now;
}

/**
 * Checks every followed anime against fresh AniList metadata. New episodes are
 * claimed before delivery to prevent concurrent duplicates. Failed deliveries
 * remain retryable, delayed episodes stay pending until their due time, and
 * episodes at or below the follow baseline are never notified.
 */
export async function runEpisodeCheck(deps: EpisodeCheckDependencies): Promise<EpisodeCheckResult> {
  const following = await deps.listFollowing();
  const completed = deps.listCompleted ? await deps.listCompleted() : [];
  const tracked = [...following, ...completed];
  if (tracked.length === 0) {
    return { checked: 0, newEpisodes: 0, notified: 0, autoCompleted: [] };
  }

  const [freshList, settings] = await Promise.all([
    deps.fetchMetadata(tracked.map((anime) => anime.id)),
    deps.loadSettings(),
  ]);
  const freshById = new Map(freshList.map((metadata) => [metadata.id, metadata]));
  const now = deps.nowSeconds();

  let newEpisodes = 0;
  let notified = 0;
  const autoCompleted: AutoCompletedAnime[] = [];

  for (const stored of tracked) {
    const fresh = freshById.get(stored.id);
    if (fresh === undefined) {
      continue;
    }

    try {
      await deps.refreshAnime(fresh, now);

      if (stored.completedAt !== null) {
        if (completionInvalidatedByMetadata(stored, fresh) && deps.clearAnimeCompletion) {
          await deps.clearAnimeCompletion(stored.id, now, false);
        }
      } else if (
        deps.setAnimeCompleted &&
        isEligibleForAutoCompletion({
          status: fresh.status,
          totalEpisodes: fresh.totalEpisodes,
          lastWatchedEpisode: stored.lastWatchedEpisode,
          completionManualOverride: stored.completionManualOverride,
        })
      ) {
        await deps.setAnimeCompleted(stored.id, "auto", now);
        autoCompleted.push({ id: stored.id, title: primaryTitle(fresh) });
      }

      const notificationsAllowed =
        settings.notificationsEnabled &&
        !stored.notificationsMuted &&
        (!settings.notifyOnlyFavorites || stored.isFavorite);
      const delayMinutes = resolveDelayMinutes(stored, settings);

      if (notificationsAllowed) {
        try {
          const failedEpisodes = await deps.listFailedNotifications(stored.id);
          for (const episodeNumber of failedEpisodes) {
            const claimed = await deps.claimNotification({
              animeId: stored.id,
              episodeNumber,
              notifiedAt: now,
              deliveryStatus: "pending",
            });
            if (claimed && (await deliverNotification(deps, stored.id, fresh, episodeNumber))) {
              notified += 1;
            }
          }
        } catch (cause: unknown) {
          console.error("Failed to retry episode notifications", stored.id, cause);
        }
      }

      const baseline = stored.followedAtEpisode;
      const pending: PendingEpisodeNotification[] = deps.listPendingNotifications
        ? await deps.listPendingNotifications(stored.id)
        : [];
      for (const item of pending) {
        const shouldSkip =
          !notificationsAllowed ||
          baseline === null ||
          item.episodeNumber <= baseline;
        if (shouldSkip) {
          if (deps.markNotificationSkipped) {
            await deps.markNotificationSkipped(stored.id, item.episodeNumber);
          }
          continue;
        }

        const airedAt = item.airedAt ?? item.notifiedAt;
        if (now < airedAt + delayMinutes * 60) {
          continue;
        }

        const deliveredAt = item.notifiedAt === now ? undefined : now;
        if (await deliverNotification(deps, stored.id, fresh, item.episodeNumber, deliveredAt)) {
          notified += 1;
        }
      }

      const latest = latestAiredEpisode(fresh);
      if (latest === null || baseline === null || latest <= baseline) {
        continue;
      }

      const firstBackfill = Math.max(baseline + 1, latest - MAX_BACKFILL_MARKERS);

      if (!notificationsAllowed) {
        for (let episode = firstBackfill; episode <= latest; episode += 1) {
          const claimed = await deps.claimNotification({
            animeId: stored.id,
            episodeNumber: episode,
            notifiedAt: now,
            deliveryStatus: "skipped",
          });
          if (episode === latest && claimed) {
            newEpisodes += 1;
          }
        }
        continue;
      }

      if (delayMinutes === 0) {
        for (let episode = firstBackfill; episode < latest; episode += 1) {
          await deps.claimNotification({
            animeId: stored.id,
            episodeNumber: episode,
            notifiedAt: now,
            deliveryStatus: "skipped",
          });
        }

        const claimed = await deps.claimNotification({
          animeId: stored.id,
          episodeNumber: latest,
          notifiedAt: now,
          deliveryStatus: "pending",
        });
        if (!claimed) {
          continue;
        }
        newEpisodes += 1;
        if (await deliverNotification(deps, stored.id, fresh, latest)) {
          notified += 1;
        }
        continue;
      }

      for (let episode = firstBackfill; episode <= latest; episode += 1) {
        const airedAt = resolveEpisodeAirTime(stored, fresh, episode, now);
        const claimed = await deps.claimNotification({
          animeId: stored.id,
          episodeNumber: episode,
          notifiedAt: now,
          deliveryStatus: "pending",
          airedAt,
        });
        if (!claimed) {
          continue;
        }
        if (episode === latest) {
          newEpisodes += 1;
        }
        if (now >= airedAt + delayMinutes * 60) {
          if (await deliverNotification(deps, stored.id, fresh, episode)) {
            notified += 1;
          }
        }
      }
    } catch (cause: unknown) {
      console.error("Failed to check followed anime", stored.id, cause);
    }
  }

  return { checked: tracked.length, newEpisodes, notified, autoCompleted };
}

async function deliverNotification(
  deps: EpisodeCheckDependencies,
  animeId: number,
  anime: AnimeMetadata,
  episodeNumber: number,
  deliveredAt?: number,
): Promise<boolean> {
  try {
    await deps.notify(primaryTitle(anime), ui.notifications.newEpisodeBody(episodeNumber));
  } catch (cause: unknown) {
    console.error("Failed to deliver episode notification", cause);
    try {
      await deps.markNotificationFailed(animeId, episodeNumber);
    } catch (stateError: unknown) {
      console.error("Failed to record episode notification failure", stateError);
    }
    return false;
  }

  try {
    if (deliveredAt === undefined) {
      await deps.markNotificationDelivered(animeId, episodeNumber);
    } else {
      await deps.markNotificationDelivered(animeId, episodeNumber, deliveredAt);
    }
  } catch (cause: unknown) {
    console.error("Failed to record successful episode notification", cause);
  }
  return true;
}

/** Production check using the shared AniList client, SQLite and Rust commands. */
export async function checkForNewEpisodes(): Promise<EpisodeCheckResult> {
  return runEpisodeCheck({
    listFollowing,
    listCompleted,
    fetchMetadata: (ids) => getAniListClient().fetchByIds(ids),
    loadSettings,
    refreshAnime,
    clearAnimeCompletion,
    setAnimeCompleted,
    claimNotification: claimEpisodeNotification,
    listPendingNotifications: listPendingEpisodeNotifications,
    markNotificationSkipped: markEpisodeNotificationSkipped,
    listFailedNotifications: listFailedEpisodeNotifications,
    markNotificationDelivered: markEpisodeNotificationDelivered,
    markNotificationFailed: markEpisodeNotificationFailed,
    notify: notifyEpisode,
    nowSeconds: () => Math.floor(Date.now() / 1000),
  });
}
