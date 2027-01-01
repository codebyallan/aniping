import { RefreshCw, Search, SearchX, Tv2, WifiOff } from "lucide-react";
import { useMemo, useState } from "react";

import { FollowingCard } from "@/components/home/FollowingCard";
import { SeriesGroupCard } from "@/components/following/SeriesGroupCard";
import { FollowingToolbar } from "@/components/following/FollowingToolbar";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useNow } from "@/hooks/useNow";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { ui } from "@/i18n";
import { primaryTitle } from "@/lib/anime";
import {
  filterFollowingAnime,
  sortSeriesGroups,
  type FollowingFilter,
  type FollowingSort,
  type SeriesGroupSortSummary,
} from "@/lib/following";
import { getWatchProgress } from "@/services/watchProgress";
import type { StoredSeriesGroup } from "@/services/repositories/seriesGroupRepository";
import type { Anime } from "@/types/domain";

interface FollowingPageProps {
  following: readonly Anime[];
  completed: readonly Anime[];
  groups: readonly StoredSeriesGroup[];
  loading: boolean;
  error: boolean;
  groupsError: boolean;
  onRetry: () => void;
  onRetryGroups: () => void;
  onBrowse: () => void;
  onOpenDetails: (anime: Anime) => void;
  onToggleFavorite: (id: number, isFavorite: boolean) => Promise<void>;
}

interface VisibleGroup extends SeriesGroupSortSummary {
  group: StoredSeriesGroup;
  following: Anime[];
  allFollowing: Anime[];
  completed: Anime[];
}

const GROUPED_VIEW_STORAGE_KEY = "aniping.following.grouped";

export function FollowingPage({
  following,
  completed,
  groups,
  loading,
  error,
  groupsError,
  onRetry,
  onRetryGroups,
  onBrowse,
  onOpenDetails,
  onToggleFavorite,
}: FollowingPageProps) {
  const [expandedGroups, setExpandedGroups] = useState<ReadonlySet<string>>(() => new Set());
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<ReadonlySet<FollowingFilter>>(() => new Set());
  const [sort, setSort] = useState<FollowingSort>("nextEpisode");
  const [grouped, setGrouped] = useState(
    () => window.localStorage.getItem(GROUPED_VIEW_STORAGE_KEY) !== "false",
  );
  const nowMs = useNow();
  const online = useOnlineStatus();
  const followingById = useMemo(() => new Map(following.map((anime) => [anime.id, anime])), [following]);
  const completedById = useMemo(() => new Map(completed.map((anime) => [anime.id, anime])), [completed]);
  const filteredFollowing = useMemo(
    () => filterFollowingAnime(following, query, filters),
    [following, query, filters],
  );

  const visibleGroups = useMemo<VisibleGroup[]>(() => {
    if (!grouped) {
      return [];
    }

    const filteredIds = new Set(filteredFollowing.map((anime) => anime.id));
    const result: VisibleGroup[] = [];
    for (const group of groups) {
      const allFollowing = group.animeIds.flatMap((id) => {
        const anime = followingById.get(id);
        return anime === undefined ? [] : [anime];
      });
      const groupFollowing = allFollowing.filter((anime) => filteredIds.has(anime.id));
      const groupCompleted = group.animeIds.flatMap((id) => {
        const anime = completedById.get(id);
        return anime === undefined ? [] : [anime];
      });
      if (groupFollowing.length === 0 || allFollowing.length + groupCompleted.length < 2) {
        continue;
      }
      result.push({
        id: group.id,
        name: group.name,
        group,
        following: groupFollowing,
        allFollowing,
        completed: groupCompleted,
        anime: groupFollowing,
      });
    }
    return result;
  }, [grouped, groups, followingById, completedById, filteredFollowing]);

  const groupedIds = useMemo(
    () => new Set(visibleGroups.flatMap((entry) => entry.following.map((anime) => anime.id))),
    [visibleGroups],
  );
  const listCards = useMemo(
    () =>
      sortSeriesGroups(
        [
          ...visibleGroups.map((group) => ({
            kind: "group" as const,
            id: `group:${group.id}`,
            name: group.name,
            anime: group.following,
            group,
          })),
          ...filteredFollowing
            .filter((anime) => !groupedIds.has(anime.id))
            .map((anime) => ({
              kind: "anime" as const,
              id: `anime:${String(anime.id)}`,
              name: primaryTitle(anime),
              anime: [anime],
              entry: anime,
            })),
        ],
        sort,
      ),
    [visibleGroups, filteredFollowing, groupedIds, sort],
  );

  const toggleFilter = (filter: FollowingFilter) => {
    setFilters((previous) => {
      const next = new Set(previous);
      if (next.has(filter)) {
        next.delete(filter);
      } else {
        next.add(filter);
      }
      return next;
    });
  };

  const toggleGrouped = () => {
    setGrouped((previous) => {
      const next = !previous;
      window.localStorage.setItem(GROUPED_VIEW_STORAGE_KEY, String(next));
      return next;
    });
  };

  return (
    <div>
      <PageHeader title={ui.pages.following.title} subtitle={ui.pages.following.subtitle} />

      {loading ? (
        <div role="status" aria-label={ui.following.loading} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {["following-a", "following-b", "following-c"].map((key) => (
            <Skeleton key={key} className="h-[150px] rounded-2xl" />
          ))}
        </div>
      ) : null}

      {!loading && error && following.length === 0 ? (
        <ErrorState title={ui.following.loadErrorTitle} description={ui.following.loadErrorDescription} onRetry={onRetry} />
      ) : null}

      {!loading && error && following.length > 0 ? (
        <div role="alert" className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-muted-foreground">
          <span>{ui.following.loadErrorDescription}</span>
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw aria-hidden="true" />
            {ui.common.retry}
          </Button>
        </div>
      ) : null}

      {!loading && following.length === 0 && !error ? (
        <EmptyState
          icon={Tv2}
          animation="tv"
          title={ui.following.emptyTitle}
          description={ui.following.emptyDescription}
          action={
            <Button type="button" onClick={onBrowse}>
              <Search aria-hidden="true" />
              {ui.following.browseAction}
            </Button>
          }
        />
      ) : null}

      {!loading && following.length > 0 ? (
        <>
          {!online ? (
            <p role="status" className="mb-4 flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-xs text-muted-foreground">
              <WifiOff className="size-4 shrink-0" aria-hidden="true" />
              {ui.following.offlineNotice}
            </p>
          ) : null}
          {groupsError && online ? (
            <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-amber-300/25 bg-amber-300/[0.08] px-4 py-3 text-xs text-muted-foreground">
              <span>{ui.following.groupsError}</span>
              <Button type="button" variant="outline" size="sm" onClick={onRetryGroups}>
                <RefreshCw aria-hidden="true" />
                {ui.common.retry}
              </Button>
            </div>
          ) : null}

          <section aria-label={ui.following.listLabel} className="space-y-5">
            <FollowingToolbar
              query={query}
              filters={filters}
              sort={sort}
              grouped={grouped}
              onQueryChange={setQuery}
              onToggleFilter={toggleFilter}
              onSortChange={setSort}
              onToggleGrouped={toggleGrouped}
            />
            <p role="status" className="-mt-3 text-xs text-muted-foreground">
              {ui.following.resultsCount(filteredFollowing.length)}
            </p>
            {filteredFollowing.length === 0 ? (
              <EmptyState
                icon={SearchX}
                animation="search"
                title={ui.following.noResultsTitle}
                description={ui.following.noResultsDescription}
                action={
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setQuery("");
                      setFilters(new Set());
                    }}
                  >
                    {ui.following.clearFilters}
                  </Button>
                }
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {listCards.map((card) => {
                  if (card.kind === "anime") {
                    return (
                      <FollowingCard
                        key={card.id}
                        anime={card.entry}
                        nowMs={nowMs}
                        onOpenDetails={onOpenDetails}
                        onToggleFavorite={onToggleFavorite}
                      />
                    );
                  }
                  const {
                    group,
                    following: groupFollowing,
                    allFollowing,
                    completed: groupCompleted,
                  } = card.group;
                  const nextAnime = allFollowing
                    .filter((anime) => anime.nextEpisodeNumber !== null)
                    .sort(
                      (first, second) =>
                        (first.nextEpisodeAiringAt ?? Number.MAX_SAFE_INTEGER) -
                          (second.nextEpisodeAiringAt ?? Number.MAX_SAFE_INTEGER) ||
                        first.titleRomaji.localeCompare(second.titleRomaji),
                    )[0];
                  const pendingCount = allFollowing.reduce(
                    (total, anime) => total + (getWatchProgress(anime).remaining ?? 0),
                    0,
                  );
                  const expanded = expandedGroups.has(group.id);
                  return (
                    <SeriesGroupCard
                      key={card.id}
                      groupId={group.id}
                      title={group.name}
                      covers={allFollowing
                        .concat(groupCompleted)
                        .map(({ id, coverUrl }) => ({ id, coverUrl }))}
                      seasonCount={allFollowing.length + groupCompleted.length}
                      completedCount={groupCompleted.length}
                      totalCount={allFollowing.length + groupCompleted.length}
                      pendingCount={pendingCount}
                      nextEpisode={
                        nextAnime?.nextEpisodeNumber === null ||
                        nextAnime?.nextEpisodeNumber === undefined
                          ? null
                          : ui.following.nextEpisode(
                              primaryTitle(nextAnime),
                              nextAnime.nextEpisodeNumber,
                            )
                      }
                      expanded={expanded}
                      onToggle={() => {
                        setExpandedGroups((previous) => {
                          const next = new Set(previous);
                          if (next.has(group.id)) {
                            next.delete(group.id);
                          } else {
                            next.add(group.id);
                          }
                          return next;
                        });
                      }}
                    >
                      <div className="flex flex-wrap gap-4">
                        {groupFollowing.map((anime) => (
                          <FollowingCard
                            key={anime.id}
                            anime={anime}
                            nowMs={nowMs}
                            onOpenDetails={onOpenDetails}
                            onToggleFavorite={onToggleFavorite}
                          />
                        ))}
                      </div>
                    </SeriesGroupCard>
                  );
                })}
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
