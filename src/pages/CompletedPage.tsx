import { CheckCircle2, RefreshCw, Search, SearchX, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { CompletedCard } from "@/components/completed/CompletedCard";
import { DateRangeFilter } from "@/components/DateRangeFilter";
import { PaginationControls } from "@/components/PaginationControls";
import { PageHeader } from "@/components/layout/PageHeader";
import { CompletedContentSkeleton } from "@/components/skeletons/CompletedPageSkeleton";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ui } from "@/i18n";
import { filterFollowedAnime } from "@/lib/quickSearch";
import { isWithinDateRange, type DateRange } from "@/lib/dateRange";
import type { Anime } from "@/types/domain";

interface CompletedPageProps {
  completed: Anime[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onBrowse: () => void;
  onOpenDetails: (anime: Anime) => void;
  onToggleFavorite: (id: number, isFavorite: boolean) => Promise<void>;
  onRemove: (id: number) => Promise<void>;
}

const COMPLETED_SEARCH_INPUT_ID = "completed-search-input";
const PAGE_SIZE = 12;

export function CompletedPage({
  completed,
  loading,
  error,
  onRetry,
  onBrowse,
  onOpenDetails,
  onToggleFavorite,
  onRemove,
}: CompletedPageProps) {
  const [query, setQuery] = useState("");
  const [dateRange, setDateRange] = useState<DateRange>({ from: "", to: "" });
  const [page, setPage] = useState(1);
  const [pendingIds, setPendingIds] = useState<ReadonlySet<number>>(() => new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const sorted = useMemo(
    () =>
      [...completed].sort(
        (first, second) =>
          (second.completedAt ?? 0) - (first.completedAt ?? 0) ||
          first.titleRomaji.localeCompare(second.titleRomaji),
      ),
    [completed],
  );
  const term = query.trim();
  const visible = useMemo(
    () =>
      filterFollowedAnime(
        sorted.filter((anime) => isWithinDateRange(anime.completedAt ?? 0, dateRange)),
        query,
      ),
    [sorted, query, dateRange],
  );
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visiblePage = visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const handleRemove = useCallback(
    async (id: number): Promise<void> => {
      setPendingIds((previous) => new Set(previous).add(id));
      try {
        await onRemove(id);
      } catch (cause: unknown) {
        console.error("Failed to remove anime from completed", cause);
        toast.error(ui.completed.removeError);
      } finally {
        if (mountedRef.current) {
          setPendingIds((previous) => {
            const next = new Set(previous);
            next.delete(id);
            return next;
          });
        }
      }
    },
    [onRemove],
  );

  return (
    <div>
      <PageHeader title={ui.pages.completed.title} subtitle={ui.pages.completed.subtitle} />

      {loading ? <CompletedContentSkeleton /> : null}

      {!loading && error && completed.length === 0 ? (
        <ErrorState
          title={ui.completed.loadErrorTitle}
          description={ui.completed.loadErrorDescription}
          onRetry={onRetry}
        />
      ) : null}

      {!loading && completed.length > 0 ? (
        <>
          {error ? (
            <div
              role="alert"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-muted-foreground"
            >
              <span>{ui.completed.loadErrorDescription}</span>
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                <RefreshCw aria-hidden="true" />
                {ui.common.retry}
              </Button>
            </div>
          ) : null}

          <form
            role="search"
            className="relative mb-6 max-w-xl"
            onSubmit={(event) => {
              event.preventDefault();
            }}
          >
            <label htmlFor={COMPLETED_SEARCH_INPUT_ID} className="sr-only">
              {ui.completed.searchLabel}
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id={COMPLETED_SEARCH_INPUT_ID}
              type="search"
              value={query}
              onChange={(event) => {
                setPage(1);
                setQuery(event.target.value);
              }}
              placeholder={ui.completed.searchPlaceholder}
              autoComplete="off"
              spellCheck={false}
              maxLength={100}
              className="h-11 pr-11 pl-10 text-[15px] [&::-webkit-search-cancel-button]:hidden"
            />
            {query.length > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={ui.completed.clearSearch}
                onClick={() => {
                  setQuery("");
                }}
                className="absolute top-1/2 right-2 -translate-y-1/2"
              >
                <X aria-hidden="true" />
              </Button>
            ) : null}
          </form>

          <fieldset className="mb-5">
            <legend className="mb-1 text-xs text-muted-foreground">{ui.completed.completedDateRange}</legend>
            <DateRangeFilter
              value={dateRange}
              onChange={(value) => {
                setPage(1);
                setDateRange(value);
              }}
            />
          </fieldset>

          <p
            role="status"
            aria-live="polite"
            className="mb-3 text-xs font-medium text-muted-foreground"
          >
            {ui.completed.count(visible.length)}
          </p>

          {visible.length === 0 ? (
            <EmptyState
              icon={SearchX}
              animation="search"
              title={term.length > 0 ? ui.completed.noResultsTitle : ui.completed.noFilterTitle}
              description={term.length > 0 ? ui.completed.noResultsDescription(term) : ui.completed.noFilterResults}
              action={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    setDateRange({ from: "", to: "" });
                    setPage(1);
                  }}
                >
                  {ui.completed.clearFilters}
                </Button>
              }
            />
          ) : (
            <section aria-label={ui.completed.listLabel}>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {visiblePage.map((anime) => (
                  <CompletedCard
                    key={anime.id}
                    anime={anime}
                    busy={pendingIds.has(anime.id)}
                    onOpenDetails={onOpenDetails}
                    onToggleFavorite={onToggleFavorite}
                    onRemove={handleRemove}
                  />
                ))}
              </div>
            </section>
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

      {!loading && !error && completed.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          animation="tv"
          title={ui.completed.emptyTitle}
          description={ui.completed.emptyDescription}
          action={
            <Button type="button" onClick={onBrowse}>
              <Search aria-hidden="true" />
              {ui.completed.browseAction}
            </Button>
          }
        />
      ) : null}
    </div>
  );
}
