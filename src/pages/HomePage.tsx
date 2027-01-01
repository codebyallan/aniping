import { CalendarClock, RefreshCw, Search, Tv2 } from "lucide-react";
import { useMemo } from "react";

import { FollowingCard } from "@/components/home/FollowingCard";
import { UpcomingCard, type UpcomingAnime } from "@/components/home/UpcomingCard";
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
  const toWatch = useMemo(() => getHomeToWatchAnime(following), [following]);
  const pendingEpisodeCount = useMemo(() => getPendingEpisodeCount(following), [following]);
  const upcomingPreview = upcoming.slice(0, PREVIEW_LIMIT);
  const toWatchPreview = toWatch.slice(0, PREVIEW_LIMIT);

  return (
    <div>
      <PageHeader title={ui.pages.home.title} subtitle={ui.pages.home.subtitle} />

      {loading ? (
        <HomeContentSkeleton
          hasUpcoming={upcoming.length > 0}
          hasToWatch={toWatch.length > 0}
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

          <div className="grid items-start gap-5 lg:grid-cols-12">
            <section
              aria-label={ui.home.carouselLabelUpcoming}
              className="rounded-3xl border border-white/[0.08] bg-gradient-to-br from-primary/[0.08] via-card/70 to-card/50 p-4 shadow-[0_24px_70px_-45px_rgba(240,108,168,0.5)] sm:p-5 lg:col-span-7"
            >
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.16em] text-primary uppercase">
                    {ui.home.upcomingCount(upcoming.length)}
                  </p>
                  <h2 className="mt-1 text-lg font-bold text-foreground">{ui.home.upcomingTitle}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">{ui.home.upcomingSubtitle}</p>
                </div>
                {onViewSchedule === undefined ? null : (
                  <Button type="button" variant="outline" size="sm" onClick={onViewSchedule}>
                    {ui.home.upcomingViewAll}
                  </Button>
                )}
              </div>
              {upcomingPreview.length === 0 ? (
                <EmptyState
                  icon={CalendarClock}
                  animation="calendar"
                  title={ui.home.upcomingEmptyTitle}
                  description={ui.home.upcomingEmptyDescription}
                />
              ) : (
                <ul aria-label={ui.home.carouselLabelUpcoming} className="grid gap-3 sm:grid-cols-2">
                  {upcomingPreview.map((anime) => (
                    <li key={anime.id} className="min-w-0">
                      <UpcomingCard
                        anime={anime}
                        nowMs={nowMs}
                        onOpenDetails={onOpenDetails}
                        onToggleFavorite={onToggleFavorite}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section
              aria-label={ui.home.carouselLabelToWatch}
              className="rounded-3xl border border-white/[0.08] bg-gradient-to-br from-[#322342]/90 to-card/60 p-4 shadow-[0_24px_70px_-48px_rgba(124,92,255,0.45)] sm:p-5 lg:col-span-5"
            >
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.16em] text-primary uppercase">
                    {ui.home.toWatchCount(pendingEpisodeCount)}
                  </p>
                  <h2 className="mt-1 text-lg font-bold text-foreground">{ui.home.toWatchTitle}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">{ui.home.toWatchSubtitle}</p>
                </div>
                {following.length > 0 ? (
                  <Button type="button" variant="outline" size="sm" onClick={onViewAll}>
                    {ui.home.seeAll}
                  </Button>
                ) : null}
              </div>
              {toWatchPreview.length === 0 ? (
                <EmptyState
                  icon={Tv2}
                  animation="tv"
                  title={ui.home.toWatchEmptyTitle}
                  description={ui.home.toWatchEmptyDescription}
                  action={following.length === 0 ? (
                    <Button type="button" onClick={onBrowse}>
                      <Search aria-hidden="true" />
                      {ui.following.browseAction}
                    </Button>
                  ) : undefined}
                />
              ) : (
                <ul aria-label={ui.home.carouselLabelToWatch} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                  {toWatchPreview.map((anime) => (
                    <li key={anime.id} className="min-w-0">
                      <FollowingCard
                        anime={anime}
                        nowMs={nowMs}
                        layout="grid"
                        onOpenDetails={onOpenDetails}
                        onToggleFavorite={onToggleFavorite}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
