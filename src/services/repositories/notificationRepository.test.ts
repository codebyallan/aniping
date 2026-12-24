import { beforeEach, describe, expect, it, vi } from "vitest";

import { getDb, type SqlExecutor } from "@/services/db";
import {
  claimEpisodeNotification,
  countUnreadEpisodeNotifications,
  hideAllDeliveredEpisodeNotifications,
  listDeliveredEpisodeNotifications,
  listFailedEpisodeNotifications,
  listPendingEpisodeNotifications,
  markEpisodeNotificationRead,
  markEpisodeNotificationSkipped,
  markEpisodeNotificationDelivered,
  markEpisodeNotificationFailed,
  setEpisodeNotificationHidden,
} from "@/services/repositories/notificationRepository";
import { makeAnime, makeAnimeRow } from "@/test/fixtures";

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
    expect(values).toEqual([21, 1182, 1_700_000_100, "pending", null]);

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

    expect(execute.mock.calls[0]?.[1]).toEqual([5, 3, 10, "skipped", null]);
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it("does not claim an already delivered episode again after it was hidden", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 0 }).mockResolvedValueOnce({ rowsAffected: 0 });

    await expect(
      claimEpisodeNotification({
        animeId: 21,
        episodeNumber: 1182,
        notifiedAt: 1_700_000_200,
        deliveryStatus: "pending",
      }),
    ).resolves.toBe(false);

    expect(execute.mock.calls[0]?.[0]).toContain("INSERT OR IGNORE INTO episode_notifications");
    expect(execute.mock.calls[0]?.[0]).not.toContain("DELETE");
    expect(execute.mock.calls[1]?.[0]).toContain("delivery_status = 'failed'");
  });

  it("stores scheduled air times and lists waiting pending notifications", async () => {
    const { execute, select } = mockExecutor();
    execute.mockResolvedValueOnce({ rowsAffected: 1 });
    await expect(
      claimEpisodeNotification({
        animeId: 21,
        episodeNumber: 12,
        notifiedAt: 1000,
        deliveryStatus: "pending",
        airedAt: 900,
      }),
    ).resolves.toBe(true);
    expect(execute.mock.calls[0]?.[1]).toEqual([21, 12, 1000, "pending", 900]);

    select.mockResolvedValueOnce([
      { episode_number: 12, notified_at: 1000, aired_at: 900 },
      { episode_number: 13, notified_at: 1100, aired_at: null },
    ]);
    await expect(listPendingEpisodeNotifications(21)).resolves.toEqual([
      { episodeNumber: 12, notifiedAt: 1000, airedAt: 900 },
      { episodeNumber: 13, notifiedAt: 1100, airedAt: null },
    ]);
    expect(select.mock.calls[0]?.[0]).toContain("delivery_status = 'pending'");
    expect(select.mock.calls[0]?.[1]).toEqual([21]);
  });

  it("marks waiting notifications skipped and updates the delivered timestamp", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValue({ rowsAffected: 1 });

    await markEpisodeNotificationSkipped(21, 12);
    expect(execute.mock.calls[0]?.[0]).toContain("SET delivered = 0, delivery_status = 'skipped'");
    expect(execute.mock.calls[0]?.[0]).toContain("delivery_status = 'pending'");
    expect(execute.mock.calls[0]?.[1]).toEqual([21, 12]);

    await markEpisodeNotificationDelivered(21, 12, 5000);
    expect(execute.mock.calls[1]?.[0]).toContain("notified_at = $3");
    expect(execute.mock.calls[1]?.[1]).toEqual([21, 12, 5000]);

    execute.mockResolvedValueOnce({ rowsAffected: 0 });
    await expect(markEpisodeNotificationSkipped(21, 12)).rejects.toThrow(
      "Could not mark episode notification as skipped",
    );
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

describe("delivered notification state", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists delivered visible rows newest first and retains unfollowed anime", async () => {
    const { select } = mockExecutor();
    select.mockResolvedValue([
      {
        ...makeAnimeRow({ is_following: 0 }),
        anime_id: 21,
        episode_number: 12,
        notified_at: 200,
        is_read: 0,
        is_hidden: 0,
      },
    ]);

    await expect(listDeliveredEpisodeNotifications()).resolves.toEqual([
      {
        animeId: 21,
        episodeNumber: 12,
        notifiedAt: 200,
        isRead: false,
        anime: makeAnime(),
      },
    ]);
    expect(select.mock.calls[0]?.[0]).toContain("n.delivery_status = 'delivered'");
    expect(select.mock.calls[0]?.[0]).toContain("n.is_hidden = 0");
    expect(select.mock.calls[0]?.[0]).toContain("ORDER BY n.notified_at DESC, n.id DESC");
    expect(select.mock.calls[0]?.[0]).not.toContain("is_following = 1");
  });

  it("counts only visible delivered unread notifications", async () => {
    const { select } = mockExecutor();
    select.mockResolvedValue([{ unread_count: 3 }]);

    await expect(countUnreadEpisodeNotifications()).resolves.toBe(3);
    expect(select.mock.calls[0]?.[0]).toContain("delivery_status = 'delivered'");
    expect(select.mock.calls[0]?.[0]).toContain("is_read = 0");
    expect(select.mock.calls[0]?.[0]).toContain("is_hidden = 0");
  });

  it("marks an item read, hides/restores it, and clears all without deleting records", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValue({ rowsAffected: 1 });

    await markEpisodeNotificationRead(21, 12);
    await setEpisodeNotificationHidden(21, 12, true);
    await setEpisodeNotificationHidden(21, 12, false);
    await hideAllDeliveredEpisodeNotifications();

    expect(execute.mock.calls[0]?.[0]).toContain("SET is_read = 1");
    expect(execute.mock.calls[1]?.[0]).toContain("SET is_hidden = $3");
    expect(execute.mock.calls[1]?.[1]).toEqual([21, 12, 1]);
    expect(execute.mock.calls[2]?.[1]).toEqual([21, 12, 0]);
    expect(execute.mock.calls[3]?.[0]).toContain("SET is_hidden = 1");
    expect(execute.mock.calls.every(([query]) => !query.includes("DELETE"))).toBe(true);
  });

  it("reports a read or visibility update for a missing delivered record", async () => {
    const { execute } = mockExecutor();
    execute.mockResolvedValue({ rowsAffected: 0 });

    await expect(markEpisodeNotificationRead(21, 12)).rejects.toThrow(
      "Could not mark episode notification as read",
    );
    await expect(setEpisodeNotificationHidden(21, 12, true)).rejects.toThrow(
      "Could not update episode notification visibility",
    );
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
