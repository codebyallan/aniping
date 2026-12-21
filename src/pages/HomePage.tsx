import { PageHeader } from "@/components/layout/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/i18n/pt-BR";

export function HomePage() {
  return (
    <div>
      <PageHeader title={ui.pages.home.title} subtitle={ui.pages.home.subtitle} />
      <div role="status" aria-label={ui.home.loadingUpcoming} className="space-y-4">
        <Skeleton className="h-6 w-48" />
        <div className="flex gap-4">
          <Skeleton className="h-64 w-80 rounded-2xl" />
          <Skeleton className="hidden h-64 w-80 rounded-2xl md:block" />
        </div>
      </div>
    </div>
  );
}
