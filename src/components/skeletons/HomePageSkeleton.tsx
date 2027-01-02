import { PageHeader } from "@/components/layout/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/i18n";

export function HomeContentSkeleton() {
  return (
    <div className="space-y-7">
      <section
        role="status"
        aria-label={ui.home.loadingUpcoming}
        className="overflow-hidden rounded-3xl border border-white/[0.08] bg-card/40"
      >
        <Skeleton className="h-[200px] w-full rounded-none" />
      </section>
      <section
        role="status"
        aria-label={ui.home.loadingToWatch}
        className="space-y-4"
      >
        <Skeleton className="h-12 w-64" />
        <div className="flex gap-4 overflow-hidden">
          {["t1", "t2", "t3"].map((key) => (
            <Skeleton key={key} className="h-[214px] w-[170px] shrink-0 rounded-2xl" />
          ))}
        </div>
      </section>
    </div>
  );
}

export function HomePageSkeleton() {
  return (
    <div>
      <PageHeader title={ui.pages.home.title} subtitle={ui.pages.home.subtitle} />
      <HomeContentSkeleton />
    </div>
  );
}
