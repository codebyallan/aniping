import { useCallback, useEffect, useId, useState, useSyncExternalStore } from "react";
import {
  Bell,
  CalendarDays,
  CheckCircle2,
  Compass,
  House,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Tv2,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { getLanguage, subscribeToLanguage, ui } from "@/i18n";
import { cn } from "@/lib/utils";
import type { PageId } from "@/types/navigation";

const SIDEBAR_COLLAPSED_KEY = "aniping:sidebar-collapsed";

function readCollapsedState(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
  } catch {
    return false;
  }
}

function writeCollapsedState(collapsed: boolean): void {
  try {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed));
  } catch {
    // Ignore storage errors (disabled or quota-exceeded localStorage).
  }
}

interface NavItem {
  id: PageId;
  label: string;
  icon: LucideIcon;
}

interface SidebarProps {
  currentPage: PageId;
  onNavigate: (page: PageId) => void;
  onOpenQuickSearch: () => void;
  unreadCount: number;
  hasUpdate?: boolean;
  version?: string | null;
}

export function Sidebar({
  currentPage,
  onNavigate,
  onOpenQuickSearch,
  unreadCount,
  hasUpdate = false,
  version = null,
}: SidebarProps) {
  useSyncExternalStore(subscribeToLanguage, getLanguage, getLanguage);
  const navId = useId();
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsedState);
  const [previousUnreadCount, setPreviousUnreadCount] = useState(unreadCount);
  const [badgePopKey, setBadgePopKey] = useState(0);

  if (previousUnreadCount !== unreadCount) {
    const increased = unreadCount > previousUnreadCount;
    setPreviousUnreadCount(unreadCount);
    if (increased) {
      setBadgePopKey((key) => key + 1);
    }
  }

  const toggleCollapsed = useCallback(() => {
    setCollapsed((previous) => {
      const next = !previous;
      writeCollapsedState(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        !event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== "b"
      ) {
        return;
      }
      if (event.target instanceof HTMLElement && event.target.isContentEditable) {
        return;
      }
      event.preventDefault();
      toggleCollapsed();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [toggleCollapsed]);

  const navItems: readonly NavItem[] = [
    { id: "home", label: ui.nav.home, icon: House },
    { id: "following", label: ui.nav.following, icon: Tv2 },
    { id: "schedule", label: ui.nav.schedule, icon: CalendarDays },
    { id: "search", label: ui.nav.search, icon: Search },
    { id: "discover", label: ui.nav.discover, icon: Compass },
    { id: "completed", label: ui.nav.completed, icon: CheckCircle2 },
    { id: "notifications", label: ui.nav.notifications, icon: Bell },
  ];

  const toggleLabel = collapsed ? ui.sidebar.expand : ui.sidebar.collapse;
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <TooltipProvider>
      <aside
        data-state={collapsed ? "collapsed" : "expanded"}
        className={cn(
          "motion-sidebar flex shrink-0 flex-col overflow-x-hidden border-r border-white/[0.06] bg-[#1d1427]/80 motion-reduce:transition-none",
          collapsed ? "w-[72px]" : "w-60",
        )}
      >
        <div className="flex h-24 shrink-0 items-start gap-3 overflow-hidden px-4 pt-6">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={toggleLabel}
                aria-expanded={!collapsed}
                aria-controls={navId}
                onClick={toggleCollapsed}
                className="motion-control motion-press group relative flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none"
              >
                <img
                  src="/app-icon.svg"
                  alt=""
                  aria-hidden="true"
                  className="motion-opacity absolute inset-0 size-10 group-hover:opacity-0 group-focus-visible:opacity-0 motion-reduce:transition-none"
                />
                <span
                  aria-hidden="true"
                  className="motion-opacity absolute inset-0 rounded-xl bg-gradient-to-br from-[#f78bbb] to-[#d94a8c] opacity-0 shadow-[0_10px_28px_-10px_rgba(240,108,168,0.9)] group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
                />
                <ToggleIcon
                  aria-hidden="true"
                  className="motion-opacity relative size-5 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none"
                />
              </button>
            </TooltipTrigger>
            <TooltipContent side={collapsed ? "right" : "bottom"}>{toggleLabel}</TooltipContent>
          </Tooltip>
          <div
            aria-hidden={collapsed || undefined}
            className={cn(
              "motion-opacity flex min-h-10 w-[155px] shrink-0 flex-col justify-center motion-reduce:transition-none",
              collapsed ? "pointer-events-none opacity-0" : "opacity-100",
            )}
          >
            <p className="truncate text-[15px] leading-tight font-bold tracking-tight text-foreground">
              {ui.app.name}
            </p>
            <p className="mt-0.5 whitespace-normal text-[11px] leading-tight text-muted-foreground">
              {ui.app.tagline}
            </p>
          </div>
        </div>

        <div className="mb-3 px-3">
          <Tooltip disabled={!collapsed}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={
                  collapsed
                    ? ui.sidebar.quickSearchTooltip
                    : `${ui.sidebar.quickSearch} (${ui.sidebar.quickSearchShortcut})`
                }
                aria-keyshortcuts="Control+K"
                onClick={onOpenQuickSearch}
                className={cn(
                  "motion-control motion-press flex h-10 w-full items-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-sm text-muted-foreground outline-none hover:border-primary/40 hover:bg-white/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                  collapsed ? "justify-center px-0" : "gap-2.5 px-3",
                )}
              >
                <Search className="size-4 shrink-0" aria-hidden="true" />
                <span className={cn(collapsed ? "sr-only" : "truncate text-xs font-medium")}>
                  {ui.sidebar.quickSearch}
                </span>
                {collapsed ? null : (
                  <kbd className="ml-auto shrink-0 rounded-md border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
                    {ui.sidebar.quickSearchShortcut}
                  </kbd>
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">{ui.sidebar.quickSearchTooltip}</TooltipContent>
          </Tooltip>
        </div>

        <nav id={navId} aria-label={ui.nav.ariaLabel} className="flex flex-col gap-1.5 px-3">
          {navItems.map((item) => {
            const active = item.id === currentPage;
            const showUpdateBadge = item.id === "settings" && hasUpdate;
            const Icon = item.icon;
            return (
              <Tooltip key={item.id} disabled={!collapsed}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-current={active ? "page" : undefined}
                    aria-label={showUpdateBadge ? ui.nav.settingsUpdateAvailable : undefined}
                    onClick={() => {
                      onNavigate(item.id);
                    }}
                    className={cn(
                      "motion-control motion-press group relative flex h-11 w-full items-center rounded-xl text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      collapsed ? "justify-center px-0" : "gap-3 px-3.5",
                      active
                        ? "bg-primary/15 text-primary shadow-[inset_0_0_0_1px_rgba(240,108,168,0.28)]"
                        : "text-muted-foreground hover:bg-white/[0.05] hover:text-foreground",
                    )}
                  >
                    <Icon
                      className={cn(
                        "size-[18px] shrink-0",
                        active ? "text-primary" : "text-muted-foreground group-hover:text-foreground",
                      )}
                      aria-hidden="true"
                    />
                    <span className={cn(collapsed ? "sr-only" : "truncate")}>{item.label}</span>
                    {item.id === "notifications" && unreadCount > 0 ? (
                      <span
                        key={badgePopKey}
                        role="status"
                        aria-label={ui.nav.unreadCount(unreadCount)}
                        className={cn(
                          "rounded-full text-center leading-none",
                          badgePopKey > 0 && "animate-badge-pop",
                          collapsed
                            ? "absolute top-1.5 right-1.5 min-w-4 bg-primary px-1 py-0.5 text-[10px] font-semibold text-primary-foreground shadow-[0_0_0_2px_#1d1427]"
                            : "ml-auto min-w-5 bg-primary/20 px-1.5 py-0.5 text-[11px] text-primary",
                        )}
                      >
                        {unreadCount}
                      </span>
                    ) : null}
                    {showUpdateBadge ? (
                      <span
                        role="status"
                        aria-label={ui.nav.updateAvailable}
                        className={cn(
                          "shrink-0 rounded-full bg-primary shadow-[0_0_10px_rgba(240,108,168,0.8)]",
                          collapsed
                            ? "absolute top-1.5 right-1.5 size-2"
                            : "ml-auto size-2",
                        )}
                      />
                    ) : null}
                    {active && !collapsed && !showUpdateBadge ? (
                      <span aria-hidden="true" className="absolute right-3 size-1.5 rounded-full bg-primary" />
                    ) : null}
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">{item.label}</TooltipContent>
              </Tooltip>
            );
          })}
        </nav>

        <div
          className={cn(
            "mt-auto flex shrink-0 items-center gap-2 pb-5",
            collapsed ? "justify-center px-3" : "px-3",
          )}
        >
          <div
            aria-hidden={collapsed || undefined}
            className={cn(
              "motion-opacity min-w-0 flex-1 overflow-hidden motion-reduce:transition-none",
              collapsed ? "pointer-events-none opacity-0" : "opacity-100",
            )}
          >
            <div className="truncate whitespace-nowrap rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2.5 text-[11px] text-muted-foreground">
              {ui.sidebar.footer(version)}
            </div>
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={hasUpdate ? ui.nav.settingsUpdateAvailable : ui.nav.settings}
                aria-current={currentPage === "settings" ? "page" : undefined}
                onClick={() => {
                  onNavigate("settings");
                }}
                className={cn(
                  "relative",
                  currentPage === "settings" && "bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary",
                )}
              >
                <Settings aria-hidden="true" />
                {hasUpdate ? (
                  <span
                    role="status"
                    aria-label={ui.nav.updateAvailable}
                    className="absolute top-1 right-1 size-2 rounded-full bg-primary shadow-[0_0_10px_rgba(240,108,168,0.8)]"
                  />
                ) : null}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">{ui.nav.settings}</TooltipContent>
          </Tooltip>
        </div>
      </aside>
    </TooltipProvider>
  );
}
