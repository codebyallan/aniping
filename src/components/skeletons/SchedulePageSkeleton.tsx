import { PageHeader } from "@/components/layout/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/i18n";

const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export function ScheduleContentSkeleton() {
  return (
    <div
      role="status"
      aria-label={ui.schedule.loading}
      className="@container"
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-9 w-64 rounded-xl" />
        <Skeleton className="h-9 w-36 rounded-xl" />
      </div>
      <div className="grid grid-cols-1 gap-3 @[900px]:grid-cols-7">
        {DAY_KEYS.map((key) => (
          <Skeleton key={key} className="h-64 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

export function SchedulePageSkeleton() {
  return (
    <div>
      <PageHeader title={ui.pages.schedule.title} subtitle={ui.pages.schedule.subtitle} />
      <ScheduleContentSkeleton />
    </div>
  );
}
