import { beforeEach, describe, expect, it, vi } from "vitest";

import { getDb, type SqlExecutor } from "@/services/db";
import { claimEpisodeNotification } from "@/services/repositories/notificationRepository";

vi.mock("@/services/db", () => ({ getDb: vi.fn() }));

function mockExecutor() {
  const select = vi.fn<SqlExecutor["select"]>();
  const execute = vi.fn<SqlExecutor["execute"]>();
  const db: SqlExecutor = { select, execute };
  vi.mocked(getDb).mockResolvedValue(db);
  return { select, execute };
}

describe("claimEpisodeNotification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns true only when the insert created a new row", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 });

    await expect(
      claimEpisodeNotification({ animeId: 21, episodeNumber: 1182, notifiedAt: 1_700_000_100, delivered: true }),
    ).resolves.toBe(true);

    expect(execute).toHaveBeenCalledTimes(1);
    const [query, values] = execute.mock.calls[0] ?? [];
    expect(query).toContain("INSERT OR IGNORE INTO episode_notifications");
    expect(query).toContain("($1, $2, $3, $4)");
    expect(values).toEqual([21, 1182, 1_700_000_100, 1]);

    execute.mockResolvedValueOnce({ rowsAffected: 0 });
    await expect(
      claimEpisodeNotification({ animeId: 21, episodeNumber: 1182, notifiedAt: 1_700_000_200, delivered: true }),
    ).resolves.toBe(false);
  });

  it("stores delivered = 0 when notifications are disabled", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 });

    await claimEpisodeNotification({ animeId: 5, episodeNumber: 3, notifiedAt: 10, delivered: false });

    expect(execute.mock.calls[0]?.[1]).toEqual([5, 3, 10, 0]);
  });

  it("rejects invalid identifiers before touching the database", async () => {
    const { execute } = mockExecutor();

    await expect(
      claimEpisodeNotification({ animeId: 0, episodeNumber: 3, notifiedAt: 10, delivered: true }),
    ).rejects.toThrow();
    await expect(
      claimEpisodeNotification({ animeId: 5, episodeNumber: -1, notifiedAt: 10, delivered: true }),
    ).rejects.toThrow();

    expect(execute).not.toHaveBeenCalled();
  });
});
