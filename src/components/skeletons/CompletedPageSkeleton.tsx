import { PageHeader } from "@/components/layout/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/i18n";

const SKELETON_KEYS = ["c1", "c2", "c3", "c4", "c5", "c6"];

export function CompletedContentSkeleton() {
  return (
    <div
      role="status"
      aria-label={ui.completed.loading}
      className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
    >
      {SKELETON_KEYS.map((key) => (
        <Skeleton key={key} className="h-[206px] rounded-2xl" />
      ))}
    </div>
  );
}

export function CompletedPageSkeleton() {
  return (
    <div>
      <PageHeader title={ui.pages.completed.title} subtitle={ui.pages.completed.subtitle} />
      <CompletedContentSkeleton />
    </div>
  );
}
