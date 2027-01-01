import { ArrowLeft, RotateCcw, SearchX } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { DateRangeFilter } from "@/components/DateRangeFilter";
import { PaginationControls } from "@/components/PaginationControls";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDismissedRecommendations } from "@/hooks/useDismissedRecommendations";
import { ui } from "@/i18n";
import { isWithinDateRange, type DateRange } from "@/lib/dateRange";

const PAGE_SIZE = 12;

interface DismissedRecommendationsPageProps {
  onBack: () => void;
}

export function DismissedRecommendationsPage({ onBack }: DismissedRecommendationsPageProps) {
  const controller = useDismissedRecommendations();
  const [dateRange, setDateRange] = useState<DateRange>({ from: "", to: "" });
  const [page, setPage] = useState(1);
  const [restoringId, setRestoringId] = useState<number | null>(null);
  const visible = useMemo(
    () => controller.dismissed.filter((item) => isWithinDateRange(item.dismissedAt, dateRange)),
    [controller.dismissed, dateRange],
  );
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageItems = visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  async function restore(animeId: number): Promise<void> {
    setRestoringId(animeId);
    try {
      await controller.restore(animeId);
    } catch (cause: unknown) {
      console.error("Failed to restore dismissed recommendation", cause);
      toast.error(ui.settings.dismissed.restoreError);
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <div>
      <PageHeader
        title={ui.settings.dismissed.pageTitle}
        subtitle={ui.settings.dismissed.pageDescription}
        actions={
          <Button type="button" variant="outline" onClick={onBack}>
            <ArrowLeft aria-hidden="true" />
            {ui.settings.dismissed.backToSettings}
          </Button>
        }
      />

      {controller.loading ? (
        <div role="status" aria-label={ui.settings.dismissed.loading} className="space-y-2">
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
        </div>
      ) : null}
      {!controller.loading && controller.error ? (
        <ErrorState
          title={ui.settings.dismissed.loadError}
          description={ui.settings.dismissed.loadErrorDescription}
          onRetry={() => {
            void controller.retry();
          }}
        />
      ) : null}
      {!controller.loading && !controller.error && controller.dismissed.length === 0 ? (
        <p className="text-sm text-muted-foreground">{ui.settings.dismissed.empty}</p>
      ) : null}
      {!controller.loading && !controller.error && controller.dismissed.length > 0 ? (
        <>
          <fieldset className="mb-5">
            <legend className="mb-1 text-xs text-muted-foreground">{ui.settings.dismissed.dateRange}</legend>
            <DateRangeFilter
              value={dateRange}
              onChange={(value) => {
                setPage(1);
                setDateRange(value);
              }}
            />
          </fieldset>
          {visible.length === 0 ? (
            <EmptyState
              icon={SearchX}
              animation="search"
              title={ui.settings.dismissed.noDateResultsTitle}
              description={ui.settings.dismissed.noDateResultsDescription}
            />
          ) : (
            <ul aria-label={ui.settings.dismissed.listLabel} className="space-y-2">
              {pageItems.map((item) => {
                const title = item.titleEnglish ?? item.titleRomaji;
                const secondary =
                  item.titleEnglish !== null && item.titleEnglish !== item.titleRomaji
                    ? item.titleRomaji
                    : null;
                return (
                  <li
                    key={item.animeId}
                    className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">{title}</span>
                      {secondary !== null ? (
                        <span className="block truncate text-xs text-muted-foreground">{secondary}</span>
                      ) : null}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={ui.settings.dismissed.restore(title)}
                      disabled={restoringId === item.animeId}
                      aria-busy={restoringId === item.animeId}
                      onClick={() => {
                        void restore(item.animeId);
                      }}
                    >
                      <RotateCcw aria-hidden="true" />
                      {ui.settings.dismissed.restoreAction}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
          {visible.length > 0 ? (
            <PaginationControls
              page={currentPage}
              pageSize={PAGE_SIZE}
              totalItems={visible.length}
              onPageChange={setPage}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}
