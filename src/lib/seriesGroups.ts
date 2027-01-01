export const MAX_SERIES_RELATION_DEPTH = 8;

export interface SeriesRelationEdge {
  relationType: string;
  nodeId: number;
  nodeType: string;
}

export interface AnimeSeriesRelations {
  animeId: number;
  relations: SeriesRelationEdge[];
}

export interface SeriesGroup {
  id: string;
  animeIds: number[];
}

export interface SeriesAnimeOrder {
  id: number;
  seasonYear: number | null;
}

function fallbackOrder(firstId: number, secondId: number, animeById: ReadonlyMap<number, SeriesAnimeOrder>): number {
  const firstYear = animeById.get(firstId)?.seasonYear ?? Number.MAX_SAFE_INTEGER;
  const secondYear = animeById.get(secondId)?.seasonYear ?? Number.MAX_SAFE_INTEGER;
  return firstYear - secondYear || firstId - secondId;
}

/** Builds groups from explicit AniList PREQUEL/SEQUEL edges, never from titles. */
export function buildSeriesGroups(
  followedAnime: readonly SeriesAnimeOrder[],
  mediaRelations: readonly AnimeSeriesRelations[],
): SeriesGroup[] {
  const followedIds = new Set(followedAnime.map((anime) => anime.id));
  const animeById = new Map(followedAnime.map((anime) => [anime.id, anime]));
  const nextById = new Map<number, Set<number>>();
  const connectedById = new Map<number, Set<number>>();

  const addEdge = (fromId: number, toId: number): void => {
    const next = nextById.get(fromId) ?? new Set<number>();
    next.add(toId);
    nextById.set(fromId, next);
    const connectedFrom = connectedById.get(fromId) ?? new Set<number>();
    const connectedTo = connectedById.get(toId) ?? new Set<number>();
    connectedFrom.add(toId);
    connectedTo.add(fromId);
    connectedById.set(fromId, connectedFrom);
    connectedById.set(toId, connectedTo);
  };

  for (const media of mediaRelations) {
    for (const relation of media.relations) {
      if (relation.nodeType !== "ANIME" || !Number.isInteger(relation.nodeId) || relation.nodeId <= 0) {
        continue;
      }
      if (relation.relationType === "SEQUEL") {
        addEdge(media.animeId, relation.nodeId);
      } else if (relation.relationType === "PREQUEL") {
        addEdge(relation.nodeId, media.animeId);
      }
    }
  }

  const visited = new Set<number>();
  const groups: SeriesGroup[] = [];

  for (const seed of followedIds) {
    if (visited.has(seed)) {
      continue;
    }
    const component: number[] = [];
    const pending = [seed];
    visited.add(seed);

    while (pending.length > 0) {
      const current = pending.pop();
      if (current === undefined) {
        continue;
      }
      if (followedIds.has(current)) {
        component.push(current);
      }
      for (const neighbor of connectedById.get(current) ?? []) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          pending.push(neighbor);
        }
      }
    }

    if (component.length < 2) {
      continue;
    }

    const constraints = new Map(component.map((id) => [id, new Set<number>()]));
    for (const startId of component) {
      const traversed = new Set<number>([startId]);
      const queue: { id: number; depth: number }[] = [{ id: startId, depth: 0 }];
      while (queue.length > 0) {
        const current = queue.shift();
        if (current === undefined || current.depth >= MAX_SERIES_RELATION_DEPTH) {
          continue;
        }
        for (const nextId of nextById.get(current.id) ?? []) {
          if (traversed.has(nextId)) {
            continue;
          }
          traversed.add(nextId);
          if (followedIds.has(nextId)) {
            constraints.get(startId)?.add(nextId);
          }
          queue.push({ id: nextId, depth: current.depth + 1 });
        }
      }
    }

    const inDegree = new Map(component.map((id) => [id, 0]));
    for (const targets of constraints.values()) {
      for (const target of targets) {
        inDegree.set(target, (inDegree.get(target) ?? 0) + 1);
      }
    }
    const remaining = new Set(component);
    const ordered: number[] = [];
    while (remaining.size > 0) {
      const available = [...remaining]
        .filter((id) => (inDegree.get(id) ?? 0) === 0)
        .sort((first, second) => fallbackOrder(first, second, animeById));
      const current = available[0] ?? [...remaining].sort((first, second) => fallbackOrder(first, second, animeById))[0];
      if (current === undefined) {
        break;
      }
      remaining.delete(current);
      ordered.push(current);
      for (const target of constraints.get(current) ?? []) {
        if (remaining.has(target)) {
          inDegree.set(target, Math.max(0, (inDegree.get(target) ?? 0) - 1));
        }
      }
    }

    groups.push({
      id: `auto:${String(Math.min(...ordered))}`,
      animeIds: ordered,
    });
  }

  return groups.sort((first, second) => first.id.localeCompare(second.id));
}
