import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyStateSkeleton } from "@/components/skeletons/EmptyStateSkeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/i18n";

const SKELETON_KEYS = ["s1", "s2", "s3", "s4", "s5", "s6"];

export function SearchResultsSkeleton() {
  return (
    <div role="status" aria-label={ui.search.loading} className="grid gap-4 xl:grid-cols-2">
      {SKELETON_KEYS.map((key) => (
        <Skeleton key={key} className="h-[164px] rounded-2xl" />
      ))}
    </div>
  );
}

export function SearchEmptySkeleton() {
  return (
    <div role="status" aria-label={ui.search.loading}>
      <EmptyStateSkeleton />
    </div>
  );
}

export function SearchPageSkeleton() {
  return (
    <div>
      <PageHeader title={ui.pages.search.title} subtitle={ui.pages.search.subtitle} />
      <Skeleton className="mb-6 h-11 max-w-xl rounded-lg" />
      <SearchEmptySkeleton />
    </div>
  );
}
