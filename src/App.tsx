import * as m from "motion/react-m";
import { lazy, Suspense, useMemo, useState } from "react";
import { Toaster } from "sonner";

import { MotionProvider } from "@/components/MotionProvider";
import { DelayedPageSkeleton } from "@/components/PageSkeleton";
import { PageTransition } from "@/components/PageTransition";
import { Sidebar } from "@/components/layout/Sidebar";
import { WindowTitleBar } from "@/components/layout/WindowTitleBar";
import { GlobalSearchDialog } from "@/components/search/GlobalSearchDialog";
import { QuickSearchPalette } from "@/components/quick-search/QuickSearchPalette";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useEpisodeChecker } from "@/hooks/useEpisodeChecker";
import { useFollowing } from "@/hooks/useFollowing";
import { useNotifications } from "@/hooks/useNotifications";
import { usePauseLoopsWhenHidden } from "@/hooks/usePauseLoopsWhenHidden";
import { useQuickSearchShortcut } from "@/hooks/useQuickSearchShortcut";
import { useSeriesGroups } from "@/hooks/useSeriesGroups";
import { useSettings } from "@/hooks/useSettings";
import { useUpdater } from "@/hooks/useUpdater";
import { useWindowControls } from "@/hooks/useWindowControls";
import { ui } from "@/i18n";
import { getHomeToWatchAnime } from "@/lib/home";
import type { Anime } from "@/types/domain";
import type { PageId } from "@/types/navigation";

const AnimeDetailsSheet = lazy(async () => {
  const module = await import("@/components/details/AnimeDetailsSheet");
  return { default: module.AnimeDetailsSheet };
});
const HomePage = lazy(async () => {
  const module = await import("@/pages/HomePage");
  return { default: module.HomePage };
});
const SchedulePage = lazy(async () => {
  const module = await import("@/pages/SchedulePage");
  return { default: module.SchedulePage };
});
const FollowingPage = lazy(async () => {
  const module = await import("@/pages/FollowingPage");
  return { default: module.FollowingPage };
});
const DiscoverPage = lazy(async () => {
  const module = await import("@/pages/DiscoverPage");
  return { default: module.DiscoverPage };
});
const CompletedPage = lazy(async () => {
  const module = await import("@/pages/CompletedPage");
  return { default: module.CompletedPage };
});
const SettingsPage = lazy(async () => {
  const module = await import("@/pages/SettingsPage");
  return { default: module.SettingsPage };
});
const NotificationsPage = lazy(async () => {
  const module = await import("@/pages/NotificationsPage");
  return { default: module.NotificationsPage };
});
const DismissedRecommendationsPage = lazy(async () => {
  const module = await import("@/pages/DismissedRecommendationsPage");
  return { default: module.DismissedRecommendationsPage };
});
function App() {
  const [page, setPage] = useState<PageId>("home");
  const [updatesNavigationRequest, setUpdatesNavigationRequest] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchInitialQuery, setSearchInitialQuery] = useState("");
  const [selectedAnime, setSelectedAnime] = useState<Anime | null>(null);
  const windowControls = useWindowControls();
  usePauseLoopsWhenHidden();
  const followingController = useFollowing();
  const seriesGroupsController = useSeriesGroups(
    followingController.following,
    followingController.completed,
  );

  function navigateToPage(nextPage: PageId): void {
    if (nextPage === "search") {
      setSearchInitialQuery("");
      setSearchOpen(true);
      return;
    }
    setUpdatesNavigationRequest(0);
    setPage(nextPage);
  }

  function openFullSearch(query: string): void {
    setSearchInitialQuery(query);
    setSearchOpen(true);
  }

  function navigateToUpdates(): void {
    setUpdatesNavigationRequest((request) => request + 1);
    setPage("settings");
  }
  const notificationsController = useNotifications();
  const settingsController = useSettings();
  const settingsReady = !settingsController.loading && !settingsController.error;
  const updaterController = useUpdater({
    autoUpdateEnabled: settingsReady && settingsController.settings.autoUpdate,
    settingsReady,
  });
  const platformSettingsAvailable = settingsReady;
  const preferredPlatforms = platformSettingsAvailable
    ? settingsController.settings.preferredPlatforms
    : [];
  const notificationSettings = useMemo(
    () => ({
      notificationsEnabled: settingsController.settings.notificationsEnabled,
      notifyOnlyFavorites: settingsController.settings.notifyOnlyFavorites,
      notificationDelayMinutes: settingsController.settings.notificationDelayMinutes,
    }),
    [
      settingsController.settings.notificationsEnabled,
      settingsController.settings.notifyOnlyFavorites,
      settingsController.settings.notificationDelayMinutes,
    ],
  );
  const episodeChecker = useEpisodeChecker({
    onChecked: () => {
      void Promise.all([followingController.refresh(), notificationsController.refresh()]);
    },
    onUndoAutoComplete: followingController.undoCompletion,
  });
  const quickSearch = useQuickSearchShortcut({ blocked: selectedAnime !== null });
  const followedIds = useMemo(
    () =>
      new Set(
        [...followingController.following, ...followingController.completed].map(
          (anime) => anime.id,
        ),
      ),
    [followingController.following, followingController.completed],
  );
  const watchedProgressById = useMemo(
    () =>
      new Map(
        [...followingController.following, ...followingController.completed].map((anime) => [
          anime.id,
          anime.lastWatchedEpisode,
        ]),
      ),
    [followingController.following, followingController.completed],
  );
  const hasUpcomingEpisodes = followingController.following.some(
    (anime) => anime.nextEpisodeAiringAt !== null,
  );
  const hasPendingAnime = useMemo(
    () => getHomeToWatchAnime(followingController.following).length > 0,
    [followingController.following],
  );

  // Prefer the freshest stored row (e.g. after saving a manual link); keep the
  // snapshot after unfollowing so the sheet stays open with the unfollowed state.
  const displayedAnime = selectedAnime
    ? ([...followingController.following, ...followingController.completed].find(
        (anime) => anime.id === selectedAnime.id,
      ) ?? selectedAnime)
    : null;

  return (
    <MotionProvider>
      <div className="app-backdrop flex h-screen w-screen flex-col overflow-hidden text-foreground">
        <WindowTitleBar
          title={ui.app.name}
          isMaximized={windowControls.isMaximized}
          onMinimize={windowControls.minimize}
          onToggleMaximize={windowControls.toggleMaximize}
          onClose={windowControls.close}
          onStartDragging={windowControls.startDragging}
          searchOpen={quickSearch.open}
          onOpenSearch={quickSearch.openPalette}
          unreadCount={notificationsController.unreadCount}
          notificationsActive={page === "notifications"}
          onOpenNotifications={() => {
            navigateToPage("notifications");
          }}
        />
        <div className="flex min-h-0 flex-1">
          <Sidebar
            currentPage={page}
            onNavigate={navigateToPage}
            hasUpdate={updaterController.hasUpdate}
            version={updaterController.context?.currentVersion ?? null}
          />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <GlobalSearchDialog
              open={searchOpen}
              onOpenChange={setSearchOpen}
              initialQuery={searchInitialQuery}
              followedIds={followedIds}
              watchedProgressById={watchedProgressById}
              onFollow={followingController.follow}
              onUnfollow={followingController.unfollow}
            />
            <ScrollArea
              className="min-h-0 min-w-0 flex-1"
              renderViewport={(content) => (
                <m.main layoutScroll className="size-full overflow-y-auto">
                  {content}
                </m.main>
              )}
            >
              <div className="mx-auto w-full max-w-[1320px] px-8 py-8 lg:px-10">
                <Suspense
                  fallback={
                    <DelayedPageSkeleton
                      key={page}
                      page={page}
                      hasUpcoming={hasUpcomingEpisodes}
                      hasToWatch={hasPendingAnime}
                      hasNotifications={notificationsController.notifications.length > 0}
                    />
                  }
                >
                  <PageTransition key={page}>
                  {page === "home" ? (
                    <HomePage
                      following={followingController.following}
                      loading={followingController.loading}
                      error={followingController.error}
                      onRetry={() => {
                        void followingController.retry();
                      }}
                      onBrowse={() => navigateToPage("search")}
                      onViewAll={() => {
                        setPage("following");
                      }}
                      onViewSchedule={() => {
                        setPage("schedule");
                      }}
                      onOpenDetails={setSelectedAnime}
                      onToggleFavorite={followingController.setFavorite}
                    />
                  ) : null}
                  {page === "following" ? (
                    <FollowingPage
                      following={followingController.following}
                      completed={followingController.completed}
                      groups={seriesGroupsController.groups}
                      loading={followingController.loading}
                      error={followingController.error}
                      groupsError={seriesGroupsController.error}
                      onRetry={() => {
                        void followingController.retry();
                      }}
                      onRetryGroups={() => {
                        void seriesGroupsController.refresh();
                      }}
                      onBrowse={() => navigateToPage("search")}
                      onOpenDetails={setSelectedAnime}
                      onToggleFavorite={followingController.setFavorite}
                      onSaveGroups={seriesGroupsController.saveGroups}
                    />
                  ) : null}
                  {page === "schedule" ? (
                    <SchedulePage
                      following={followingController.following}
                      followingLoading={followingController.loading}
                      followingError={followingController.error}
                      notificationSettings={notificationSettings}
                      onRetryFollowing={() => {
                        void followingController.retry();
                      }}
                      onBrowse={() => navigateToPage("search")}
                      onOpenDetails={setSelectedAnime}
                    />
                  ) : null}
                  {page === "completed" ? (
                    <CompletedPage
                      completed={followingController.completed}
                      loading={followingController.loading}
                      error={followingController.error}
                      onRetry={() => {
                        void followingController.retry();
                      }}
                      onBrowse={() => navigateToPage("search")}
                      onOpenDetails={setSelectedAnime}
                      onToggleFavorite={followingController.setFavorite}
                      onRemove={followingController.removeFromCompleted}
                    />
                  ) : null}
                  {page === "discover" ? (
                    <DiscoverPage
                      following={followingController.following}
                      completed={followingController.completed}
                      followingLoading={followingController.loading}
                      followingError={followingController.error}
                      onRetryFollowing={followingController.retry}
                      onFollow={followingController.follow}
                      onUnfollow={followingController.unfollow}
                      onOpenDetails={setSelectedAnime}
                      onBrowse={() => navigateToPage("search")}
                    />
                  ) : null}
                  {page === "notifications" ? (
                    <NotificationsPage
                      controller={notificationsController}
                      preferredPlatforms={preferredPlatforms}
                      onOpenDetails={setSelectedAnime}
                    />
                  ) : null}
                  {page === "settings" ? (
                    <SettingsPage
                      controller={settingsController}
                      updatesController={updaterController}
                      updatesNavigationRequest={updatesNavigationRequest}
                      onOpenDismissedRecommendations={() => {
                        setPage("dismissedRecommendations");
                      }}
                      onImported={async () => {
                        await Promise.all([
                          settingsController.refresh(),
                          followingController.refresh(),
                          notificationsController.refresh(),
                        ]);
                      }}
                    />
                  ) : null}
                  {page === "dismissedRecommendations" ? (
                    <DismissedRecommendationsPage
                      onBack={() => {
                        setPage("settings");
                      }}
                    />
                  ) : null}
                  </PageTransition>
                </Suspense>
              </div>
            </ScrollArea>
          </div>
        </div>

        <QuickSearchPalette
          open={quickSearch.open}
          onOpenChange={quickSearch.setOpen}
          onCloseAutoFocus={quickSearch.handleCloseAutoFocus}
          onSuppressFocusRestore={quickSearch.suppressNextFocusRestore}
          following={followingController.following}
          followedIds={followedIds}
          checkingEpisodes={episodeChecker.checking}
          onOpenDetails={setSelectedAnime}
          onNavigate={navigateToPage}
          onNavigateToUpdates={navigateToUpdates}
          onSeeAllResults={openFullSearch}
          onFollow={followingController.follow}
          onCheckNow={episodeChecker.checkNow}
        />

        {displayedAnime !== null ? (
          <Suspense fallback={null}>
            <AnimeDetailsSheet
              anime={displayedAnime}
              isFollowed={followedIds.has(displayedAnime.id)}
              preferredPlatforms={preferredPlatforms}
              platformSettingsAvailable={platformSettingsAvailable}
              onClose={() => {
                setSelectedAnime(null);
              }}
              onFollow={followingController.follow}
              onUnfollow={followingController.unfollow}
              onToggleFavorite={followingController.setFavorite}
              onToggleMuted={followingController.setNotificationsMuted}
              onSetNotificationDelay={followingController.setNotificationDelay}
              onSetLastWatchedEpisode={followingController.setLastWatchedEpisode}
              onSaveManualLink={followingController.saveManualLink}
              onMoveToCompleted={followingController.moveToCompleted}
              onRemoveFromCompleted={followingController.removeFromCompleted}
            />
          </Suspense>
        ) : null}

          <Toaster
            theme="dark"
            position="bottom-right"
            toastOptions={{
              style: {
                background: "#261B30",
                border: "1px solid #3B2C49",
                color: "#F5EFF7",
              },
            }}
          />
      </div>
    </MotionProvider>
  );
}

export default App;
