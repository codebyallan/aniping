import { z } from "zod";

import type { SeriesGroup } from "@/lib/seriesGroups";
import { getDb } from "@/services/db";
import type { Anime } from "@/types/domain";

const groupRowSchema = z.object({
  group_id: z.string().min(1).max(200),
  name: z.string().min(1).max(300),
  grouping_mode: z.enum(["automatic", "manual"]),
  anime_id: z.number().int().positive(),
  position: z.number().int().min(0).max(500),
});

const groupInputSchema = z.object({
  id: z.string().trim().min(1).max(200),
  animeIds: z.array(z.number().int().positive()).min(2).max(500),
});

const timestampSchema = z.number().int().nonnegative();

export interface StoredSeriesGroup extends SeriesGroup {
  name: string;
  groupingMode: "automatic" | "manual";
}

/** Reads groups and validates every database row before returning them. */
export async function listSeriesGroups(): Promise<StoredSeriesGroup[]> {
  const db = await getDb();
  const rows = z.array(groupRowSchema).parse(
    await db.select(`
      SELECT g.id AS group_id, g.name, g.grouping_mode, m.anime_id, m.position
      FROM series_groups g
      JOIN series_group_members m ON m.group_id = g.id
      ORDER BY g.id, m.position
    `),
  );
  const groups = new Map<string, StoredSeriesGroup>();

  for (const row of rows) {
    let group = groups.get(row.group_id);
    if (group === undefined) {
      group = {
        id: row.group_id,
        name: row.name,
        groupingMode: row.grouping_mode,
        animeIds: [],
      };
      groups.set(row.group_id, group);
    } else if (group.name !== row.name || group.groupingMode !== row.grouping_mode) {
      throw new Error("Series group rows contain inconsistent metadata");
    }
    if (group.animeIds.includes(row.anime_id)) {
      throw new Error("Series group contains duplicate anime members");
    }
    group.animeIds.push(row.anime_id);
  }

  return [...groups.values()];
}

/** Replaces generated groups without touching user-edited groups. */
export async function replaceAutomaticSeriesGroups(
  groups: readonly SeriesGroup[],
  animeById: ReadonlyMap<number, Anime>,
  updatedAt: number,
): Promise<void> {
  const now = timestampSchema.parse(updatedAt);
  const validated = groups.map((group) => groupInputSchema.parse(group));
  const claimedAnimeIds = new Set<number>();
  for (const group of validated) {
    for (const animeId of group.animeIds) {
      if (!animeById.has(animeId)) {
        throw new Error("Series group references anime outside the provided list");
      }
      if (claimedAnimeIds.has(animeId)) {
        throw new Error("An anime cannot appear in multiple series groups");
      }
      claimedAnimeIds.add(animeId);
    }
  }

  const db = await getDb();
  await db.execute("BEGIN IMMEDIATE");
  try {
    await db.execute("DELETE FROM series_groups WHERE grouping_mode = 'automatic'");
    for (const group of validated) {
      const firstAnime = animeById.get(group.animeIds[0] ?? 0);
      if (firstAnime === undefined) {
        throw new Error("Series group has no available title");
      }
      const englishTitle = firstAnime.titleEnglish?.trim();
      const name =
        englishTitle === undefined || englishTitle.length === 0
          ? firstAnime.titleRomaji
          : englishTitle;
      await db.execute(
        "INSERT INTO series_groups (id, name, grouping_mode, updated_at) VALUES ($1, $2, 'automatic', $3)",
        [group.id, name, now],
      );
      for (const [position, animeId] of group.animeIds.entries()) {
        await db.execute(
          "INSERT INTO series_group_members (group_id, anime_id, position) VALUES ($1, $2, $3)",
          [group.id, animeId, position],
        );
      }
    }
    await db.execute("COMMIT");
  } catch (cause: unknown) {
    try {
      await db.execute("ROLLBACK");
    } catch (rollbackCause: unknown) {
      console.error("Failed to roll back automatic series group replacement", rollbackCause);
    }
    throw cause;
  }
}
