import { useMemo, useState } from "react";
import { Toaster } from "sonner";

import { AnimeDetailsSheet } from "@/components/details/AnimeDetailsSheet";
import { Sidebar } from "@/components/layout/Sidebar";
import { useEpisodeChecker } from "@/hooks/useEpisodeChecker";
import { useFollowing } from "@/hooks/useFollowing";
import { useSettings } from "@/hooks/useSettings";
import { HomePage } from "@/pages/HomePage";
import { SearchPage } from "@/pages/SearchPage";
import { SettingsPage } from "@/pages/SettingsPage";
import type { Anime } from "@/types/domain";
import type { PageId } from "@/types/navigation";

function App() {
  const [page, setPage] = useState<PageId>("home");
  const [selectedAnime, setSelectedAnime] = useState<Anime | null>(null);
  const followingController = useFollowing();
  const settingsController = useSettings();
  useEpisodeChecker({
    onChecked: () => {
      void followingController.refresh();
    },
  });
  const followedIds = useMemo(
    () => new Set(followingController.following.map((anime) => anime.id)),
    [followingController.following],
  );

  // Prefer the freshest stored row (e.g. after saving a manual link); keep the
  // snapshot after unfollowing so the sheet stays open with the unfollowed state.
  const displayedAnime = selectedAnime
    ? (followingController.following.find((anime) => anime.id === selectedAnime.id) ?? selectedAnime)
    : null;

  return (
    <div className="app-backdrop flex h-screen w-screen overflow-hidden text-foreground">
      <Sidebar currentPage={page} onNavigate={setPage} />
      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1320px] px-8 py-8 lg:px-10">
          {page === "home" ? (
            <HomePage
              following={followingController.following}
              loading={followingController.loading}
              error={followingController.error}
              onRetry={() => {
                void followingController.retry();
              }}
              onBrowse={() => {
                setPage("search");
              }}
              onOpenDetails={setSelectedAnime}
            />
          ) : null}
          {page === "search" ? (
            <SearchPage
              followedIds={followedIds}
              onFollow={followingController.follow}
              onUnfollow={followingController.unfollow}
            />
          ) : null}
          {page === "settings" ? (
            <SettingsPage
              controller={settingsController}
              onImported={async () => {
                await Promise.all([settingsController.refresh(), followingController.refresh()]);
              }}
            />
          ) : null}
        </div>
      </main>

      {displayedAnime !== null ? (
        <AnimeDetailsSheet
          anime={displayedAnime}
          isFollowed={followedIds.has(displayedAnime.id)}
          preferredPlatforms={settingsController.settings.preferredPlatforms}
          onClose={() => {
            setSelectedAnime(null);
          }}
          onFollow={followingController.follow}
          onUnfollow={followingController.unfollow}
          onSaveManualLink={followingController.saveManualLink}
        />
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
  );
}

export default App;
