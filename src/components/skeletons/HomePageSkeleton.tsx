import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyStateSkeleton } from "@/components/skeletons/EmptyStateSkeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/i18n";

const UPCOMING_SKELETONS = ["u1", "u2", "u3"];
const TO_WATCH_SKELETONS = ["t1", "t2", "t3", "t4", "t5"];

interface HomeSkeletonProps {
  hasUpcoming?: boolean;
  hasToWatch?: boolean;
}

export function HomeContentSkeleton({
  hasUpcoming = false,
  hasToWatch = false,
}: HomeSkeletonProps) {
  return (
    <div className="space-y-10">
      <section role="status" aria-label={ui.home.loadingUpcoming} className="space-y-4">
        <Skeleton className="h-6 w-56" />
        {hasUpcoming ? (
          <div className="flex gap-4">
            {UPCOMING_SKELETONS.map((key, index) => (
              <Skeleton
                key={key}
                className={
                  index > 0
                    ? "hidden h-[332px] w-[318px] shrink-0 rounded-2xl md:block"
                    : "h-[332px] w-[318px] shrink-0 rounded-2xl"
                }
              />
            ))}
          </div>
        ) : (
          <EmptyStateSkeleton />
        )}
      </section>
      <section role="status" aria-label={ui.home.loadingToWatch} className="space-y-4">
        <Skeleton className="h-6 w-44" />
        {hasToWatch ? (
          <div className="flex gap-4">
            {TO_WATCH_SKELETONS.map((key, index) => (
              <Skeleton
                key={key}
                className={
                  index > 1
                    ? "hidden h-[320px] w-[176px] shrink-0 rounded-2xl lg:block"
                    : "h-[320px] w-[176px] shrink-0 rounded-2xl"
                }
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
