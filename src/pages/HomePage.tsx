import { CalendarClock, RefreshCw, Search, Tv2 } from "lucide-react";
import * as m from "motion/react-m";
import { useMemo } from "react";

import { Carousel } from "@/components/home/Carousel";
import { FollowingCard } from "@/components/home/FollowingCard";
import { UpcomingCard, type UpcomingAnime } from "@/components/home/UpcomingCard";
import { PageHeader } from "@/components/layout/PageHeader";
import { HomeContentSkeleton } from "@/components/skeletons/HomePageSkeleton";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/useNow";
import { ui } from "@/i18n";
import { motionSpring } from "@/lib/motion";
import type { Anime } from "@/types/domain";

interface HomePageProps {
  following: Anime[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onBrowse: () => void;
  onOpenDetails: (anime: Anime) => void;
  onToggleFavorite: (id: number, isFavorite: boolean) => Promise<void>;
}

const CARD_LAYOUT_TRANSITION = motionSpring();

export function HomePage({
  following,
  loading,
  error,
  onRetry,
  onBrowse,
  onOpenDetails,
  onToggleFavorite,
}: HomePageProps) {
  const nowMs = useNow();

  const orderedFollowing = useMemo(
    () => [
      ...following.filter((anime) => anime.isFavorite),
      ...following.filter((anime) => !anime.isFavorite),
    ],
    [following],
  );

  const upcoming = useMemo<UpcomingAnime[]>(
    () =>
      following
        .filter((anime): anime is UpcomingAnime => anime.nextEpisodeAiringAt !== null)
        .sort(
          (first, second) =>
            first.nextEpisodeAiringAt - second.nextEpisodeAiringAt ||
            first.titleRomaji.localeCompare(second.titleRomaji),
        ),
    [following],
  );

  return (
    <div>
      <PageHeader title={ui.pages.home.title} subtitle={ui.pages.home.subtitle} />

      {loading ? (
        <HomeContentSkeleton
          hasUpcoming={upcoming.length > 0}
          hasFollowing={following.length > 0}
        />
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
                <RefreshCw aria-hidden="true" />
                {ui.common.retry}
              </Button>
            </div>
          ) : null}

          <Carousel
            title={ui.home.upcomingTitle}
            subtitle={ui.home.upcomingSubtitle}
            countLabel={ui.home.upcomingCount(upcoming.length)}
            ariaLabel={ui.home.carouselLabelUpcoming}
            prevLabel={ui.home.previous}
            nextLabel={ui.home.next}
            itemCount={upcoming.length}
            empty={
              <EmptyState
                icon={CalendarClock}
                animation="calendar"
                title={ui.home.upcomingEmptyTitle}
                description={ui.home.upcomingEmptyDescription}
              />
            }
          >
            {upcoming.map((anime) => (
              <li key={anime.id} className="snap-start">
                <UpcomingCard
                  anime={anime}
                  nowMs={nowMs}
                  onOpenDetails={onOpenDetails}
                  onToggleFavorite={onToggleFavorite}
                />
              </li>
            ))}
          </Carousel>

          <Carousel
            title={ui.home.followingTitle}
            subtitle={ui.home.followingSubtitle}
            countLabel={ui.home.followingCount(following.length)}
            ariaLabel={ui.home.carouselLabelFollowing}
            prevLabel={ui.home.previous}
            nextLabel={ui.home.next}
            itemCount={following.length}
            empty={
              <EmptyState
                icon={Tv2}
                animation="tv"
                title={ui.home.followingEmptyTitle}
                description={ui.home.followingEmptyDescription}
                action={
                  <Button type="button" onClick={onBrowse}>
                    <Search aria-hidden="true" />
                    {ui.home.followingEmptyAction}
                  </Button>
                }
              />
            }
          >
            {orderedFollowing.map((anime) => (
              <m.li key={anime.id} layout="position" transition={CARD_LAYOUT_TRANSITION} className="snap-start">
                <FollowingCard
                  anime={anime}
                  nowMs={nowMs}
                  onOpenDetails={onOpenDetails}
                  onToggleFavorite={onToggleFavorite}
                />
              </m.li>
            ))}
          </Carousel>
        </>
      ) : null}
    </div>
  );
}
