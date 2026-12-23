import { Loader2, Search, SearchX, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/layout/PageHeader";
import { EnterReveal } from "@/components/Reveal";
import { SearchResultCard } from "@/components/search/SearchResultCard";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAnimeSearch } from "@/hooks/useAnimeSearch";
import { ui } from "@/i18n";
import type { AnimeMetadata } from "@/types/domain";

interface SearchPageProps {
  followedIds: ReadonlySet<number>;
  onFollow: (anime: AnimeMetadata) => Promise<void>;
  onUnfollow: (id: number) => Promise<void>;
}

const SEARCH_INPUT_ID = "anime-search-input";
const SKELETON_KEYS = ["s1", "s2", "s3", "s4", "s5", "s6"];

export function SearchPage({ followedIds, onFollow, onUnfollow }: SearchPageProps) {
  const search = useAnimeSearch();
  const [pendingIds, setPendingIds] = useState<ReadonlySet<number>>(() => new Set());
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
            search.setQuery(event.target.value);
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
              search.setQuery("");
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

      {showLoading ? (
        <div role="status" aria-label={ui.search.loading} className="grid gap-4 xl:grid-cols-2">
          {SKELETON_KEYS.map((key) => (
            <Skeleton key={key} className="h-[164px] rounded-2xl" />
          ))}
        </div>
      ) : null}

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
          <p role="status" aria-live="polite" className="mb-3 text-xs font-medium text-muted-foreground">
            {ui.search.resultsCount(search.results.length)}
          </p>

          <div className="grid gap-4 xl:grid-cols-2">
            {search.results.map((anime, index) => (
              <EnterReveal key={anime.id} index={index} className="min-w-0">
                <SearchResultCard
                  anime={anime}
                  isFollowed={followedIds.has(anime.id)}
                  busy={pendingIds.has(anime.id)}
                  onFollow={handleFollow}
                  onUnfollow={handleUnfollow}
                />
              </EnterReveal>
            ))}
          </div>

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
