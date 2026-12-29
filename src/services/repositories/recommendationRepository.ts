import { z } from "zod";

import { getDb } from "@/services/db";
import {
  dismissRecommendationInputSchema,
  dismissedRecommendationSchema,
  recommendationCachePayloadSchema,
  recommendedAnimeSchema,
  type DismissedRecommendation,
  type DismissRecommendationInput,
  type RecommendationCacheEntry,
  type RecommendationCachePayload,
  type RecommendedAnime,
} from "@/types/recommendations";

const LIST_DISMISSED_SQL = `
  SELECT anime_id, title_romaji, title_english, dismissed_at
  FROM dismissed_recommendations
  ORDER BY dismissed_at DESC, anime_id ASC
`;

const DISMISS_SQL = `
  INSERT INTO dismissed_recommendations (anime_id, title_romaji, title_english, dismissed_at)
  VALUES ($1, $2, $3, $4)
  ON CONFLICT (anime_id) DO UPDATE SET
    title_romaji = excluded.title_romaji,
    title_english = excluded.title_english,
    dismissed_at = excluded.dismissed_at
`;

const RESTORE_SQL = "DELETE FROM dismissed_recommendations WHERE anime_id = $1";

const READ_CACHE_SQL = "SELECT payload, updated_at FROM recommendation_cache WHERE id = 1";

const WRITE_CACHE_SQL = `
  INSERT INTO recommendation_cache (id, payload, updated_at)
  VALUES (1, $1, $2)
  ON CONFLICT (id) DO UPDATE SET
    payload = excluded.payload,
    updated_at = excluded.updated_at
`;

const dismissedRowSchema = z.object({
  anime_id: z.number().int().positive(),
  title_romaji: z.string().min(1).max(300),
  title_english: z.string().max(300).nullable(),
  dismissed_at: z.number().int().nonnegative(),
});

const cacheRowSchema = z.object({
  payload: z.string().max(2_000_000),
  updated_at: z.number().int().nonnegative(),
});

const cacheEnvelopeSchema = recommendationCachePayloadSchema.extend({
  items: z.array(z.unknown()).max(100),
});

const animeIdSchema = z.number().int().positive();
const timestampSchema = z.number().int().nonnegative();

function mapDismissedRow(row: z.infer<typeof dismissedRowSchema>): DismissedRecommendation {
  return dismissedRecommendationSchema.parse({
    animeId: row.anime_id,
    titleRomaji: row.title_romaji,
    titleEnglish: row.title_english,
    dismissedAt: row.dismissed_at,
  });
}

export async function listDismissedRecommendations(): Promise<DismissedRecommendation[]> {
  const db = await getDb();
  const rows = await db.select(LIST_DISMISSED_SQL);
  return z.array(dismissedRowSchema).parse(rows).map(mapDismissedRow);
}

export async function dismissRecommendation(
  input: DismissRecommendationInput,
  dismissedAt: number,
): Promise<void> {
  const valid = dismissRecommendationInputSchema.parse(input);
  const now = timestampSchema.parse(dismissedAt);
  const db = await getDb();
  await db.execute(DISMISS_SQL, [valid.animeId, valid.titleRomaji, valid.titleEnglish, now]);
}

export async function restoreDismissedRecommendation(animeId: number): Promise<void> {
  const validId = animeIdSchema.parse(animeId);
  const db = await getDb();
  await db.execute(RESTORE_SQL, [validId]);
}

/** Reads the cached recommendations. Corrupted payloads are ignored instead of crashing the page. */
export async function readRecommendationCache(): Promise<RecommendationCacheEntry | null> {
  const db = await getDb();
  const rows = await db.select(READ_CACHE_SQL);
  const row = z.array(cacheRowSchema).max(1).parse(rows)[0];
  if (row === undefined) {
    return null;
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(row.payload);
  } catch {
    console.warn("Ignoring recommendation cache with invalid JSON");
    return null;
  }

  const envelope = cacheEnvelopeSchema.safeParse(parsedJson);
  if (!envelope.success) {
    console.warn("Ignoring invalid recommendation cache payload");
    return null;
  }

  const items: RecommendedAnime[] = [];
  for (const rawItem of envelope.data.items) {
    const item = recommendedAnimeSchema.safeParse(rawItem);
    if (item.success) {
      items.push(item.data);
    } else {
      console.warn("Skipping invalid cached recommendation item");
    }
  }

  return {
    items,
    followedSignature: envelope.data.followedSignature,
    updatedAt: row.updated_at,
  };
}

export async function writeRecommendationCache(
  payload: RecommendationCachePayload,
  updatedAt: number,
): Promise<void> {
  const valid = recommendationCachePayloadSchema.parse(payload);
  const now = timestampSchema.parse(updatedAt);
  const db = await getDb();
  await db.execute(WRITE_CACHE_SQL, [JSON.stringify(valid), now]);
}
