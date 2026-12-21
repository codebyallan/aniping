import { useMemo, useState } from "react";
import { Toaster } from "sonner";

import { Sidebar } from "@/components/layout/Sidebar";
import { useFollowing } from "@/hooks/useFollowing";
import { HomePage } from "@/pages/HomePage";
import { SearchPage } from "@/pages/SearchPage";
import { SettingsPage } from "@/pages/SettingsPage";
import type { PageId } from "@/types/navigation";

function App() {
  const [page, setPage] = useState<PageId>("home");
  const followingController = useFollowing();
  const followedIds = useMemo(
    () => new Set(followingController.following.map((anime) => anime.id)),
    [followingController.following],
  );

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
            />
          ) : null}
          {page === "search" ? (
            <SearchPage
              followedIds={followedIds}
              onFollow={followingController.follow}
              onUnfollow={followingController.unfollow}
            />
          ) : null}
          {page === "settings" ? <SettingsPage /> : null}
        </div>
      </main>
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
