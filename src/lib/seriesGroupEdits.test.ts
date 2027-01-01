import { describe, expect, it } from "vitest";

import {
  createManualSeriesGroup,
  mergeSeriesGroups,
  moveAnimeIntoSeriesGroup,
  moveAnimeOutOfSeriesGroup,
  renameSeriesGroup,
  ungroupSeries,
  type EditableSeriesGroup,
} from "@/lib/seriesGroupEdits";

describe("manual series group edits", () => {
  const groups: EditableSeriesGroup[] = [
    { id: "auto:21", name: "Original", groupingMode: "automatic", animeIds: [21, 22] },
    { id: "manual:31", name: "Other", groupingMode: "manual", animeIds: [31, 32] },
  ];
  const titles = new Map([
    [21, "Season One"],
    [22, "Season Two"],
    [31, "Other One"],
    [32, "Other Two"],
    [41, "Standalone"],
  ]);

  it("promotes a renamed automatic group to manual", () => {
    expect(renameSeriesGroup(groups, "auto:21", "  My series  ")).toEqual([
      {
        id: "manual:21",
        name: "My series",
        groupingMode: "manual",
        animeIds: [21, 22],
      },
      groups[1],
    ]);
  });

  it("creates a named group from standalone anime without relying on title matching", () => {
    expect(createManualSeriesGroup(groups, 41, 22, "My selection", titles)).toEqual([
      {
        id: "manual:solo:21",
        name: "Season One",
        groupingMode: "manual",
        animeIds: [21],
      },
      groups[1],
      {
        id: "manual:22",
        name: "My selection",
        groupingMode: "manual",
        animeIds: [41, 22],
      },
    ]);
  });

  it("moves an entry into a group and preserves the previous group as a standalone override", () => {
    expect(moveAnimeIntoSeriesGroup(groups, "manual:31", 22, titles)).toEqual([
      {
        id: "manual:solo:21",
        name: "Season One",
        groupingMode: "manual",
        animeIds: [21],
      },
      {
        id: "manual:31",
        name: "Other",
        groupingMode: "manual",
        animeIds: [31, 32, 22],
      },
    ]);
  });

  it("keeps moved-out entries and a one-entry remainder out of automatic groups", () => {
    expect(moveAnimeOutOfSeriesGroup(groups, "auto:21", 22, titles)).toEqual([
      groups[1],
      {
        id: "manual:solo:21",
        name: "Season One",
        groupingMode: "manual",
        animeIds: [21],
      },
      {
        id: "manual:solo:22",
        name: "Season Two",
        groupingMode: "manual",
        animeIds: [22],
      },
    ]);
  });

  it("ungroups every entry with persistent standalone overrides", () => {
    expect(ungroupSeries(groups, "manual:31", titles)).toEqual([
      groups[0],
      {
        id: "manual:solo:31",
        name: "Other One",
        groupingMode: "manual",
        animeIds: [31],
      },
      {
        id: "manual:solo:32",
        name: "Other Two",
        groupingMode: "manual",
        animeIds: [32],
      },
    ]);
  });

  it("merges groups into the chosen target and converts it to manual", () => {
    expect(mergeSeriesGroups(groups, "auto:21", "manual:31")).toEqual([
      {
        id: "manual:21",
        name: "Original",
        groupingMode: "manual",
        animeIds: [21, 22, 31, 32],
      },
    ]);
  });

  it("rejects empty names and invalid group operations", () => {
    expect(() => renameSeriesGroup(groups, "auto:21", " ")).toThrow("Series group name is invalid");
    expect(() => moveAnimeOutOfSeriesGroup(groups, "auto:21", 41, titles)).toThrow(
      "Anime is not a member of this series group",
    );
    expect(() => mergeSeriesGroups(groups, "auto:21", "auto:21")).toThrow(
      "Cannot merge a series group with itself",
    );
    expect(() => createManualSeriesGroup(groups, 41, 41, "Duplicate", titles)).toThrow(
      "A series group requires two different anime",
    );
  });
});
