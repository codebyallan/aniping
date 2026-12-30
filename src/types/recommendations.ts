import { z } from "zod";

import { animeMetadataSchema, type AnimeMetadata } from "@/types/domain";

export const recommendationRelationSchema = z.object({
  relationType: z.string().min(1).max(40),
  nodeId: z.number().int().positive(),
  nodeType: z.string().min(1).max(30),
});
export type RecommendationRelation = z.infer<typeof recommendationRelationSchema>;

export const recommendationCandidateSchema = z.object({
  anime: animeMetadataSchema,
  isAdult: z.boolean(),
  relations: z.array(recommendationRelationSchema).max(200),
});
export type RecommendationCandidate = z.infer<typeof recommendationCandidateSchema>;

export const recommendationEdgeSchema = z.object({
  rating: z.number().int(),
  candidate: recommendationCandidateSchema,
});
export type RecommendationEdge = z.infer<typeof recommendationEdgeSchema>;

export const recommendationSourceResultSchema = z.object({
  sourceId: z.number().int().positive(),
  recommendations: z.array(recommendationEdgeSchema).max(50),
});
export type RecommendationSourceResult = z.infer<typeof recommendationSourceResultSchema>;

export const recommendationReasonSourceSchema = z.object({
  id: z.number().int().positive(),
  title: z.string().min(1).max(300),
});
export type RecommendationReasonSource = z.infer<typeof recommendationReasonSourceSchema>;

export const recommendedAnimeSchema = z.object({
  anime: animeMetadataSchema,
  score: z.number().finite().nonnegative(),
  sources: z.array(recommendationReasonSourceSchema).min(1).max(50),
});
export type RecommendedAnime = z.infer<typeof recommendedAnimeSchema>;

export interface RecommendationScoringFollowed {
  id: number;
  title: string;
  genres: readonly string[];
  isFavorite: boolean;
  isCompleted?: boolean;
}

export interface RecommendationScoringCandidate {
  candidate: RecommendationCandidate;
  rating: number;
  sourceId: number;
}

export interface RecommendationScoringInput {
  following: readonly RecommendationScoringFollowed[];
  sources: readonly RecommendationSourceResult[];
  dismissedIds?: ReadonlySet<number>;
}

export const recommendationCachePayloadSchema = z.object({
  version: z.literal(1),
  followedSignature: z.string().max(4000),
  items: z.array(recommendedAnimeSchema).max(100),
});
export type RecommendationCachePayload = z.infer<typeof recommendationCachePayloadSchema>;

export interface RecommendationCacheEntry {
  items: RecommendedAnime[];
  followedSignature: string;
  updatedAt: number;
}

export const dismissedRecommendationSchema = z
  .object({
    animeId: z.number().int().positive(),
    titleRomaji: z.string().trim().min(1).max(300),
    titleEnglish: z.string().max(300).nullable(),
    dismissedAt: z.number().int().nonnegative(),
  })
  .strict();
export type DismissedRecommendation = z.infer<typeof dismissedRecommendationSchema>;

export const dismissRecommendationInputSchema = dismissedRecommendationSchema.omit({
  dismissedAt: true,
});
export type DismissRecommendationInput = z.infer<typeof dismissRecommendationInputSchema>;

export type RecommendationMetadata = AnimeMetadata;
