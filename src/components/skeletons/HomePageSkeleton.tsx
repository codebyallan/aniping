import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyStateSkeleton } from "@/components/skeletons/EmptyStateSkeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/i18n";

const UPCOMING_SKELETONS = ["u1", "u2", "u3"];
const FOLLOWING_SKELETONS = ["f1", "f2", "f3", "f4", "f5", "f6"];

interface HomeSkeletonProps {
  hasUpcoming?: boolean;
  hasFollowing?: boolean;
}

export function HomeContentSkeleton({
  hasUpcoming = false,
  hasFollowing = false,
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
                    ? "hidden h-[310px] w-[318px] shrink-0 rounded-2xl md:block"
                    : "h-[310px] w-[318px] shrink-0 rounded-2xl"
                }
              />
            ))}
          </div>
        ) : (
          <EmptyStateSkeleton />
        )}
      </section>
      <section role="status" aria-label={ui.home.loadingFollowing} className="space-y-4">
        <Skeleton className="h-6 w-44" />
        {hasFollowing ? (
          <div className="flex gap-4">
            {FOLLOWING_SKELETONS.map((key, index) => (
              <Skeleton
                key={key}
                className={
                  index > 2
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
