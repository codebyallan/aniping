import { Skeleton } from "@/components/ui/skeleton";

interface EmptyStateSkeletonProps {
  action?: boolean;
}

/** Skeleton shaped like EmptyState for pages or sections with no data yet. */
export function EmptyStateSkeleton({ action = false }: EmptyStateSkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-12"
    >
      <Skeleton className="mb-4 size-12 rounded-2xl" />
      <Skeleton className="h-5 w-48 max-w-full" />
      <Skeleton className="mt-2.5 h-4 w-72 max-w-full" />
      <Skeleton className="mt-1.5 h-4 w-56 max-w-full" />
      {action ? <Skeleton className="mt-5 h-10 w-36 rounded-lg" /> : null}
    </div>
  );
}
