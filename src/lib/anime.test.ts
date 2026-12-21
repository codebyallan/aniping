import { describe, expect, it } from "vitest";

import { primaryTitle, secondaryTitle } from "@/lib/anime";

describe("anime titles", () => {
  it("prefers the english title and falls back to romaji", () => {
    expect(primaryTitle({ titleRomaji: "Shingeki no Kyojin", titleEnglish: "Attack on Titan" })).toBe(
      "Attack on Titan",
    );
    expect(primaryTitle({ titleRomaji: "Shingeki no Kyojin", titleEnglish: null })).toBe("Shingeki no Kyojin");
  });

  it("shows the romaji title as secondary only when it differs", () => {
    expect(secondaryTitle({ titleRomaji: "Shingeki no Kyojin", titleEnglish: "Attack on Titan" })).toBe(
      "Shingeki no Kyojin",
    );
    expect(secondaryTitle({ titleRomaji: "Cowboy Bebop", titleEnglish: "Cowboy Bebop" })).toBeNull();
    expect(secondaryTitle({ titleRomaji: "Cowboy Bebop", titleEnglish: null })).toBeNull();
  });
});
