import { useEffect, useState } from "react";

import { CompletedPageSkeleton } from "@/components/skeletons/CompletedPageSkeleton";
import { DiscoverPageSkeleton } from "@/components/skeletons/DiscoverPageSkeleton";
import { NotificationsPageSkeleton } from "@/components/skeletons/NotificationsPageSkeleton";
import { HomePageSkeleton } from "@/components/skeletons/HomePageSkeleton";
import { SchedulePageSkeleton } from "@/components/skeletons/SchedulePageSkeleton";
import { SearchPageSkeleton } from "@/components/skeletons/SearchPageSkeleton";
import { SettingsPageSkeleton } from "@/components/skeletons/SettingsPageSkeleton";
import { UpdatesPageSkeleton } from "@/components/skeletons/UpdatesPageSkeleton";
import { PageHeader } from "@/components/layout/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/i18n";
import type { PageId } from "@/types/navigation";

export const PAGE_SKELETON_DELAY_MS = 150;

interface DelayedPageSkeletonProps {
  page: PageId;
  hasUpcoming?: boolean;
  hasFollowing?: boolean;
  hasNotifications?: boolean;
  hasUpdate?: boolean;
}

/** Delays the Suspense fallback so fast page chunks never flash a skeleton. */
export function DelayedPageSkeleton({
  page,
  hasUpcoming = false,
  hasFollowing = false,
  hasNotifications = false,
  hasUpdate = false,
}: DelayedPageSkeletonProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setVisible(true);
    }, PAGE_SKELETON_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, []);

  if (!visible) {
    return null;
  }

  if (page === "home") {
    return <HomePageSkeleton hasUpcoming={hasUpcoming} hasFollowing={hasFollowing} />;
  }
  if (page === "following") {
    return (
      <div>
        <PageHeader title={ui.pages.following.title} subtitle={ui.pages.following.subtitle} />
        <div role="status" aria-label={ui.following.loading} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {["following-a", "following-b", "following-c"].map((key) => (
            <Skeleton key={key} className="h-[150px] rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }
  if (page === "schedule") {
    return <SchedulePageSkeleton />;
  }
  if (page === "search") {
    return <SearchPageSkeleton />;
  }
  if (page === "discover") {
    return <DiscoverPageSkeleton />;
  }
  if (page === "completed") {
    return <CompletedPageSkeleton />;
  }
  if (page === "notifications") {
    return <NotificationsPageSkeleton hasNotifications={hasNotifications} />;
  }
  if (page === "updates") {
    return <UpdatesPageSkeleton hasUpdate={hasUpdate} />;
  }
  return <SettingsPageSkeleton />;
}
