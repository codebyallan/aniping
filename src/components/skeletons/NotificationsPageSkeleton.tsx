import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyStateSkeleton } from "@/components/skeletons/EmptyStateSkeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/i18n";

interface NotificationsSkeletonProps {
  hasNotifications?: boolean;
}

export function NotificationsListSkeleton() {
  return (
    <div role="status" aria-label={ui.notifications.loading} className="space-y-3">
      <Skeleton className="h-20 rounded-2xl bg-white/[0.04]" />
      <Skeleton className="h-20 rounded-2xl bg-white/[0.04]" />
    </div>
  );
}

export function NotificationsEmptySkeleton() {
  return (
    <div role="status" aria-label={ui.notifications.loading}>
      <EmptyStateSkeleton />
    </div>
  );
}

export function NotificationsContentSkeleton({
  hasNotifications = false,
}: NotificationsSkeletonProps) {
  return hasNotifications ? <NotificationsListSkeleton /> : <NotificationsEmptySkeleton />;
}

export function NotificationsPageSkeleton({
  hasNotifications = false,
}: NotificationsSkeletonProps) {
  return (
    <div>
      <PageHeader title={ui.pages.notifications.title} subtitle={ui.pages.notifications.subtitle} />
      <NotificationsContentSkeleton hasNotifications={hasNotifications} />
    </div>
  );
}
