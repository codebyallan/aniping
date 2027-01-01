import { beforeEach, describe, expect, it, vi } from "vitest";

import { getDb, type SqlExecutor } from "@/services/db";
import { listSeriesGroups, replaceAutomaticSeriesGroups } from "@/services/repositories/seriesGroupRepository";
import { makeAnime } from "@/test/fixtures";

vi.mock("@/services/db", () => ({ getDb: vi.fn() }));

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

  it("persists automatic groups transactionally without touching manual groups", async () => {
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

    expect(execute.mock.calls.map(([query]) => query)).toEqual([
      "BEGIN IMMEDIATE",
      "DELETE FROM series_groups WHERE grouping_mode = 'automatic'",
      "INSERT INTO series_groups (id, name, grouping_mode, updated_at) VALUES ($1, $2, 'automatic', $3)",
      "INSERT INTO series_group_members (group_id, anime_id, position) VALUES ($1, $2, $3)",
      "INSERT INTO series_group_members (group_id, anime_id, position) VALUES ($1, $2, $3)",
      "COMMIT",
    ]);
    expect(execute.mock.calls[2]?.[1]).toEqual(["auto:21", "One Piece", 1_700_000_000]);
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
});
