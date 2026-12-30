import type {
  RecommendationReasonSource,
  RecommendationScoringFollowed,
  RecommendationScoringInput,
  RecommendedAnime,
} from "@/types/recommendations";

export const MAX_RECOMMENDATIONS = 24;
export const MAX_SOURCE_CONTRIBUTION = 4;
export const FAVORITE_SOURCE_WEIGHT = 2;

const FRANCHISE_RELATIONS = new Set([
  "PREQUEL",
  "SEQUEL",
  "PARENT",
  "SIDE_STORY",
  "SPIN_OFF",
  "CONTAINS",
  "ALTERNATIVE",
]);

interface ScoredCandidate {
  anime: RecommendedAnime["anime"];
  contributions: Map<number, number>;
  relations: readonly { relationType: string; nodeId: number; nodeType: string }[];
}

class DisjointSet {
  private readonly parent = new Map<number, number>();

  find(value: number): number {
    const existing = this.parent.get(value);
    if (existing === undefined) {
      this.parent.set(value, value);
      return value;
    }
    if (existing === value) {
      return value;
    }
    const root = this.find(existing);
    this.parent.set(value, root);
    return root;
  }

  union(left: number, right: number): void {
    const leftRoot = this.find(left);
    const rightRoot = this.find(right);
    if (leftRoot !== rightRoot) {
      this.parent.set(Math.max(leftRoot, rightRoot), Math.min(leftRoot, rightRoot));
    }
  }
}

/** Stable cache key for followed/completed sources, including favorite weighting. */
export function recommendationFollowedSignature(
  following: readonly { id: number; isFavorite: boolean; isCompleted?: boolean }[],
): string {
  return [...following]
    .map((anime) => {
      const base = `${String(anime.id)}:${anime.isFavorite ? "1" : "0"}`;
      return anime.isCompleted === true ? `${base}:1` : base;
    })
    .sort()
    .join(",");
}

/** Logarithmic damping keeps one very high AniList rating from dominating. */
export function sourceContribution(rating: number, isFavorite: boolean): number {
  if (!Number.isFinite(rating) || rating <= 0) {
    return 0;
  }
  const damped = Math.min(MAX_SOURCE_CONTRIBUTION, Math.log1p(rating));
  return damped * (isFavorite ? FAVORITE_SOURCE_WEIGHT : 1);
}

function sharedGenreCount(animeGenres: readonly string[], followedGenres: ReadonlySet<string>): number {
  let count = 0;
  for (const genre of new Set(animeGenres.map((genre) => genre.trim().toLowerCase()))) {
    if (genre.length > 0 && followedGenres.has(genre)) {
      count += 1;
    }
  }
  return count;
}

function franchiseRoots(
  candidates: ReadonlyMap<number, ScoredCandidate>,
  disjointSet: DisjointSet,
): Map<number, number> {
  for (const candidate of candidates.values()) {
    for (const relation of candidate.relations) {
      if (relation.nodeType !== "ANIME" || !FRANCHISE_RELATIONS.has(relation.relationType)) {
        continue;
      }
      disjointSet.union(candidate.anime.id, relation.nodeId);
    }
  }

  const roots = new Map<number, number>();
  for (const id of candidates.keys()) {
    roots.set(id, disjointSet.find(id));
  }
  return roots;
}

/**
 * Pure recommendation scoring: sums damped source contributions, boosts favorites,
 * ignores negative ratings, applies exclusions, breaks ties with shared genres,
 * and keeps at most one entry per related franchise.
 */
export function scoreRecommendations(input: RecommendationScoringInput): RecommendedAnime[] {
  const followedById = new Map<number, RecommendationScoringFollowed>();
  const followedGenres = new Set<string>();
  for (const followed of input.following) {
    followedById.set(followed.id, followed);
    for (const genre of followed.genres) {
      const normalized = genre.trim().toLowerCase();
      if (normalized.length > 0) {
        followedGenres.add(normalized);
      }
    }
  }

  const dismissedIds = input.dismissedIds ?? new Set<number>();

  const candidates = new Map<number, ScoredCandidate>();

  for (const source of input.sources) {
    const followed = followedById.get(source.sourceId);
    if (followed === undefined) {
      continue;
    }
    for (const edge of source.recommendations) {
      if (edge.rating <= 0) {
        continue;
      }
      const candidate = edge.candidate;
      const id = candidate.anime.id;
      if (candidate.isAdult || followedById.has(id) || dismissedIds.has(id)) {
        continue;
      }

      const contribution = sourceContribution(edge.rating, followed.isFavorite);
      if (contribution <= 0) {
        continue;
      }

      const existing = candidates.get(id);
      if (existing === undefined) {
        candidates.set(id, {
          anime: candidate.anime,
          contributions: new Map([[source.sourceId, contribution]]),
          relations: candidate.relations,
        });
      } else {
        const previous = existing.contributions.get(source.sourceId) ?? 0;
        existing.contributions.set(source.sourceId, Math.max(previous, contribution));
      }
    }
  }

  const ranked = [...candidates.values()]
    .map((candidate) => {
      const score = [...candidate.contributions.values()].reduce((total, value) => total + value, 0);
      const sources: RecommendationReasonSource[] = [...candidate.contributions.entries()]
        .map(([id, contribution]) => {
          const followed = followedById.get(id);
          return {
            id,
            title: followed?.title ?? `#${String(id)}`,
            contribution,
          };
        })
        .sort((left, right) => right.contribution - left.contribution || left.id - right.id)
        .map(({ id, title }) => ({ id, title }));
      return {
        anime: candidate.anime,
        score,
        sources,
        sharedGenres: sharedGenreCount(candidate.anime.genres, followedGenres),
        relations: candidate.relations,
      };
    })
    .sort(
      (left, right) =>
        right.score - left.score ||
        right.sharedGenres - left.sharedGenres ||
        (right.anime.averageScore ?? -1) - (left.anime.averageScore ?? -1) ||
        left.anime.id - right.anime.id,
    );

  const disjointSet = new DisjointSet();
  const candidateMap = new Map<number, ScoredCandidate>();
  for (const candidate of candidates.values()) {
    candidateMap.set(candidate.anime.id, candidate);
  }
  const roots = franchiseRoots(candidateMap, disjointSet);
  const selectedRoots = new Set<number>();
  const results: RecommendedAnime[] = [];

  for (const item of ranked) {
    const root = roots.get(item.anime.id) ?? item.anime.id;
    if (selectedRoots.has(root)) {
      continue;
    }
    selectedRoots.add(root);
    results.push({ anime: item.anime, score: item.score, sources: item.sources });
    if (results.length >= MAX_RECOMMENDATIONS) {
      break;
    }
  }

  return results;
}
