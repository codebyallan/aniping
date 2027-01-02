import { CalendarClock, Search, Tv2 } from "lucide-react";
import { useMemo } from "react";

import { Carousel } from "@/components/home/Carousel";
import { HomeAnimeCard } from "@/components/home/HomeAnimeCard";
import { NextEpisodeHero } from "@/components/home/NextEpisodeHero";
import { PageHeader } from "@/components/layout/PageHeader";
import { HomeContentSkeleton } from "@/components/skeletons/HomePageSkeleton";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/useNow";
import { ui } from "@/i18n";
import { getHomeToWatchAnime, getPendingEpisodeCount } from "@/lib/home";
import type { Anime } from "@/types/domain";

interface HomePageProps {
  following: Anime[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onBrowse: () => void;
  onViewAll: () => void;
  onViewSchedule?: () => void;
  onOpenDetails: (anime: Anime) => void;
  onToggleFavorite: (id: number, isFavorite: boolean) => Promise<void>;
}

const PREVIEW_LIMIT = 4;
type ScheduledAnime = Anime & { nextEpisodeAiringAt: number };

export function HomePage({
  following,
  loading,
  error,
  onRetry,
  onBrowse,
  onViewAll,
  onViewSchedule,
  onOpenDetails,
  onToggleFavorite,
}: HomePageProps) {
  const nowMs = useNow();
  const upcoming = useMemo(
    () =>
      following
        .filter((anime): anime is ScheduledAnime => anime.nextEpisodeAiringAt !== null)
        .sort(
          (first, second) =>
            first.nextEpisodeAiringAt - second.nextEpisodeAiringAt ||
            first.titleRomaji.localeCompare(second.titleRomaji),
        ),
    [following],
  );
  const toWatch = useMemo(() => getHomeToWatchAnime(following), [following]);
  const pendingEpisodeCount = useMemo(() => getPendingEpisodeCount(following), [following]);
  const nextEpisode = upcoming[0];
  const upNext = upcoming.slice(1, PREVIEW_LIMIT + 1);

  return (
    <div>
      <PageHeader title={ui.pages.home.title} subtitle={ui.pages.home.subtitle} />

      {loading ? (
        <HomeContentSkeleton />
      ) : null}

      {!loading && error && following.length === 0 ? (
        <ErrorState title={ui.home.loadErrorTitle} description={ui.home.loadErrorDescription} onRetry={onRetry} />
      ) : null}

      {!loading && (following.length > 0 || !error) ? (
        <>
          {error ? (
            <div
              role="alert"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-muted-foreground"
            >
              <span>{ui.home.loadErrorDescription}</span>
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                {ui.common.retry}
              </Button>
            </div>
          ) : null}

          {nextEpisode !== undefined ? (
            <NextEpisodeHero
              anime={nextEpisode}
              nowMs={nowMs}
              onOpenDetails={onOpenDetails}
              onToggleFavorite={onToggleFavorite}
            />
          ) : null}

          <Carousel
            title={ui.home.toWatchTitle}
            subtitle={ui.home.toWatchSubtitle}
            countLabel={ui.home.toWatchCount(pendingEpisodeCount)}
            ariaLabel={ui.home.carouselLabelToWatch}
            prevLabel={ui.home.previous}
            nextLabel={ui.home.next}
            wheelScroll
            itemCount={toWatch.length}
            headerAction={
              following.length > 0 ? (
                <Button type="button" variant="outline" size="sm" onClick={onViewAll}>
                  {ui.home.seeAll}
                </Button>
              ) : undefined
            }
            empty={
              <EmptyState
                icon={Tv2}
                animation="tv"
                title={ui.home.toWatchEmptyTitle}
                description={ui.home.toWatchEmptyDescription}
                action={
                  following.length === 0 ? (
                    <Button type="button" onClick={onBrowse}>
                      <Search aria-hidden="true" />
                      {ui.following.browseAction}
                    </Button>
                  ) : undefined
                }
              />
            }
          >
            {toWatch.map((anime) => (
              <li key={anime.id} className="w-[170px] shrink-0 snap-start">
                <HomeAnimeCard
                  anime={anime}
                  nowMs={nowMs}
                  onOpenDetails={onOpenDetails}
                  onToggleFavorite={onToggleFavorite}
                />
              </li>
            ))}
          </Carousel>

          {upNext.length > 0 ? (
            <Carousel
              title={ui.home.upNextTitle}
              subtitle={ui.home.upNextSubtitle}
              countLabel={ui.home.upcomingCount(upcoming.length - 1)}
              ariaLabel={ui.home.carouselLabelUpNext}
              prevLabel={ui.home.previous}
              nextLabel={ui.home.next}
              wheelScroll
              itemCount={upNext.length}
              headerAction={
                onViewSchedule === undefined ? undefined : (
                  <Button type="button" variant="outline" size="sm" onClick={onViewSchedule}>
                    <CalendarClock aria-hidden="true" />
                    {ui.home.schedule}
                  </Button>
                )
              }
            >
              {upNext.map((anime) => (
                <li key={anime.id} className="w-[170px] shrink-0 snap-start">
                  <HomeAnimeCard
                    anime={anime}
                    nowMs={nowMs}
                    onOpenDetails={onOpenDetails}
                    onToggleFavorite={onToggleFavorite}
                  />
                </li>
              ))}
            </Carousel>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
