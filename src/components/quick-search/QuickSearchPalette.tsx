import {
  AlertCircle,
  Bell,
  CalendarDays,
  CheckCircle2,
  Compass,
  Download,
  House,
  Loader2,
  RefreshCw,
  Search,
  Settings,
  Tv2,
  WifiOff,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { QuickSearchItem } from "@/components/quick-search/QuickSearchItem";
import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { QUICK_SEARCH_MIN_CHARS, useQuickSearch } from "@/hooks/useQuickSearch";
import { getLanguage, subscribeToLanguage, ui } from "@/i18n";
import { animeFromMetadata, primaryTitle } from "@/lib/anime";
import {
  filterFollowedAnime,
  filterQuickActions,
  type QuickAction,
} from "@/lib/quickSearch";
import type { Anime, AnimeMetadata } from "@/types/domain";
import type { PageId } from "@/types/navigation";

const MAX_IDLE_FOLLOWED_ITEMS = 8;

interface QuickSearchPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus: (event: Event) => void;
  onSuppressFocusRestore: () => void;
  following: readonly Anime[];
  followedIds: ReadonlySet<number>;
  checkingEpisodes: boolean;
  onOpenDetails: (anime: Anime) => void;
  onNavigate: (page: PageId) => void;
  onNavigateToUpdates: () => void;
  onSeeAllResults: (query: string) => void;
  onFollow: (anime: AnimeMetadata) => Promise<void>;
  onCheckNow: () => Promise<void>;
}

/** Global Ctrl+K command palette with local followed search, AniList search, and actions. */
export function QuickSearchPalette({
  open,
  onOpenChange,
  onCloseAutoFocus,
  onSuppressFocusRestore,
  following,
  followedIds,
  checkingEpisodes,
  onOpenDetails,
  onNavigate,
  onNavigateToUpdates,
  onSeeAllResults,
  onFollow,
  onCheckNow,
}: QuickSearchPaletteProps) {
  useSyncExternalStore(subscribeToLanguage, getLanguage, getLanguage);
  const search = useQuickSearch(open);
  const [pendingIds, setPendingIds] = useState<ReadonlySet<number>>(() => new Set());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const { reset } = search;

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        reset();
      }
      onOpenChange(nextOpen);
    },
    [onOpenChange, reset],
  );

  const openAnimeDetails = useCallback(
    (anime: Anime) => {
      onSuppressFocusRestore();
      onOpenDetails(anime);
      handleOpenChange(false);
    },
    [handleOpenChange, onOpenDetails, onSuppressFocusRestore],
  );

  const handleFollow = useCallback(
    (anime: AnimeMetadata) => {
      setPendingIds((previous) => {
        const next = new Set(previous);
        next.add(anime.id);
        return next;
      });
      void onFollow(anime)
        .then(() => {
          toast.success(ui.quickSearch.followedToast(primaryTitle(anime)));
        })
        .catch((cause: unknown) => {
          console.error("Failed to follow anime from quick search", cause);
          toast.error(ui.quickSearch.followError);
        })
        .finally(() => {
          if (mountedRef.current) {
            setPendingIds((previous) => {
              const next = new Set(previous);
              next.delete(anime.id);
              return next;
            });
          }
        });
    },
    [onFollow],
  );

  const matchedFollowed = useMemo(() => {
    const filtered = filterFollowedAnime(following, search.query);
    if (search.trimmedQuery.length === 0) {
      return filtered.slice(0, MAX_IDLE_FOLLOWED_ITEMS);
    }
    return filtered;
  }, [following, search.query, search.trimmedQuery]);

  const actions = useMemo<readonly QuickAction[]>(
    () => [
      {
        id: "action-check-now",
        label: checkingEpisodes
          ? ui.quickSearch.actions.checkingNow
          : ui.quickSearch.actions.checkNow,
        description: ui.quickSearch.actions.checkNowDescription,
        keywords: ["check", "now", "refresh", "sync", "episodes", "verificar", "agora", "atualizar"],
        icon: RefreshCw,
        disabled: checkingEpisodes,
        onSelect: () => {
          void onCheckNow();
          handleOpenChange(false);
        },
      },
      {
        id: "action-home",
        label: ui.quickSearch.actions.goTo(ui.nav.home),
        keywords: ["home", "inicio", "upcoming", "following"],
        icon: House,
        onSelect: () => {
          onNavigate("home");
          handleOpenChange(false);
        },
      },
      {
        id: "action-following",
        label: ui.quickSearch.actions.goTo(ui.nav.following),
        keywords: ["following", "acompanhando", "followed", "anime list"],
        icon: Tv2,
        onSelect: () => {
          onNavigate("following");
          handleOpenChange(false);
        },
      },
      {
        id: "action-schedule",
        label: ui.quickSearch.actions.goTo(ui.nav.schedule),
        keywords: ["schedule", "agenda", "calendar", "calendario", "week", "semana", "episodes", "episodios"],
        icon: CalendarDays,
        onSelect: () => {
          onNavigate("schedule");
          handleOpenChange(false);
        },
      },
      {
        id: "action-search",
        label: ui.quickSearch.actions.goTo(ui.nav.search),
        keywords: ["search", "buscar", "anilist", "find"],
        icon: Search,
        onSelect: () => {
          onNavigate("search");
          handleOpenChange(false);
        },
      },
      {
        id: "action-discover",
        label: ui.quickSearch.actions.goTo(ui.nav.discover),
        keywords: ["discover", "descobrir", "recommendations", "season", "temporada"],
        icon: Compass,
        onSelect: () => {
          onNavigate("discover");
          handleOpenChange(false);
        },
      },
      {
        id: "action-completed",
        label: ui.quickSearch.actions.goTo(ui.nav.completed),
        keywords: ["completed", "concluidos", "finished", "finalizados", "watched", "assistidos"],
        icon: CheckCircle2,
        onSelect: () => {
          onNavigate("completed");
          handleOpenChange(false);
        },
      },
      {
        id: "action-notifications",
        label: ui.quickSearch.actions.goTo(ui.nav.notifications),
        keywords: ["notifications", "notificacoes", "alerts", "avisos"],
        icon: Bell,
        onSelect: () => {
          onNavigate("notifications");
          handleOpenChange(false);
        },
      },
      {
        id: "action-updates",
        label: ui.quickSearch.actions.goTo(ui.pages.updates.title),
        keywords: ["updates", "atualizacoes", "version", "versao"],
        icon: Download,
        onSelect: () => {
          onNavigateToUpdates();
          handleOpenChange(false);
        },
      },
      {
        id: "action-settings",
        label: ui.quickSearch.actions.goTo(ui.nav.settings),
        keywords: ["settings", "configuracoes", "preferences", "backup", "language", "idioma"],
        icon: Settings,
        onSelect: () => {
          onNavigate("settings");
          handleOpenChange(false);
        },
      },
    ],
    [checkingEpisodes, handleOpenChange, onCheckNow, onNavigate, onNavigateToUpdates],
  );

  const matchedActions = useMemo(
    () => filterQuickActions(actions, search.query),
    [actions, search.query],
  );

  const showAniListGroup = search.remoteStatus !== "idle";
  const showSeeAllResults = search.trimmedQuery.length >= QUICK_SEARCH_MIN_CHARS;
  const showFollowedGroup = matchedFollowed.length > 0;
  const showActionsGroup = matchedActions.length > 0;
  const showAllEmpty =
    !showFollowedGroup &&
    !showActionsGroup &&
    search.trimmedQuery.length > 0 &&
    (search.remoteStatus === "too-short" ||
      (search.remoteStatus === "success" && search.remoteResults.length === 0));

  return (
    <CommandDialog
      open={open}
      onOpenChange={handleOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      title={ui.quickSearch.title}
      description={ui.quickSearch.description}
      shouldFilter={false}
    >
      <CommandInput
        value={search.query}
        onValueChange={search.setQuery}
        placeholder={ui.quickSearch.placeholder}
        autoComplete="off"
        spellCheck={false}
        maxLength={100}
      />

      <CommandList>
        {showFollowedGroup ? (
          <CommandGroup heading={ui.quickSearch.groups.followed}>
            {matchedFollowed.map((anime) => (
              <QuickSearchItem
                key={`followed-${String(anime.id)}`}
                value={`followed-${String(anime.id)}`}
                anime={anime}
                isFollowed
                onSelect={() => {
                  openAnimeDetails(anime);
                }}
              />
            ))}
          </CommandGroup>
        ) : null}

        {showFollowedGroup && showAniListGroup ? <CommandSeparator /> : null}

        {showAniListGroup ? (
          <CommandGroup heading={ui.quickSearch.groups.anilist}>
            {search.remoteStatus === "too-short" ? (
              <p className="px-3 py-2 text-xs text-muted-foreground">
                {ui.quickSearch.states.minChars(QUICK_SEARCH_MIN_CHARS)}
              </p>
            ) : null}

            {search.remoteStatus === "offline" ? (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl bg-white/[0.03] px-3 py-2.5 text-xs text-muted-foreground"
              >
                <WifiOff className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <div>
                  <p className="font-medium text-foreground">{ui.quickSearch.states.offlineTitle}</p>
                  <p className="mt-0.5">{ui.quickSearch.states.offlineDescription}</p>
                </div>
              </div>
            ) : null}

            {search.remoteStatus === "loading" ? (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center gap-2 px-3 py-3 text-xs text-muted-foreground"
              >
                <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
                <span>{ui.quickSearch.states.loading}</span>
              </div>
            ) : null}

            {search.remoteStatus === "rate-limit" || search.remoteStatus === "error" ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/20 bg-destructive/[0.06] px-3 py-2.5 text-xs text-muted-foreground"
              >
                <span className="flex items-center gap-2">
                  <AlertCircle className="size-4 shrink-0 text-destructive" aria-hidden="true" />
                  {search.remoteStatus === "rate-limit"
                    ? ui.quickSearch.states.rateLimit
                    : ui.quickSearch.states.error}
                </span>
                <Button type="button" variant="outline" size="sm" onClick={search.retry}>
                  {ui.common.retry}
                </Button>
              </div>
            ) : null}

            {search.remoteStatus === "success" && search.remoteResults.length === 0 ? (
              <p className="px-3 py-3 text-xs text-muted-foreground">
                {ui.quickSearch.states.emptyAniList(search.trimmedQuery)}
              </p>
            ) : null}

            {search.remoteStatus === "success"
              ? search.remoteResults.map((anime) => (
                  <QuickSearchItem
                    key={`anilist-${String(anime.id)}`}
                    value={`anilist-${String(anime.id)}`}
                    anime={anime}
                    isFollowed={followedIds.has(anime.id)}
                    showFollowControl
                    followPending={pendingIds.has(anime.id)}
                    onSelect={() => {
                      openAnimeDetails(animeFromMetadata(anime));
                    }}
                    onFollow={handleFollow}
                  />
                ))
              : null}
            {showSeeAllResults ? (
              <CommandItem
                value="see-all-results"
                onSelect={() => {
                  onSuppressFocusRestore();
                  onSeeAllResults(search.query);
                  handleOpenChange(false);
                }}
              >
                <Search className="text-primary" aria-hidden="true" />
                <span className="truncate font-medium">{ui.quickSearch.seeAllResults}</span>
              </CommandItem>
            ) : null}
          </CommandGroup>
        ) : null}

        {(showFollowedGroup || showAniListGroup) && showActionsGroup ? <CommandSeparator /> : null}

        {showActionsGroup ? (
          <CommandGroup heading={ui.quickSearch.groups.actions}>
            {matchedActions.map((action) => {
              const Icon = action.icon;
              return (
                <CommandItem
                  key={action.id}
                  value={action.id}
                  disabled={action.disabled}
                  onSelect={action.onSelect}
                >
                  <Icon
                    className={
                      action.id === "action-check-now" && checkingEpisodes
                        ? "animate-spin text-primary"
                        : "text-muted-foreground"
                    }
                    aria-hidden="true"
                  />
                  <span className="truncate font-medium">{action.label}</span>
                  {action.shortcut !== undefined ? (
                    <CommandShortcut>{action.shortcut}</CommandShortcut>
                  ) : null}
                </CommandItem>
              );
            })}
          </CommandGroup>
        ) : null}

        {showAllEmpty ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">
            {ui.quickSearch.states.emptyAll(search.trimmedQuery)}
          </p>
        ) : null}
      </CommandList>

      <div className="flex items-center justify-between gap-4 border-t border-white/[0.08] bg-white/[0.02] px-4 py-2 text-[11px] text-muted-foreground">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded border border-white/[0.1] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px]">
              ↑↓
            </kbd>
            {ui.quickSearch.footer.navigate}
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded border border-white/[0.1] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px]">
              ↵
            </kbd>
            {ui.quickSearch.footer.select}
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded border border-white/[0.1] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px]">
              Esc
            </kbd>
            {ui.quickSearch.footer.close}
          </span>
        </div>
        <kbd className="rounded border border-white/[0.1] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px]">
          {ui.quickSearch.shortcutHint}
        </kbd>
      </div>
    </CommandDialog>
  );
}
