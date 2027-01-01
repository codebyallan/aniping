import { FolderInput, LogOut, RefreshCw, Search, SearchX, Tv2, WifiOff } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { FollowingCard } from "@/components/home/FollowingCard";
import { SeriesGroupCard } from "@/components/following/SeriesGroupCard";
import { SeriesGroupEditorDialog } from "@/components/following/SeriesGroupEditorDialog";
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
  moveAnimeOutOfSeriesGroup,
  type EditableSeriesGroup,
} from "@/lib/seriesGroupEdits";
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
  onSaveGroups: (groups: readonly EditableSeriesGroup[]) => Promise<void>;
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
  onSaveGroups,
}: FollowingPageProps) {
  const [expandedGroups, setExpandedGroups] = useState<ReadonlySet<string>>(() => new Set());
  const [editor, setEditor] = useState<{ groupId: string | null; animeId: number | null } | null>(null);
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
  const groupByAnimeId = useMemo(() => {
    const result = new Map<number, StoredSeriesGroup>();
    for (const group of groups) {
      if (group.animeIds.length < 2) {
        continue;
      }
      for (const animeId of group.animeIds) {
        result.set(animeId, group);
      }
    }
    return result;
  }, [groups]);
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

  const titleById = new Map(
    [...following, ...completed].map((anime) => [anime.id, primaryTitle(anime)]),
  );

  const commitGroupChange = async (
    nextGroups: readonly EditableSeriesGroup[],
    successMessage: string,
  ): Promise<boolean> => {
    const previousGroups = groups;
    try {
      await onSaveGroups(nextGroups);
      toast.success(successMessage, {
        action: {
          label: ui.common.undo,
          onClick: () => {
            void onSaveGroups(previousGroups)
              .then(() => {
                toast.success(ui.following.groupUndoCompleted);
              })
              .catch((cause: unknown) => {
                console.error("Failed to undo series group change", cause);
                toast.error(ui.following.groupUndoFailed);
              });
          },
        },
      });
      return true;
    } catch (cause: unknown) {
      console.error("Failed to save series group changes", cause);
      toast.error(ui.following.groupUpdateFailed);
      return false;
    }
  };

  const moveOutOfGroup = (groupId: string, animeId: number) => {
    void commitGroupChange(
      moveAnimeOutOfSeriesGroup(groups, groupId, animeId, titleById),
      ui.following.groupUpdated,
    );
  };

  const activeEditorGroup =
    editor?.groupId === null || editor === null
      ? null
      : (groups.find((group) => group.id === editor.groupId) ?? null);
  const activeEditorAnime =
    editor?.animeId === null || editor === null
      ? null
      : (following.find((anime) => anime.id === editor.animeId) ?? null);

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
                        seriesActions={
                          groupByAnimeId.has(card.entry.id) ? (
                            <button
                              type="button"
                              aria-label={ui.following.moveOutOfGroup(primaryTitle(card.entry))}
                              onClick={() => {
                                const source = groupByAnimeId.get(card.entry.id);
                                if (source !== undefined) {
                                  moveOutOfGroup(source.id, card.entry.id);
                                }
                              }}
                              className="inline-flex size-8 items-center justify-center rounded-lg border border-white/10 bg-card/90 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <LogOut className="size-4" aria-hidden="true" />
                            </button>
                          ) : groups.some((group) => group.animeIds.length >= 2) ||
                            following.length > 1 ? (
                            <button
                              type="button"
                              aria-label={ui.following.moveIntoGroup(primaryTitle(card.entry))}
                              onClick={() => {
                                setEditor({ groupId: null, animeId: card.entry.id });
                              }}
                              className="inline-flex size-8 items-center justify-center rounded-lg border border-white/10 bg-card/90 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <FolderInput className="size-4" aria-hidden="true" />
                            </button>
                          ) : null
                        }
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
                      onEdit={() => {
                        setEditor({ groupId: group.id, animeId: null });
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
                            seriesActions={
                              <button
                                type="button"
                                aria-label={ui.following.moveOutOfGroup(primaryTitle(anime))}
                                onClick={() => {
                                  moveOutOfGroup(group.id, anime.id);
                                }}
                                className="inline-flex size-8 items-center justify-center rounded-lg border border-white/10 bg-card/90 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <LogOut className="size-4" aria-hidden="true" />
                              </button>
                            }
                          />
                        ))}
                      </div>
                    </SeriesGroupCard>
                  );
                })}
              </div>
            )}
          </section>
          {editor === null ? null : (
            <SeriesGroupEditorDialog
              key={editor.groupId ?? `anime:${String(editor.animeId)}`}
              open
              group={activeEditorGroup}
              animeToMove={activeEditorAnime}
              groups={groups}
              following={following}
              onOpenChange={(open) => {
                if (!open) {
                  setEditor(null);
                }
              }}
              onCommitGroups={commitGroupChange}
            />
          )}
        </>
      ) : null}
    </div>
  );
}
