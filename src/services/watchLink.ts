import { latestAiredEpisode } from "@/services/episodes";
import { httpsUrlSchema, isSafeHttpsUrl } from "@/services/url";
import { getWatchProgress } from "@/services/watchProgress";
import type { Anime, StreamingPlatformLink } from "@/types/domain";
import { OTHER_PLATFORMS, PLATFORM_OPTIONS } from "@/types/settings";

export type WatchSource = "manual" | "streaming" | "series";

export interface WatchLink {
  url: string;
  source: WatchSource;
  /** Platform reported by AniList for a streaming link; null for manual and series links. */
  site: string | null;
}

type WatchAnime = Pick<
  Anime,
  | "manualWatchUrl"
  | "streamingEpisodes"
  | "siteUrl"
  | "status"
  | "totalEpisodes"
  | "nextEpisodeNumber"
  | "lastWatchedEpisode"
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

export function normalizePlatformName(site: string): string {
  const normalized = site
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\+/g, "plus")
    .replace(/[^a-z0-9]/g, "");

  if (normalized === "amazonprimevideo" || normalized === "amazonvideo") {
    return "primevideo";
  }
  if (normalized === "hbomax") {
    return "max";
  }
  return normalized;
}

function platformRank(site: string, preferredPlatforms: readonly string[]): number {
  const index = preferredPlatforms.findIndex(
    (preferred) => normalizePlatformName(preferred) === normalizePlatformName(site),
  );
  if (index !== -1) {
    return index;
  }

  return isKnownPlatform(site) || !preferredPlatforms.includes(OTHER_PLATFORMS)
    ? Number.MAX_SAFE_INTEGER
    : preferredPlatforms.indexOf(OTHER_PLATFORMS);
}

function isKnownPlatform(site: string): boolean {
  const normalized = normalizePlatformName(site);
  return PLATFORM_OPTIONS.some(
    (platform) => platform !== OTHER_PLATFORMS && normalizePlatformName(platform) === normalized,
  );
}

function isPlatformEnabled(site: string, preferredPlatforms: readonly string[]): boolean {
  const normalized = normalizePlatformName(site);
  if (preferredPlatforms.some((platform) => normalizePlatformName(platform) === normalized)) {
    return true;
  }

  return !isKnownPlatform(site) && preferredPlatforms.includes(OTHER_PLATFORMS);
}

export function orderPlatformLinks(
  links: readonly StreamingPlatformLink[],
  preferredPlatforms: readonly string[],
  options: { includeUnchecked?: boolean } = {},
): StreamingPlatformLink[] {
  const byPlatform = new Map<string, { link: StreamingPlatformLink; index: number }>();
  links.forEach((link, index) => {
    if (!options.includeUnchecked && !isPlatformEnabled(link.site, preferredPlatforms)) {
      return;
    }
    const key = normalizePlatformName(link.site);
    if (!byPlatform.has(key)) {
      byPlatform.set(key, { link, index });
    }
  });

  return [...byPlatform.values()]
    .sort(
      (first, second) =>
        platformRank(first.link.site, preferredPlatforms) - platformRank(second.link.site, preferredPlatforms) ||
        first.index - second.index,
    )
    .map(({ link }) => link);
}

/**
 * Resolves an AniList streaming episode link for an exact episode number.
 * Non-https links are rejected, never upgraded.
 */
export function resolveEpisodeLink(
  anime: WatchAnime,
  preferredPlatforms: readonly string[],
  episodeNumber: number,
): WatchLink | null {
  if (!Number.isInteger(episodeNumber) || episodeNumber <= 0) {
    return null;
  }
  const preferred = preferredPlatforms.slice(0, 50);
  const matching = anime.streamingEpisodes
    .map((episode, index) => ({ episode, index }))
    .filter(
      ({ episode }) =>
        isSafeHttpsUrl(episode.url) &&
        parseStreamingEpisodeNumber(episode.title) === episodeNumber &&
        isPlatformEnabled(episode.site, preferred),
    )
    .sort(
      (first, second) =>
        platformRank(first.episode.site, preferred) - platformRank(second.episode.site, preferred) ||
        first.index - second.index,
    );

  const best = matching[0];
  if (best === undefined) {
    return null;
  }
  return {
    url: best.episode.url,
    source: "streaming",
    site: best.episode.site.trim().length > 0 ? best.episode.site.trim() : null,
  };
}

/**
 * Resolves the AniList streaming episode for the latest episode that has aired.
 * Non-https links are rejected, never upgraded.
 */
export function resolveLatestEpisodeLink(
  anime: WatchAnime,
  preferredPlatforms: readonly string[],
): WatchLink | null {
  const latest = latestAiredEpisode(anime);
  if (latest === null || latest <= 0) {
    return null;
  }
  return resolveEpisodeLink(anime, preferredPlatforms, latest);
}

export interface NextEpisodeLink {
  episodeNumber: number;
  link: WatchLink | null;
}

/**
 * Targets the first unwatched aired episode. Returns null when the anime has
 * nothing pending within known aired/total limits; when the aired count is
 * unknown, the next number is offered without claiming it has aired.
 */
export function resolveNextEpisodeLink(
  anime: WatchAnime,
  preferredPlatforms: readonly string[],
): NextEpisodeLink | null {
  const progress = getWatchProgress(anime);
  if (progress.watched >= progress.max) {
    return null;
  }
  const episodeNumber = progress.watched + 1;
  return {
    episodeNumber,
    link: resolveEpisodeLink(anime, preferredPlatforms, episodeNumber),
  };
}

/**
 * Resolves the primary watch target for callers that need a single fallback.
 * No URL is constructed or guessed.
 */
export function resolveWatchLink(anime: WatchAnime, preferredPlatforms: readonly string[]): WatchLink | null {
  if (anime.manualWatchUrl !== null && isSafeHttpsUrl(anime.manualWatchUrl)) {
    return { url: anime.manualWatchUrl, source: "manual", site: null };
  }

  const latestEpisodeLink = resolveLatestEpisodeLink(anime, preferredPlatforms);
  if (latestEpisodeLink !== null) {
    return latestEpisodeLink;
  }

  const seriesUrl = httpsUrlSchema.safeParse(anime.siteUrl);
  if (!seriesUrl.success) {
    return null;
  }
  return { url: seriesUrl.data, source: "series", site: null };
}
