import { latestAiredEpisode } from "@/services/episodes";
import { httpsUrlSchema, isSafeHttpsUrl } from "@/services/url";
import type { Anime } from "@/types/domain";

export type WatchSource = "manual" | "streaming" | "series";

export interface WatchLink {
  url: string;
  source: WatchSource;
  /** Platform reported by AniList for a streaming link; null for manual and series links. */
  site: string | null;
}

type WatchAnime = Pick<
  Anime,
  "manualWatchUrl" | "streamingEpisodes" | "siteUrl" | "status" | "totalEpisodes" | "nextEpisodeNumber"
>;

/**
 * AniList streaming episodes are titled like "Episode 130 - ...". Only an
 * explicit episode marker followed by an integer counts; decimals and other
 * numbers are ignored.
 */
const EPISODE_TITLE_PATTERN = /^(?:episode|ep\.?|epis[oó]dio)\s*(\d+)(?![\d.])/i;

export function parseStreamingEpisodeNumber(title: string): number | null {
  const match = EPISODE_TITLE_PATTERN.exec(title.trim());
  const digits = match?.[1];
  if (digits === undefined) {
    return null;
  }
  const parsed = Number.parseInt(digits, 10);
  return parsed > 0 ? parsed : null;
}

function platformRank(site: string, preferredPlatforms: readonly string[]): number {
  const index = preferredPlatforms.indexOf(site);
  return index === -1 ? Number.MAX_SAFE_INTEGER : index;
}

/**
 * Resolves where the "watch" button should go (D7). Order:
 *
 * 1. Saved manual https link.
 * 2. AniList streaming episode matching the latest aired episode, ordered by
 *    the preferred platforms setting. Non-https links are rejected, never
 *    upgraded.
 * 3. AniList series page.
 *
 * No URL is ever constructed or guessed. Returns null only when even the
 * stored series page is not a valid https URL (e.g. a corrupted row).
 */
export function resolveWatchLink(anime: WatchAnime, preferredPlatforms: readonly string[]): WatchLink | null {
  if (anime.manualWatchUrl !== null && isSafeHttpsUrl(anime.manualWatchUrl)) {
    return { url: anime.manualWatchUrl, source: "manual", site: null };
  }

  const latest = latestAiredEpisode(anime);
  if (latest !== null && latest > 0) {
    const preferred = preferredPlatforms.slice(0, 50);
    const matching = anime.streamingEpisodes
      .map((episode, index) => ({ episode, index }))
      .filter(
        ({ episode }) =>
          isSafeHttpsUrl(episode.url) && parseStreamingEpisodeNumber(episode.title) === latest,
      )
      .sort(
        (first, second) =>
          platformRank(first.episode.site, preferred) - platformRank(second.episode.site, preferred) ||
          first.index - second.index,
      );

    const best = matching[0];
    if (best !== undefined) {
      return {
        url: best.episode.url,
        source: "streaming",
        site: best.episode.site.trim().length > 0 ? best.episode.site.trim() : null,
      };
    }
  }

  const seriesUrl = httpsUrlSchema.safeParse(anime.siteUrl);
  if (!seriesUrl.success) {
    return null;
  }
  return { url: seriesUrl.data, source: "series", site: null };
}
