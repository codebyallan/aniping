import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyStateSkeleton } from "@/components/skeletons/EmptyStateSkeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/i18n";

interface UpdatesSkeletonProps {
  label?: string;
  hasUpdate?: boolean;
}

function UpdatesResultSkeleton({ hasUpdate = false }: { hasUpdate?: boolean }) {
  return hasUpdate ? (
    <Skeleton className="h-36 w-full rounded-2xl" />
  ) : (
    <EmptyStateSkeleton />
  );
}

export function UpdatesContentSkeleton({
  label = ui.updates.loadingContext,
  hasUpdate = false,
}: UpdatesSkeletonProps) {
  return (
    <div role="status" aria-label={label} className="space-y-4">
      <Skeleton className="h-44 w-full rounded-2xl" />
      <UpdatesResultSkeleton hasUpdate={hasUpdate} />
    </div>
  );
}

export function UpdatesPageSkeleton({ hasUpdate = false }: { hasUpdate?: boolean }) {
  return (
    <div>
      <PageHeader title={ui.pages.updates.title} subtitle={ui.pages.updates.subtitle} />
      <UpdatesContentSkeleton hasUpdate={hasUpdate} />
    </div>
  );
}
