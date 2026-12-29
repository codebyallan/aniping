import type { LucideIcon } from "lucide-react";

import type { Anime } from "@/types/domain";

export interface QuickAction {
  id: string;
  label: string;
  description?: string;
  keywords: readonly string[];
  icon: LucideIcon;
  shortcut?: string;
  disabled?: boolean;
  onSelect: () => void;
}

/** Lowercases, trims, and strips diacritical marks for accent-insensitive matching. */
export function normalizeSearchText(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

export function matchesSearchText(haystack: string, normalizedNeedle: string): boolean {
  if (normalizedNeedle.length === 0) {
    return true;
  }
  return normalizeSearchText(haystack).includes(normalizedNeedle);
}

/** Filters followed anime locally against English, romaji, and native titles. */
export function filterFollowedAnime(following: readonly Anime[], query: string): Anime[] {
  const normalized = normalizeSearchText(query);
  if (normalized.length === 0) {
    return [...following];
  }

  return following.filter((anime) => {
    const candidates = [anime.titleEnglish, anime.titleRomaji, anime.titleNative];
    return candidates.some(
      (candidate) => candidate !== null && matchesSearchText(candidate, normalized),
    );
  });
}

/** Filters palette actions against their label and localized/English keywords. */
export function filterQuickActions(
  actions: readonly QuickAction[],
  query: string,
): QuickAction[] {
  const normalized = normalizeSearchText(query);
  if (normalized.length === 0) {
    return [...actions];
  }

  return actions.filter((action) => {
    if (matchesSearchText(action.label, normalized)) {
      return true;
    }
    if (action.description !== undefined && matchesSearchText(action.description, normalized)) {
      return true;
    }
    return action.keywords.some((keyword) => matchesSearchText(keyword, normalized));
  });
}
