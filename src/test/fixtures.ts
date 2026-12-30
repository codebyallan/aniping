import type { AnimeRowInput } from "@/services/repositories/rowSchemas";
import type { Anime, AnimeMetadata, StreamingEpisode } from "@/types/domain";

export const sampleStreamingEpisodes: StreamingEpisode[] = [
  {
    title: "Episode 12 - The Finale",
    url: "https://www.crunchyroll.com/watch/example-12",
    site: "Crunchyroll",
  },
  {
    title: "Episode 12 - The Finale (Netflix)",
    url: "https://www.netflix.com/watch/example-12",
    site: "Netflix",
  },
];

export function makeAnimeMetadata(overrides: Partial<AnimeMetadata> = {}): AnimeMetadata {
  return {
    id: 21,
    titleRomaji: "ONE PIECE",
    titleEnglish: "One Piece",
    titleNative: "ワンピース",
    coverUrl: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/21.jpg",
    coverColor: "#e4a15c",
    bannerUrl: "https://s4.anilist.co/file/anilistcdn/media/anime/banner/21.jpg",
    synopsis: "Monkey D. Luffy sails with his crew in search of the One Piece treasure.",
    status: "RELEASING",
    format: "TV",
    seasonYear: 1999,
    totalEpisodes: null,
    durationMinutes: 24,
    averageScore: 88,
    genres: ["Action", "Adventure", "Fantasy"],
    siteUrl: "https://anilist.co/anime/21",
    nextEpisodeNumber: 1182,
    nextEpisodeAiringAt: 1_900_000_000,
    streamingEpisodes: sampleStreamingEpisodes,
    platformLinks: [],
    ...overrides,
  };
}

export function makeAnime(overrides: Partial<Anime> = {}): Anime {
  return {
    ...makeAnimeMetadata(),
    manualWatchUrl: null,
    manualWatchLabel: null,
    isFavorite: false,
    notificationsMuted: false,
    notificationDelayMinutes: null,
    lastWatchedEpisode: 0,
    followedAt: 1_700_000_000,
    followedAtEpisode: 1181,
    updatedAt: 1_700_000_000,
    completedAt: null,
    completionSource: null,
    completionManualOverride: false,
    ...overrides,
  };
}

export function makeAnimeRow(overrides: Partial<AnimeRowInput> = {}): AnimeRowInput {
  const anime = makeAnime();
  return {
    id: anime.id,
    title_romaji: anime.titleRomaji,
    title_english: anime.titleEnglish,
    title_native: anime.titleNative,
    cover_url: anime.coverUrl,
    cover_color: anime.coverColor,
    banner_url: anime.bannerUrl,
    synopsis: anime.synopsis,
    status: anime.status,
    format: anime.format,
    season_year: anime.seasonYear,
    total_episodes: anime.totalEpisodes,
    duration_minutes: anime.durationMinutes,
    average_score: anime.averageScore,
    genres: JSON.stringify(anime.genres),
    site_url: anime.siteUrl,
    next_episode_number: anime.nextEpisodeNumber,
    next_episode_airing_at: anime.nextEpisodeAiringAt,
    streaming_episodes: JSON.stringify(anime.streamingEpisodes),
    platform_links: JSON.stringify(anime.platformLinks),
    manual_watch_url: anime.manualWatchUrl,
    manual_watch_label: anime.manualWatchLabel,
    is_following: 1,
    is_favorite: anime.isFavorite ? 1 : 0,
    notifications_muted: anime.notificationsMuted ? 1 : 0,
    notification_delay_minutes: anime.notificationDelayMinutes,
    last_watched_episode: anime.lastWatchedEpisode,
    followed_at: anime.followedAt,
    followed_at_episode: anime.followedAtEpisode,
    updated_at: anime.updatedAt,
    completed_at: anime.completedAt,
    completion_source: anime.completionSource,
    completion_manual_override: anime.completionManualOverride ? 1 : 0,
    ...overrides,
  };
}
