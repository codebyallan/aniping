import { ui } from "@/i18n";
import { primaryTitle } from "@/lib/anime";
import { getAniListClient } from "@/services/anilist";
import { latestAiredEpisode } from "@/services/episodes";
import { notifyEpisode } from "@/services/native";
import {
  claimEpisodeNotification,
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
 * recorded before delivery (D6), so a crash or a repeat check can never notify
 * the same episode twice, and episodes at or below the follow baseline are
 * never notified.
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
          delivered: false,
        });
      }

      const claim = {
        animeId: stored.id,
        episodeNumber: latest,
        notifiedAt: now,
        delivered: settings.notificationsEnabled,
      };
      const claimed = await deps.claimNotification(claim);
      if (!claimed) {
        continue;
      }
      newEpisodes += 1;

      if (!settings.notificationsEnabled) {
        continue;
      }

      try {
        await deps.notify(primaryTitle(fresh), ui.notifications.newEpisodeBody(latest));
        notified += 1;
      } catch (cause: unknown) {
        // The row was already claimed, so a failed delivery is never retried
        // as a duplicate notification.
        console.error("Failed to deliver episode notification", cause);
      }
    } catch (cause: unknown) {
      console.error("Failed to check followed anime", stored.id, cause);
    }
  }

  return { checked: following.length, newEpisodes, notified };
}

/** Production check using the shared AniList client, SQLite and Rust commands. */
export async function checkForNewEpisodes(): Promise<EpisodeCheckResult> {
  return runEpisodeCheck({
    listFollowing,
    fetchMetadata: (ids) => getAniListClient().fetchByIds(ids),
    loadSettings,
    refreshAnime,
    claimNotification: claimEpisodeNotification,
    notify: notifyEpisode,
    nowSeconds: () => Math.floor(Date.now() / 1000),
  });
}
