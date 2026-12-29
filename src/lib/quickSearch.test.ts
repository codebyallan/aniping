import { Search, Settings } from "lucide-react";
import { describe, expect, it, vi } from "vitest";

import {
  filterFollowedAnime,
  filterQuickActions,
  normalizeSearchText,
  type QuickAction,
} from "@/lib/quickSearch";
import { makeAnime } from "@/test/fixtures";

describe("normalizeSearchText", () => {
  it("lowercases, trims, and removes accents", () => {
    expect(normalizeSearchText("  Ação & Café  ")).toBe("acao & cafe");
    expect(normalizeSearchText("Pokémon")).toBe("pokemon");
    expect(normalizeSearchText("Sōsō no Frieren")).toBe("soso no frieren");
  });
});

describe("filterFollowedAnime", () => {
  const followed = [
    makeAnime({
      id: 1,
      titleEnglish: "Pokémon",
      titleRomaji: "Pocket Monsters",
      titleNative: "ポケットモンスター",
    }),
    makeAnime({
      id: 2,
      titleEnglish: "Frieren: Beyond Journey's End",
      titleRomaji: "Sousou no Frieren",
      titleNative: "葬送のフリーレン",
    }),
    makeAnime({
      id: 3,
      titleEnglish: null,
      titleRomaji: "Shingeki no Kyojin",
      titleNative: "進撃の巨人",
    }),
  ];

  it("returns all followed anime when the query is empty", () => {
    expect(filterFollowedAnime(followed, "   ")).toHaveLength(3);
  });

  it("matches ignoring case and accents", () => {
    expect(filterFollowedAnime(followed, "pokemon").map((a) => a.id)).toEqual([1]);
    expect(filterFollowedAnime(followed, "POKÉMON").map((a) => a.id)).toEqual([1]);
    expect(filterFollowedAnime(followed, "pokémon").map((a) => a.id)).toEqual([1]);
  });

  it("matches romaji and native alternative titles", () => {
    expect(filterFollowedAnime(followed, "sousou").map((a) => a.id)).toEqual([2]);
    expect(filterFollowedAnime(followed, "フリーレン").map((a) => a.id)).toEqual([2]);
    expect(filterFollowedAnime(followed, "pocket monsters").map((a) => a.id)).toEqual([1]);
    expect(filterFollowedAnime(followed, "進撃").map((a) => a.id)).toEqual([3]);
  });

  it("returns an empty array when nothing matches", () => {
    expect(filterFollowedAnime(followed, "bleach")).toEqual([]);
  });
});

describe("filterQuickActions", () => {
  const actions: QuickAction[] = [
    {
      id: "notifications",
      label: "Ir para Notificações",
      keywords: ["notifications", "notificacoes", "alerts"],
      icon: Search,
      onSelect: vi.fn(),
    },
    {
      id: "settings",
      label: "Go to Settings",
      description: "Language and backups",
      keywords: ["settings", "configuracoes"],
      icon: Settings,
      onSelect: vi.fn(),
    },
  ];

  it("returns all actions when query is empty", () => {
    expect(filterQuickActions(actions, "")).toHaveLength(2);
  });

  it("matches labels, descriptions, and keywords ignoring accents", () => {
    expect(filterQuickActions(actions, "notificacoes").map((a) => a.id)).toEqual(["notifications"]);
    expect(filterQuickActions(actions, "NOTIFICAÇÕES").map((a) => a.id)).toEqual(["notifications"]);
    expect(filterQuickActions(actions, "backups").map((a) => a.id)).toEqual(["settings"]);
    expect(filterQuickActions(actions, "configurações").map((a) => a.id)).toEqual(["settings"]);
  });
});
