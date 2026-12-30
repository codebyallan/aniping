import type { Anime, AnimeMetadata, AnimeStatus } from "@/types/domain";

type TitleInfo = Pick<AnimeMetadata, "titleRomaji" | "titleEnglish">;

/** English title when available (more recognizable in pt-BR), romaji otherwise. */
export function primaryTitle(anime: TitleInfo): string {
  return anime.titleEnglish ?? anime.titleRomaji;
}

/** Romaji title when it differs from the primary title; otherwise null. */
export function secondaryTitle(anime: TitleInfo): string | null {
  const primary = primaryTitle(anime);
  return anime.titleRomaji !== primary ? anime.titleRomaji : null;
}

export type StatusBadgeVariant = "default" | "secondary" | "outline" | "success";

const STATUS_BADGE_VARIANT: Record<AnimeStatus, StatusBadgeVariant> = {
  RELEASING: "default",
  FINISHED: "success",
  NOT_YET_RELEASED: "outline",
  CANCELLED: "secondary",
  HIATUS: "secondary",
};

/** Badge variant used consistently for AniList statuses across cards and details. */
export function statusBadgeVariant(status: AnimeStatus): StatusBadgeVariant {
  return STATUS_BADGE_VARIANT[status];
}

/** Creates an unfollowed details-sheet snapshot for anime that are not stored yet. */
export function animeFromMetadata(metadata: AnimeMetadata): Anime {
  return {
    ...metadata,
    manualWatchUrl: null,
    manualWatchLabel: null,
    isFavorite: false,
    notificationsMuted: false,
    notificationDelayMinutes: null,
    lastWatchedEpisode: 0,
    followedAt: 0,
    followedAtEpisode: null,
    updatedAt: 0,
    completedAt: null,
    completionSource: null,
    completionManualOverride: false,
  };
}
