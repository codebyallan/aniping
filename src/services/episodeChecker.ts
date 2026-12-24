import { ui } from "@/i18n";
import { primaryTitle } from "@/lib/anime";
import { getAniListClient } from "@/services/anilist";
import { latestAiredEpisode } from "@/services/episodes";
import { notifyEpisode } from "@/services/native";
import {
  claimEpisodeNotification,
  listFailedEpisodeNotifications,
  markEpisodeNotificationDelivered,
  markEpisodeNotificationFailed,
  type ClaimNotificationInput,
} from "@/services/repositories/notificationRepository";
import { listFollowing, refreshAnime } from "@/services/repositories/animeRepository";
import { loadSettings } from "@/services/repositories/settingsRepository";
import type { Anime, AnimeMetadata } from "@/types/domain";
import type { Settings } from "@/types/settings";

/**
 * Upper bound for marking intermediate episodes as seen during one check. A
 * long gap only needs the latest episode to be claimed to prevent duplicates;
 * the bound protects SQLite and the UI from a malformed episode number.
 */
const MAX_BACKFILL_MARKERS = 200;

export interface EpisodeCheckDependencies {
  listFollowing: () => Promise<Anime[]>;
  fetchMetadata: (ids: number[]) => Promise<AnimeMetadata[]>;
  loadSettings: () => Promise<Settings>;
  refreshAnime: (metadata: AnimeMetadata, updatedAt: number) => Promise<void>;
  claimNotification: (input: ClaimNotificationInput) => Promise<boolean>;
  listFailedNotifications: (animeId: number) => Promise<number[]>;
  markNotificationDelivered: (animeId: number, episodeNumber: number) => Promise<void>;
  markNotificationFailed: (animeId: number, episodeNumber: number) => Promise<void>;
  notify: (title: string, body: string) => Promise<void>;
  nowSeconds: () => number;
}

export interface EpisodeCheckResult {
  checked: number;
  newEpisodes: number;
  notified: number;
}

/**
 * Checks every followed anime against fresh AniList metadata. New episodes are
 * claimed before delivery to prevent concurrent duplicates. Failed deliveries
 * remain retryable, and episodes at or below the follow baseline are never
 * notified.
 */
export async function runEpisodeCheck(deps: EpisodeCheckDependencies): Promise<EpisodeCheckResult> {
  const following = await deps.listFollowing();
  if (following.length === 0) {
    return { checked: 0, newEpisodes: 0, notified: 0 };
  }

  const [freshList, settings] = await Promise.all([
    deps.fetchMetadata(following.map((anime) => anime.id)),
    deps.loadSettings(),
  ]);
  const freshById = new Map(freshList.map((metadata) => [metadata.id, metadata]));
  const now = deps.nowSeconds();

  let newEpisodes = 0;
  let notified = 0;

  for (const stored of following) {
    const fresh = freshById.get(stored.id);
    if (fresh === undefined) {
      continue;
    }

    try {
      await deps.refreshAnime(fresh, now);

      const notificationsAllowed =
        settings.notificationsEnabled &&
        !stored.notificationsMuted &&
        (!settings.notifyOnlyFavorites || stored.isFavorite);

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

      const latest = latestAiredEpisode(fresh);
      const baseline = stored.followedAtEpisode;
      if (latest === null || baseline === null || latest <= baseline) {
        continue;
      }

      const firstBackfill = Math.max(baseline + 1, latest - MAX_BACKFILL_MARKERS);
      for (let episode = firstBackfill; episode < latest; episode += 1) {
        await deps.claimNotification({
          animeId: stored.id,
          episodeNumber: episode,
          notifiedAt: now,
          deliveryStatus: "skipped",
        });
      }

      const claim: ClaimNotificationInput = {
        animeId: stored.id,
        episodeNumber: latest,
        notifiedAt: now,
        deliveryStatus: notificationsAllowed ? "pending" : "skipped",
      };
      const claimed = await deps.claimNotification(claim);
      if (!claimed) {
        continue;
      }
      newEpisodes += 1;

      if (!notificationsAllowed) {
        continue;
      }

      if (await deliverNotification(deps, stored.id, fresh, latest)) {
        notified += 1;
      }
    } catch (cause: unknown) {
      console.error("Failed to check followed anime", stored.id, cause);
    }
  }

  return { checked: following.length, newEpisodes, notified };
}

async function deliverNotification(
  deps: EpisodeCheckDependencies,
  animeId: number,
  anime: AnimeMetadata,
  episodeNumber: number,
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
    await deps.markNotificationDelivered(animeId, episodeNumber);
  } catch (cause: unknown) {
    console.error("Failed to record successful episode notification", cause);
  }
  return true;
}

/** Production check using the shared AniList client, SQLite and Rust commands. */
export async function checkForNewEpisodes(): Promise<EpisodeCheckResult> {
  return runEpisodeCheck({
    listFollowing,
    fetchMetadata: (ids) => getAniListClient().fetchByIds(ids),
    loadSettings,
    refreshAnime,
    claimNotification: claimEpisodeNotification,
    listFailedNotifications: listFailedEpisodeNotifications,
    markNotificationDelivered: markEpisodeNotificationDelivered,
    markNotificationFailed: markEpisodeNotificationFailed,
    notify: notifyEpisode,
    nowSeconds: () => Math.floor(Date.now() / 1000),
  });
}
