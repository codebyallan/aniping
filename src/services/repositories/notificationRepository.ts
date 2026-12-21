import { z } from "zod";

import { getDb } from "@/services/db";

const claimSchema = z.object({
  animeId: z.number().int().positive(),
  episodeNumber: z.number().int().positive(),
  notifiedAt: z.number().int().nonnegative(),
  delivered: z.boolean(),
});

export type ClaimNotificationInput = z.infer<typeof claimSchema>;

const CLAIM_NOTIFICATION_SQL = `
  INSERT OR IGNORE INTO episode_notifications (anime_id, episode_number, notified_at, delivered)
  VALUES ($1, $2, $3, $4)
`;

/**
 * Atomically claims the right to notify about one episode.
 * Returns true only when this call inserted a new row; the UNIQUE(anime_id,
 * episode_number) constraint makes duplicate notifications impossible.
 */
export async function claimEpisodeNotification(input: ClaimNotificationInput): Promise<boolean> {
  const valid = claimSchema.parse(input);
  const db = await getDb();
  const result = await db.execute(CLAIM_NOTIFICATION_SQL, [
    valid.animeId,
    valid.episodeNumber,
    valid.notifiedAt,
    valid.delivered ? 1 : 0,
  ]);
  return result.rowsAffected === 1;
}
