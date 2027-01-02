import { Loader2, Search, SearchX, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/layout/PageHeader";
import { SearchResultsSkeleton } from "@/components/skeletons/SearchPageSkeleton";
import { SearchResultCard } from "@/components/search/SearchResultCard";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAnimeSearch } from "@/hooks/useAnimeSearch";
import { ui } from "@/i18n";
import type { AnimeMetadata } from "@/types/domain";

interface SearchPageProps {
  initialQuery?: string;
  followedIds: ReadonlySet<number>;
  watchedProgressById: ReadonlyMap<number, number>;
  onFollow: (anime: AnimeMetadata) => Promise<void>;
  onUnfollow: (id: number) => Promise<void>;
}

const SEARCH_INPUT_ID = "anime-search-input";

export function SearchPage({
  initialQuery = "",
  followedIds,
  watchedProgressById,
  onFollow,
  onUnfollow,
}: SearchPageProps) {
  const search = useAnimeSearch(initialQuery);
  const [pendingIds, setPendingIds] = useState<ReadonlySet<number>>(() => new Set());
  const [selectedYear, setSelectedYear] = useState("all");
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const setPending = useCallback((id: number, pending: boolean) => {
    setPendingIds((previous) => {
      const next = new Set(previous);
      if (pending) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }, []);

  function setSearchQuery(value: string): void {
    setSelectedYear("all");
    search.setQuery(value);
  }

  const handleFollow = useCallback(
    (anime: AnimeMetadata) => {
      setPending(anime.id, true);
      void onFollow(anime)
        .catch((cause: unknown) => {
          console.error("Failed to follow anime", cause);
          toast.error(ui.search.followError);
        })
        .finally(() => {
          if (mountedRef.current) {
            setPending(anime.id, false);
          }
        });
    },
    [onFollow, setPending],
  );

  const handleUnfollow = useCallback(
    (anime: AnimeMetadata) => {
      setPending(anime.id, true);
      void onUnfollow(anime.id)
        .catch((cause: unknown) => {
          console.error("Failed to unfollow anime", cause);
          toast.error(ui.search.unfollowError);
        })
        .finally(() => {
          if (mountedRef.current) {
            setPending(anime.id, false);
          }
        });
    },
    [onUnfollow, setPending],
  );

  const term = search.query.trim();
  const years = useMemo(
    () =>
      [...new Set(search.results.flatMap((anime) => (anime.seasonYear === null ? [] : [anime.seasonYear])))]
        .sort((first, second) => second - first),
    [search.results],
  );
  const visibleResults = useMemo(
    () =>
      selectedYear === "all"
        ? search.results
        : search.results.filter((anime) => anime.seasonYear === Number(selectedYear)),
    [search.results, selectedYear],
  );
  const hasResults = search.results.length > 0;
  // Between a keystroke and the debounced request the stored term is still the old one.
  const showLoading = term.length > 0 && (search.loading || search.searchedTerm !== term);
  const settled = term.length > 0 && !showLoading;

  return (
    <div>
      <PageHeader title={ui.pages.search.title} subtitle={ui.pages.search.subtitle} />

      <form
        role="search"
        className="relative mb-6 max-w-xl"
        onSubmit={(event) => {
          event.preventDefault();
        }}
      >
        <label htmlFor={SEARCH_INPUT_ID} className="sr-only">
          {ui.search.inputLabel}
        </label>
        <Search
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          id={SEARCH_INPUT_ID}
          type="search"
          value={search.query}
          onChange={(event) => {
            setSearchQuery(event.target.value);
          }}
          placeholder={ui.search.placeholder}
          autoComplete="off"
          spellCheck={false}
          maxLength={100}
          className="h-11 pr-11 pl-10 text-[15px] [&::-webkit-search-cancel-button]:hidden"
        />
        {search.query.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={ui.search.clear}
            onClick={() => {
              setSearchQuery("");
            }}
            className="absolute top-1/2 right-2 -translate-y-1/2"
          >
            <X aria-hidden="true" />
          </Button>
        ) : null}
      </form>

      {term.length === 0 ? (
        <EmptyState
          icon={Search}
          animation="search"
          title={ui.search.idleTitle}
          description={ui.search.idleDescription}
        />
      ) : null}

      {showLoading ? <SearchResultsSkeleton /> : null}

      {settled && search.error && !hasResults ? (
        <ErrorState
          title={ui.search.errorTitle}
          description={ui.search.errorDescription}
          onRetry={search.retry}
        />
      ) : null}

      {settled && !search.error && !hasResults ? (
        <EmptyState
          icon={SearchX}
          animation="search"
          title={ui.search.noResultsTitle}
          description={ui.search.noResultsDescription(search.searchedTerm)}
        />
      ) : null}

      {settled && hasResults ? (
        <section aria-label={ui.search.resultsLabel}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <p role="status" aria-live="polite" className="text-xs font-medium text-muted-foreground">
              {ui.search.resultsCount(visibleResults.length)}
            </p>
            <div className="flex items-center gap-2">
              <label htmlFor="search-release-year" className="text-xs text-muted-foreground">
                {ui.search.yearFilterLabel}
              </label>
              <Select value={selectedYear} onValueChange={setSelectedYear}>
                <SelectTrigger id="search-release-year" className="h-9 w-36 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{ui.search.anyYear}</SelectItem>
                  {years.map((year) => (
                    <SelectItem key={year} value={String(year)}>
                      {year}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {visibleResults.length === 0 ? (
            <p role="status" className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-6 text-center text-sm text-muted-foreground">
              {ui.search.noYearResults}
            </p>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              {visibleResults.map((anime) => (
              <SearchResultCard
                key={anime.id}
                anime={anime}
                isFollowed={followedIds.has(anime.id)}
                hasWatchedProgress={(watchedProgressById.get(anime.id) ?? 0) > 0}
                busy={pendingIds.has(anime.id)}
                onFollow={handleFollow}
                onUnfollow={handleUnfollow}
              />
              ))}
            </div>
          )}

          {search.loadMoreError ? (
            <div
              role="alert"
              className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-muted-foreground"
            >
              <span>{ui.search.errorDescription}</span>
              <Button type="button" variant="outline" size="sm" onClick={search.retry}>
                {ui.common.retry}
              </Button>
            </div>
          ) : null}

          {search.hasNextPage ? (
            <div className="mt-6 flex justify-center">
              <Button
                type="button"
                variant="outline"
                disabled={search.loadingMore}
                aria-busy={search.loadingMore}
                onClick={() => {
                  void search.loadMore();
                }}
              >
                {search.loadingMore ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : null}
                {search.loadingMore ? ui.search.loadingMore : ui.search.loadMore}
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
