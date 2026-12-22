import { z } from "zod";

import { getDb } from "@/services/db";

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
