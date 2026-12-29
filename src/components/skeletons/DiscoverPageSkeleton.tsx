import { PageHeader } from "@/components/layout/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/i18n";

const SKELETON_KEYS = ["d1", "d2", "d3", "d4", "d5", "d6"];

export function DiscoverContentSkeleton({ label = ui.discover.loading }: { label?: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
    >
      {SKELETON_KEYS.map((key) => (
        <Skeleton key={key} className="h-[236px] rounded-2xl" />
      ))}
    </div>
  );
}

export function DiscoverPageSkeleton() {
  return (
    <div>
      <PageHeader title={ui.pages.discover.title} subtitle={ui.pages.discover.subtitle} />
      <DiscoverContentSkeleton />
    </div>
  );
}
