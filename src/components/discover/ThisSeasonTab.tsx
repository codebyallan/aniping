import { Loader2, Tv2 } from "lucide-react";

import { SeasonAnimeCard } from "@/components/discover/SeasonAnimeCard";
import { SeasonControls } from "@/components/discover/SeasonControls";
import { DiscoverContentSkeleton } from "@/components/skeletons/DiscoverPageSkeleton";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/useNow";
import type { SeasonAnimeController } from "@/hooks/useSeasonAnime";
import { ui } from "@/i18n";
import { animeFromMetadata } from "@/lib/anime";
import type { Anime, AnimeMetadata } from "@/types/domain";

interface ThisSeasonTabProps {
  controller: SeasonAnimeController;
  followedIds: ReadonlySet<number>;
  pendingIds: ReadonlySet<number>;
  onFollow: (anime: AnimeMetadata) => void;
  onUnfollow: (anime: AnimeMetadata) => void;
  onOpenDetails: (anime: Anime) => void;
}

export function ThisSeasonTab({
  controller,
  followedIds,
  pendingIds,
  onFollow,
  onUnfollow,
  onOpenDetails,
}: ThisSeasonTabProps) {
  const nowMs = useNow();
  const hasActiveFilters = controller.genre !== null || controller.format !== null;
  const hasResults = controller.items.length > 0;

  return (
    <div>
      <SeasonControls
        seasonOptions={controller.seasonOptions}
        currentSeason={controller.currentSeason}
        selectedSeason={controller.selectedSeason}
        onSelectSeason={controller.setSelectedSeason}
        sort={controller.sort}
        onSortChange={controller.setSort}
        genre={controller.genre}
        onGenreChange={controller.setGenre}
        format={controller.format}
        onFormatChange={controller.setFormat}
        onClearFilters={controller.clearFilters}
      />

      {controller.loading ? <DiscoverContentSkeleton label={ui.discover.season.loading} /> : null}

      {!controller.loading && controller.usingCache ? (
        <p
          role="status"
          className="mb-4 rounded-xl border border-primary/20 bg-primary/[0.06] px-4 py-3 text-sm text-muted-foreground"
        >
          {ui.discover.season.cachedNotice}
        </p>
      ) : null}

      {!controller.loading && controller.error && !hasResults ? (
        <ErrorState
          title={ui.discover.season.errorTitle}
          description={ui.discover.season.errorDescription}
          onRetry={() => {
            void controller.retry();
          }}
        />
      ) : null}

      {!controller.loading && !controller.error && !hasResults ? (
        <EmptyState
          icon={Tv2}
          animation="tv"
          title={ui.discover.season.emptyTitle}
          description={ui.discover.season.emptyDescription}
          action={
            hasActiveFilters ? (
              <Button type="button" variant="outline" size="sm" onClick={controller.clearFilters}>
                {ui.discover.season.clearFilters}
              </Button>
            ) : undefined
          }
        />
      ) : null}

      {!controller.loading && hasResults ? (
        <section aria-label={ui.discover.season.listLabel}>
          <p role="status" aria-live="polite" className="mb-3 text-xs font-medium text-muted-foreground">
            {ui.discover.season.resultsCount(controller.items.length)}
          </p>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {controller.items.map((anime) => (
              <SeasonAnimeCard
                key={anime.id}
                anime={anime}
                nowMs={nowMs}
                isFollowed={followedIds.has(anime.id)}
                busy={pendingIds.has(anime.id)}
                onFollow={onFollow}
                onUnfollow={onUnfollow}
                onOpenDetails={(item) => {
                  onOpenDetails(animeFromMetadata(item));
                }}
              />
            ))}
          </div>

          {controller.loadMoreError ? (
            <div
              role="alert"
              className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-muted-foreground"
            >
              <span>{ui.discover.season.loadMoreError}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void controller.loadMore();
                }}
              >
                {ui.common.retry}
              </Button>
            </div>
          ) : null}

          {controller.hasNextPage ? (
            <div className="mt-6 flex justify-center">
              <Button
                type="button"
                variant="outline"
                disabled={controller.loadingMore}
                aria-busy={controller.loadingMore}
                onClick={() => {
                  void controller.loadMore();
                }}
              >
                {controller.loadingMore ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : null}
                {controller.loadingMore
                  ? ui.discover.season.loadingMore
                  : ui.discover.season.loadMore}
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
