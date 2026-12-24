import { PageHeader } from "@/components/layout/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/i18n";

export function UpdatesPageSkeleton() {
  return (
    <div>
      <PageHeader title={ui.pages.updates.title} subtitle={ui.pages.updates.subtitle} />
      <div role="status" aria-label={ui.updates.loadingContext} className="space-y-4">
        <Skeleton className="h-44 w-full rounded-2xl" />
        <Skeleton className="h-36 w-full rounded-2xl" />
      </div>
    </div>
  );
}
