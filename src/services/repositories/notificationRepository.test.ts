import { beforeEach, describe, expect, it, vi } from "vitest";

import { getDb, type SqlExecutor } from "@/services/db";
import {
  claimEpisodeNotification,
  listFailedEpisodeNotifications,
  markEpisodeNotificationDelivered,
  markEpisodeNotificationFailed,
} from "@/services/repositories/notificationRepository";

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

  it("claims a new pending row and retries a previously failed row atomically", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 });

    await expect(
      claimEpisodeNotification({
        animeId: 21,
        episodeNumber: 1182,
        notifiedAt: 1_700_000_100,
        deliveryStatus: "pending",
      }),
    ).resolves.toBe(true);

    expect(execute).toHaveBeenCalledTimes(1);
    const [query, values] = execute.mock.calls[0] ?? [];
    expect(query).toContain("INSERT OR IGNORE INTO episode_notifications");
    expect(query).toContain("delivery_status");
    expect(values).toEqual([21, 1182, 1_700_000_100, "pending"]);

    execute.mockResolvedValueOnce({ rowsAffected: 0 }).mockResolvedValueOnce({ rowsAffected: 1 });
    await expect(
      claimEpisodeNotification({
        animeId: 21,
        episodeNumber: 1182,
        notifiedAt: 1_700_000_200,
        deliveryStatus: "pending",
      }),
    ).resolves.toBe(true);
    expect(execute).toHaveBeenCalledTimes(3);
    expect(execute.mock.calls[2]?.[0]).toContain("delivery_status = 'failed'");
  });

  it("stores skipped episodes without retrying existing history", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 }).mockResolvedValueOnce({ rowsAffected: 0 });

    await expect(
      claimEpisodeNotification({
        animeId: 5,
        episodeNumber: 3,
        notifiedAt: 10,
        deliveryStatus: "skipped",
      }),
    ).resolves.toBe(true);
    await expect(
      claimEpisodeNotification({
        animeId: 5,
        episodeNumber: 3,
        notifiedAt: 20,
        deliveryStatus: "skipped",
      }),
    ).resolves.toBe(false);

    expect(execute.mock.calls[0]?.[1]).toEqual([5, 3, 10, "skipped"]);
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it("rejects invalid identifiers before touching the database", async () => {
    const { execute } = mockExecutor();

    await expect(
      claimEpisodeNotification({
        animeId: 0,
        episodeNumber: 3,
        notifiedAt: 10,
        deliveryStatus: "pending",
      }),
    ).rejects.toThrow();
    await expect(
      claimEpisodeNotification({
        animeId: 5,
        episodeNumber: -1,
        notifiedAt: 10,
        deliveryStatus: "pending",
      }),
    ).rejects.toThrow();

    expect(execute).not.toHaveBeenCalled();
  });
});

describe("episode notification delivery state", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists failed deliveries for retry", async () => {
    const { select } = mockExecutor();
    select.mockResolvedValue([{ episode_number: 4 }, { episode_number: 7 }]);

    await expect(listFailedEpisodeNotifications(21)).resolves.toEqual([4, 7]);
    expect(select.mock.calls[0]?.[0]).toContain("delivery_status = 'failed'");
    expect(select.mock.calls[0]?.[1]).toEqual([21]);
  });

  it("marks delivered only after a pending notification was sent", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 }).mockResolvedValueOnce({ rowsAffected: 1 });

    await markEpisodeNotificationDelivered(21, 4);
    await markEpisodeNotificationFailed(21, 7);

    expect(execute.mock.calls[0]?.[1]).toEqual([21, 4, 1, "delivered"]);
    expect(execute.mock.calls[1]?.[1]).toEqual([21, 7, 0, "failed"]);
    expect(execute.mock.calls[0]?.[0]).toContain("delivery_status = 'pending'");
  });

  it("reports a delivery state update that did not affect a pending row", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 0 });

    await expect(markEpisodeNotificationDelivered(21, 4)).rejects.toThrow(
      "Could not mark episode notification as delivered",
    );
  });
});
