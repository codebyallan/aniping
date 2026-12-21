import { PageHeader } from "@/components/layout/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { ui } from "@/i18n/pt-BR";

export function SettingsPage() {
  return (
    <div>
      <PageHeader title={ui.pages.settings.title} subtitle={ui.pages.settings.subtitle} />
      <div role="status" aria-label={ui.common.loading} className="space-y-4">
        <Skeleton className="h-40 w-full rounded-2xl" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </div>
    </div>
  );
}
