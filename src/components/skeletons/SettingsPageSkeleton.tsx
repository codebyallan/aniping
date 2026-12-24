import { PageHeader } from "@/components/layout/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/i18n";

export function SettingsContentSkeleton() {
  return (
    <div role="status" aria-label={ui.common.loading} className="space-y-4">
      <Skeleton className="h-44 w-full rounded-2xl" />
      <Skeleton className="h-40 w-full rounded-2xl" />
      <Skeleton className="h-56 w-full rounded-2xl" />
    </div>
  );
}

export function SettingsPageSkeleton() {
  return (
    <div>
      <PageHeader title={ui.pages.settings.title} subtitle={ui.pages.settings.subtitle} />
      <SettingsContentSkeleton />
    </div>
  );
}
