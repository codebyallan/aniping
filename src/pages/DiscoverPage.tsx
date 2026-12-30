import { Compass, Loader2, RefreshCw, Tv2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { RecommendationCard } from "@/components/discover/RecommendationCard";
import { ThisSeasonTab } from "@/components/discover/ThisSeasonTab";
import { PageHeader } from "@/components/layout/PageHeader";
import { DiscoverContentSkeleton } from "@/components/skeletons/DiscoverPageSkeleton";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDismissedRecommendations } from "@/hooks/useDismissedRecommendations";
import { useRecommendations } from "@/hooks/useRecommendations";
import { useSeasonAnime } from "@/hooks/useSeasonAnime";
import { ui } from "@/i18n";
import { animeFromMetadata, primaryTitle } from "@/lib/anime";
import type { Anime, AnimeMetadata } from "@/types/domain";
import type { RecommendedAnime } from "@/types/recommendations";

type DiscoverTab = "for-you" | "this-season";

interface DiscoverPageProps {
  following: Anime[];
  completed?: Anime[];
  followingLoading: boolean;
  followingError: boolean;
  onRetryFollowing: () => Promise<void>;
  onFollow: (anime: AnimeMetadata) => Promise<void>;
  onUnfollow: (id: number) => Promise<void>;
  onOpenDetails: (anime: Anime) => void;
  onBrowse: () => void;
}

export function DiscoverPage({
  following,
  completed = [],
  followingLoading,
  followingError,
  onRetryFollowing,
  onFollow,
  onUnfollow,
  onOpenDetails,
  onBrowse,
}: DiscoverPageProps) {
  const [activeTab, setActiveTab] = useState<DiscoverTab>("for-you");
  const recommendations = useRecommendations({ following, completed });
  const season = useSeasonAnime({ enabled: activeTab === "this-season" });
  const dismissedController = useDismissedRecommendations();
  const { dismissed, loading: dismissedLoading, dismiss, restore } = dismissedController;
  const [pendingIds, setPendingIds] = useState<ReadonlySet<number>>(() => new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const followedIds = useMemo(
    () => new Set([...following, ...completed].map((anime) => anime.id)),
    [following, completed],
  );
  const hasSources = following.length > 0 || completed.length > 0;
  const dismissedIds = useMemo(
    () => new Set(dismissed.map((item) => item.animeId)),
    [dismissed],
  );
  const visibleRecommendations = useMemo(
    () =>
      recommendations.recommendations.filter(
        (item) => !followedIds.has(item.anime.id) && !dismissedIds.has(item.anime.id),
      ),
    [recommendations.recommendations, followedIds, dismissedIds],
  );

  const setPending = useCallback((id: number, pending: boolean) => {
    setPendingIds((previous) => {
      const next = new Set(previous);
      if (pending) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }, []);

  const handleFollow = useCallback(
    (anime: AnimeMetadata) => {
      const title = primaryTitle(anime);
      setPending(anime.id, true);
      void onFollow(anime)
        .then(() => {
          toast.success(ui.discover.followedToast(title), {
            action: {
              label: ui.common.undo,
              onClick: () => {
                void onUnfollow(anime.id).catch((cause: unknown) => {
                  console.error("Failed to undo follow from discover", cause);
                  toast.error(ui.discover.unfollowError);
                });
              },
            },
          });
        })
        .catch((cause: unknown) => {
          console.error("Failed to follow anime from discover", cause);
          toast.error(ui.discover.followError);
        })
        .finally(() => {
          if (mountedRef.current) {
            setPending(anime.id, false);
          }
        });
    },
    [onFollow, onUnfollow, setPending],
  );

  const handleUnfollow = useCallback(
    (anime: AnimeMetadata) => {
      setPending(anime.id, true);
      void onUnfollow(anime.id)
        .catch((cause: unknown) => {
          console.error("Failed to unfollow anime from discover", cause);
          toast.error(ui.discover.unfollowError);
        })
        .finally(() => {
          if (mountedRef.current) {
            setPending(anime.id, false);
          }
        });
    },
    [onUnfollow, setPending],
  );

  const handleDismiss = useCallback(
    (recommendation: RecommendedAnime) => {
      const { anime } = recommendation;
      void dismiss(anime.id, anime.titleRomaji, anime.titleEnglish)
        .then(() => {
          toast.success(ui.discover.dismissedToast, {
            action: {
              label: ui.common.undo,
              onClick: () => {
                void restore(anime.id).catch((cause: unknown) => {
                  console.error("Failed to undo recommendation dismissal", cause);
                  toast.error(ui.discover.restoreError);
                });
              },
            },
          });
        })
        .catch((cause: unknown) => {
          console.error("Failed to dismiss recommendation", cause);
          toast.error(ui.discover.dismissError);
        });
    },
    [dismiss, restore],
  );

  const showRecommendationsLoading =
    followingLoading ||
    (!followingError && hasSources && (recommendations.loading || dismissedLoading));
  const allDismissed =
    !showRecommendationsLoading &&
    !recommendations.error &&
    recommendations.recommendations.length > 0 &&
    visibleRecommendations.length === 0 &&
    recommendations.recommendations.every((item) => dismissedIds.has(item.anime.id));

  const isSeasonTab = activeTab === "this-season";
  const refreshing = isSeasonTab ? season.refreshing : recommendations.refreshing;
  const refreshDisabled = isSeasonTab
    ? season.loading || season.refreshing
    : followingLoading ||
      !hasSources ||
      recommendations.loading ||
      recommendations.refreshing;
  const refreshLabel = isSeasonTab
    ? season.refreshing
      ? ui.discover.season.refreshing
      : ui.discover.season.refresh
    : recommendations.refreshing
      ? ui.discover.refreshing
      : ui.discover.refresh;

  return (
    <div>
      <PageHeader
        title={ui.pages.discover.title}
        subtitle={isSeasonTab ? ui.discover.season.subtitle : ui.pages.discover.subtitle}
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={refreshDisabled}
            aria-busy={refreshing}
            onClick={() => {
              if (isSeasonTab) {
                void season.refresh();
              } else {
                void recommendations.refresh();
              }
            }}
            className="focus-visible:ring-2"
          >
            {refreshing ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw aria-hidden="true" />
            )}
            {refreshLabel}
          </Button>
        }
      />

      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          if (value === "for-you" || value === "this-season") {
            setActiveTab(value);
          }
        }}
      >
        <TabsList aria-label={ui.discover.tabs.ariaLabel}>
          <TabsTrigger value="for-you">{ui.discover.tabs.forYou}</TabsTrigger>
          <TabsTrigger value="this-season">{ui.discover.tabs.thisSeason}</TabsTrigger>
        </TabsList>

        <TabsContent value="for-you">
          {showRecommendationsLoading ? <DiscoverContentSkeleton /> : null}

          {!followingLoading && followingError ? (
            <ErrorState
              title={ui.discover.followingErrorTitle}
              description={ui.discover.followingErrorDescription}
              onRetry={() => {
                void onRetryFollowing();
              }}
            />
          ) : null}

          {!showRecommendationsLoading && !followingError && !hasSources ? (
            <EmptyState
              icon={Compass}
              animation="search"
              title={ui.discover.noFollowingTitle}
              description={ui.discover.noFollowingDescription}
              action={
                <Button type="button" size="sm" onClick={onBrowse}>
                  {ui.discover.browseAction}
                </Button>
              }
            />
          ) : null}

          {!showRecommendationsLoading && !followingError && hasSources ? (
            <>
              {dismissedController.error ? (
                <div
                  role="alert"
                  className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-muted-foreground"
                >
                  <span>{ui.settings.dismissed.loadError}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      void dismissedController.retry();
                    }}
                  >
                    {ui.common.retry}
                  </Button>
                </div>
              ) : null}

              {recommendations.usingCache ? (
                <p
                  role="status"
                  className="mb-4 rounded-xl border border-primary/20 bg-primary/[0.06] px-4 py-3 text-sm text-muted-foreground"
                >
                  {ui.discover.cachedNotice}
                </p>
              ) : null}

              {recommendations.error && visibleRecommendations.length === 0 ? (
                <ErrorState
                  title={ui.discover.errorTitle}
                  description={ui.discover.errorDescription}
                  onRetry={() => {
                    void recommendations.retry();
                  }}
                />
              ) : null}

              {!recommendations.error && visibleRecommendations.length === 0 && allDismissed ? (
                <EmptyState
                  icon={Compass}
                  animation="search"
                  title={ui.discover.allDismissedTitle}
                  description={ui.discover.allDismissedDescription}
                />
              ) : null}

              {!recommendations.error && visibleRecommendations.length === 0 && !allDismissed ? (
                <EmptyState
                  icon={Tv2}
                  animation="tv"
                  title={ui.discover.emptyTitle}
                  description={ui.discover.emptyDescription}
                />
              ) : null}

              {visibleRecommendations.length > 0 ? (
                <section aria-label={ui.discover.listLabel}>
                  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {visibleRecommendations.map((recommendation) => (
                      <RecommendationCard
                        key={recommendation.anime.id}
                        recommendation={recommendation}
                        isFollowed={followedIds.has(recommendation.anime.id)}
                        busy={pendingIds.has(recommendation.anime.id)}
                        onFollow={handleFollow}
                        onUnfollow={handleUnfollow}
                        onDismiss={handleDismiss}
                        onOpenDetails={(anime) => {
                          onOpenDetails(animeFromMetadata(anime));
                        }}
                      />
                    ))}
                  </div>
                </section>
              ) : null}
            </>
          ) : null}
        </TabsContent>

        <TabsContent value="this-season">
          <ThisSeasonTab
            controller={season}
            followedIds={followedIds}
            pendingIds={pendingIds}
            onFollow={handleFollow}
            onUnfollow={handleUnfollow}
            onOpenDetails={onOpenDetails}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
