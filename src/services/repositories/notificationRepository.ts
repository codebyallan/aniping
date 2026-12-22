import { z } from "zod";

import { getDb } from "@/services/db";
import { animeRowSchema, mapAnimeRow } from "@/services/repositories/rowSchemas";
import type { Anime } from "@/types/domain";

const claimSchema = z.object({
  animeId: z.number().int().positive(),
  episodeNumber: z.number().int().positive(),
  notifiedAt: z.number().int().nonnegative(),
  deliveryStatus: z.enum(["pending", "skipped"]),
});

export type ClaimNotificationInput = z.infer<typeof claimSchema>;

const CLAIM_NOTIFICATION_SQL = `
  INSERT OR IGNORE INTO episode_notifications (
    anime_id, episode_number, notified_at, delivered, delivery_status
  ) VALUES ($1, $2, $3, 0, $4)
`;

const RETRY_FAILED_NOTIFICATION_SQL = `
  UPDATE episode_notifications
  SET delivery_status = 'pending'
  WHERE anime_id = $1 AND episode_number = $2 AND delivery_status = 'failed'
`;

const LIST_FAILED_NOTIFICATIONS_SQL = `
  SELECT episode_number
  FROM episode_notifications
  WHERE anime_id = $1 AND delivery_status = 'failed'
  ORDER BY episode_number ASC
`;

const notificationKeySchema = z.object({
  animeId: z.number().int().positive(),
  episodeNumber: z.number().int().positive(),
});
const failedEpisodeRowSchema = z.object({ episode_number: z.number().int().positive() });

const notificationRowSchema = z.object({
  anime_id: z.number().int().positive(),
  episode_number: z.number().int().positive(),
  notified_at: z.number().int().nonnegative(),
  is_read: z.union([z.literal(0), z.literal(1)]),
  is_hidden: z.union([z.literal(0), z.literal(1)]),
});

const unreadCountRowSchema = z.object({ unread_count: z.number().int().nonnegative() });

export interface EpisodeNotification {
  animeId: number;
  episodeNumber: number;
  notifiedAt: number;
  isRead: boolean;
  anime: Anime;
}

const LIST_DELIVERED_NOTIFICATIONS_SQL = `
  SELECT n.anime_id, n.episode_number, n.notified_at, n.is_read, n.is_hidden, a.*
  FROM episode_notifications AS n
  INNER JOIN anime AS a ON a.id = n.anime_id
  WHERE n.delivery_status = 'delivered' AND n.is_hidden = 0
  ORDER BY n.notified_at DESC, n.id DESC
`;

const COUNT_UNREAD_NOTIFICATIONS_SQL = `
  SELECT COUNT(*) AS unread_count
  FROM episode_notifications
  WHERE delivery_status = 'delivered' AND is_read = 0 AND is_hidden = 0
`;

/** Lists visible delivered notifications, including metadata retained after unfollow. */
export async function listDeliveredEpisodeNotifications(): Promise<EpisodeNotification[]> {
  const db = await getDb();
  const rows = await db.select(LIST_DELIVERED_NOTIFICATIONS_SQL);
  return rows.map((value) => {
    const notification = notificationRowSchema.parse(value);
    return {
      animeId: notification.anime_id,
      episodeNumber: notification.episode_number,
      notifiedAt: notification.notified_at,
      isRead: notification.is_read === 1,
      anime: mapAnimeRow(animeRowSchema.parse(value)),
    };
  });
}

/** Counts only visible delivered notifications that have not been read. */
export async function countUnreadEpisodeNotifications(): Promise<number> {
  const db = await getDb();
  const rows = await db.select(COUNT_UNREAD_NOTIFICATIONS_SQL);
  const row = unreadCountRowSchema.parse(rows[0]);
  return row.unread_count;
}

/** Marks a delivered notification as read without changing its deduplication record. */
export async function markEpisodeNotificationRead(animeId: number, episodeNumber: number): Promise<void> {
  const key = notificationKeySchema.parse({ animeId, episodeNumber });
  const db = await getDb();
  const result = await db.execute(
    `UPDATE episode_notifications SET is_read = 1
     WHERE anime_id = $1 AND episode_number = $2 AND delivery_status = 'delivered'`,
    [key.animeId, key.episodeNumber],
  );
  if (result.rowsAffected !== 1) {
    throw new Error("Could not mark episode notification as read");
  }
}

/** Hides or restores a delivered notification while keeping its unique episode row. */
export async function setEpisodeNotificationHidden(
  animeId: number,
  episodeNumber: number,
  isHidden: boolean,
): Promise<void> {
  const key = notificationKeySchema.parse({ animeId, episodeNumber });
  const db = await getDb();
  const result = await db.execute(
    `UPDATE episode_notifications SET is_hidden = $3
     WHERE anime_id = $1 AND episode_number = $2 AND delivery_status = 'delivered'`,
    [key.animeId, key.episodeNumber, isHidden ? 1 : 0],
  );
  if (result.rowsAffected !== 1) {
    throw new Error("Could not update episode notification visibility");
  }
}

/** Hides all visible delivered notifications without deleting their history. */
export async function hideAllDeliveredEpisodeNotifications(): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE episode_notifications SET is_hidden = 1
     WHERE delivery_status = 'delivered' AND is_hidden = 0`,
  );
}

/**
 * Claims a new notification or an earlier failed attempt. Skipped episodes
 * are recorded without becoming eligible for later retries.
 */
export async function claimEpisodeNotification(input: ClaimNotificationInput): Promise<boolean> {
  const valid = claimSchema.parse(input);
  const db = await getDb();
  const result = await db.execute(CLAIM_NOTIFICATION_SQL, [
    valid.animeId,
    valid.episodeNumber,
    valid.notifiedAt,
    valid.deliveryStatus,
  ]);
  if (result.rowsAffected === 1 || valid.deliveryStatus === "skipped") {
    return result.rowsAffected === 1;
  }

  const retry = await db.execute(RETRY_FAILED_NOTIFICATION_SQL, [
    valid.animeId,
    valid.episodeNumber,
  ]);
  return retry.rowsAffected === 1;
}

/** Lists failed deliveries so they can be retried even after newer episodes air. */
export async function listFailedEpisodeNotifications(animeId: number): Promise<number[]> {
  const validAnimeId = z.number().int().positive().parse(animeId);
  const db = await getDb();
  const rows = await db.select(LIST_FAILED_NOTIFICATIONS_SQL, [validAnimeId]);
  return rows.map((row) => failedEpisodeRowSchema.parse(row).episode_number);
}

async function updateDeliveryStatus(
  animeId: number,
  episodeNumber: number,
  deliveryStatus: "delivered" | "failed",
): Promise<void> {
  const key = notificationKeySchema.parse({ animeId, episodeNumber });
  const db = await getDb();
  const result = await db.execute(
    `UPDATE episode_notifications
     SET delivered = $3, delivery_status = $4
     WHERE anime_id = $1 AND episode_number = $2 AND delivery_status = 'pending'`,
    [key.animeId, key.episodeNumber, deliveryStatus === "delivered" ? 1 : 0, deliveryStatus],
  );
  if (result.rowsAffected !== 1) {
    throw new Error(
      `Could not mark episode notification as ${deliveryStatus}`,
    );
  }
}

/** Marks the database history only after the native notification succeeds. */
export function markEpisodeNotificationDelivered(
  animeId: number,
  episodeNumber: number,
): Promise<void> {
  return updateDeliveryStatus(animeId, episodeNumber, "delivered");
}

/** Makes a failed delivery eligible for a later check. */
export function markEpisodeNotificationFailed(animeId: number, episodeNumber: number): Promise<void> {
  return updateDeliveryStatus(animeId, episodeNumber, "failed");
}
