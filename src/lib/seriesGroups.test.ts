import { describe, expect, it } from "vitest";

import { buildSeriesGroups, type AnimeSeriesRelations } from "@/lib/seriesGroups";

describe("buildSeriesGroups", () => {
  it("joins followed seasons through an untracked prequel or sequel", () => {
    const relations: AnimeSeriesRelations[] = [
      { animeId: 10, relations: [{ relationType: "SEQUEL", nodeId: 11, nodeType: "ANIME" }] },
      { animeId: 11, relations: [{ relationType: "SEQUEL", nodeId: 12, nodeType: "ANIME" }] },
    ];

    expect(
      buildSeriesGroups(
        [
          { id: 12, seasonYear: 2022 },
          { id: 10, seasonYear: 2020 },
        ],
        relations,
      ),
    ).toEqual([{ id: "auto:10", animeIds: [10, 12] }]);
  });

  it("terminates on cycles and uses deterministic season ordering as a fallback", () => {
    const relations: AnimeSeriesRelations[] = [
      { animeId: 1, relations: [{ relationType: "SEQUEL", nodeId: 2, nodeType: "ANIME" }] },
      { animeId: 2, relations: [{ relationType: "SEQUEL", nodeId: 1, nodeType: "ANIME" }] },
    ];

    expect(
      buildSeriesGroups(
        [
          { id: 2, seasonYear: 2021 },
          { id: 1, seasonYear: 2020 },
        ],
        relations,
      ),
    ).toEqual([{ id: "auto:1", animeIds: [1, 2] }]);
  });

  it("groups movies and OVAs only for explicit prequel/sequel story links", () => {
    const relations: AnimeSeriesRelations[] = [
      {
        animeId: 30,
        relations: [
          { relationType: "SEQUEL", nodeId: 31, nodeType: "ANIME" },
          { relationType: "SPIN_OFF", nodeId: 32, nodeType: "ANIME" },
          { relationType: "SEQUEL", nodeId: 33, nodeType: "MANGA" },
        ],
      },
    ];

    expect(
      buildSeriesGroups(
        [
          { id: 30, seasonYear: 2020 },
          { id: 31, seasonYear: 2021 },
          { id: 32, seasonYear: 2022 },
          { id: 33, seasonYear: 2023 },
        ],
        relations,
      ),
    ).toEqual([{ id: "auto:30", animeIds: [30, 31] }]);
  });

  it("does not infer groups from matching or similar titles", () => {
    expect(
      buildSeriesGroups(
        [
          { id: 41, seasonYear: 2020 },
          { id: 42, seasonYear: 2021 },
        ],
        [],
      ),
    ).toEqual([]);
  });
});
