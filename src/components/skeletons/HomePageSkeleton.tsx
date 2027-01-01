import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyStateSkeleton } from "@/components/skeletons/EmptyStateSkeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/i18n";

const UPCOMING_SKELETONS = ["u1", "u2"];
const TO_WATCH_SKELETONS = ["t1", "t2"];

interface HomeSkeletonProps {
  hasUpcoming?: boolean;
  hasToWatch?: boolean;
}

export function HomeContentSkeleton({
  hasUpcoming = false,
  hasToWatch = false,
}: HomeSkeletonProps) {
  return (
    <div className="grid items-start gap-5 lg:grid-cols-12">
      <section
        role="status"
        aria-label={ui.home.loadingUpcoming}
        className="space-y-4 rounded-3xl border border-white/[0.08] bg-card/40 p-4 sm:p-5 lg:col-span-7"
      >
        <Skeleton className="h-16 w-56" />
        {hasUpcoming ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {UPCOMING_SKELETONS.map((key) => (
              <Skeleton
                key={key}
                className="h-[332px] w-full rounded-2xl"
              />
            ))}
          </div>
        ) : (
          <EmptyStateSkeleton />
        )}
      </section>
      <section
        role="status"
        aria-label={ui.home.loadingToWatch}
        className="space-y-4 rounded-3xl border border-white/[0.08] bg-card/40 p-4 sm:p-5 lg:col-span-5"
      >
        <Skeleton className="h-16 w-44" />
        {hasToWatch ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            {TO_WATCH_SKELETONS.map((key) => (
              <Skeleton
                key={key}
                className="h-[320px] w-full rounded-2xl"
              />
            ))}
          </div>
        ) : (
          <EmptyStateSkeleton action />
        )}
      </section>
    </div>
  );
}

export function HomePageSkeleton(props: HomeSkeletonProps) {
  return (
    <div>
      <PageHeader title={ui.pages.home.title} subtitle={ui.pages.home.subtitle} />
      <HomeContentSkeleton {...props} />
    </div>
  );
}
