import { z } from "zod";

import type { Anime } from "@/types/domain";

export const scheduleEntrySchema = z.object({
  animeId: z.number().int().positive(),
  episodeNumber: z.number().int().positive(),
  airingAt: z.number().int().nonnegative(),
});
export type ScheduleEntry = z.infer<typeof scheduleEntrySchema>;

export interface ScheduleEvent {
  anime: Anime;
  episodeNumber: number;
  airingAt: number;
}

export interface ScheduleDay {
  date: Date;
  isToday: boolean;
  events: ScheduleEvent[];
}

export interface ScheduleWeekRange {
  startMs: number;
  endMs: number;
  days: Date[];
}