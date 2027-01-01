import { beforeEach, describe, expect, it, vi } from "vitest";

import { invoke } from "@tauri-apps/api/core";
import { getDb, type SqlExecutor } from "@/services/db";
import {
  listSeriesGroups,
  replaceAutomaticSeriesGroups,
  replaceSeriesGroups,
} from "@/services/repositories/seriesGroupRepository";
import { makeAnime } from "@/test/fixtures";

vi.mock("@/services/db", () => ({ getDb: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

function mockExecutor() {
  const select = vi.fn<SqlExecutor["select"]>();
  const execute = vi.fn<SqlExecutor["execute"]>().mockResolvedValue({ rowsAffected: 1 });
  const db: SqlExecutor = { select, execute };
  vi.mocked(getDb).mockResolvedValue(db);
  return { select, execute };
}

describe("seriesGroupRepository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(invoke).mockResolvedValue(undefined);
  });

  it("reads ordered group rows and validates them", async () => {
    const { select } = mockExecutor();
    select.mockResolvedValue([
      { group_id: "auto:21", name: "Series", grouping_mode: "automatic", anime_id: 21, position: 0 },
      { group_id: "auto:21", name: "Series", grouping_mode: "automatic", anime_id: 22, position: 1 },
    ]);

    await expect(listSeriesGroups()).resolves.toEqual([
      { id: "auto:21", name: "Series", groupingMode: "automatic", animeIds: [21, 22] },
    ]);
  });

  it("sends validated automatic groups to the transactional native command", async () => {
    const { execute } = mockExecutor();
    const first = makeAnime({ id: 21, titleRomaji: "First" });
    const second = makeAnime({ id: 22, titleRomaji: "Second" });

    await replaceAutomaticSeriesGroups(
      [{ id: "auto:21", animeIds: [21, 22] }],
      new Map([
        [21, first],
        [22, second],
      ]),
      1_700_000_000,
    );

    expect(execute).not.toHaveBeenCalled();
    expect(invoke).toHaveBeenCalledWith("replace_automatic_series_groups", {
      groups: [{ id: "auto:21", name: "One Piece", animeIds: [21, 22] }],
      updatedAt: 1_700_000_000,
    });
  });

  it("rejects duplicated membership before modifying the database", async () => {
    const { execute } = mockExecutor();
    const anime = makeAnime({ id: 21 });

    await expect(
      replaceAutomaticSeriesGroups(
        [
          { id: "auto:21", animeIds: [21, 22] },
          { id: "auto:22", animeIds: [21, 23] },
        ],
        new Map([
          [21, anime],
          [22, makeAnime({ id: 22 })],
          [23, makeAnime({ id: 23 })],
        ]),
        1_700_000_000,
      ),
    ).rejects.toThrow("An anime cannot appear in multiple series groups");
    expect(execute).not.toHaveBeenCalled();
  });

  it("persists manual groups and singleton overrides through the native transaction", async () => {
    mockExecutor();
    await replaceSeriesGroups(
      [
        {
          id: "manual:21",
          name: "Custom series",
          groupingMode: "manual",
          animeIds: [21, 22],
        },
        {
          id: "manual:solo:23",
          name: "Standalone",
          groupingMode: "manual",
          animeIds: [23],
        },
      ],
      1_700_000_000,
    );

    expect(invoke).toHaveBeenCalledWith("replace_series_groups", {
      groups: [
        {
          id: "manual:21",
          name: "Custom series",
          groupingMode: "manual",
          animeIds: [21, 22],
        },
        {
          id: "manual:solo:23",
          name: "Standalone",
          groupingMode: "manual",
          animeIds: [23],
        },
      ],
      updatedAt: 1_700_000_000,
    });
  });

  it("rejects duplicate group membership before invoking the native transaction", async () => {
    mockExecutor();
    await expect(
      replaceSeriesGroups(
        [
          { id: "manual:21", name: "A", groupingMode: "manual", animeIds: [21, 22] },
          { id: "manual:22", name: "B", groupingMode: "manual", animeIds: [22, 23] },
        ],
        1_700_000_000,
      ),
    ).rejects.toThrow("An anime cannot appear in multiple series groups");
    expect(invoke).not.toHaveBeenCalled();
  });
});
