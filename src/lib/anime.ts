import type { AnimeMetadata } from "@/types/domain";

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
