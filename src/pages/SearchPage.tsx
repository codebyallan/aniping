import { PageHeader } from "@/components/layout/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/i18n/pt-BR";

export function SearchPage() {
  return (
    <div>
      <PageHeader title={ui.pages.search.title} subtitle={ui.pages.search.subtitle} />
      <div role="status" aria-label={ui.common.loading} className="space-y-4">
        <Skeleton className="h-10 w-full max-w-xl" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}
