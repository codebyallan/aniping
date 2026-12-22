import { useSyncExternalStore } from "react";
import { Bell, House, Search, Settings, Tv2, type LucideIcon } from "lucide-react";

import { getLanguage, subscribeToLanguage, ui } from "@/i18n";
import { cn } from "@/lib/utils";
import type { PageId } from "@/types/navigation";

interface NavItem {
  id: PageId;
  label: string;
  icon: LucideIcon;
}

interface SidebarProps {
  currentPage: PageId;
  onNavigate: (page: PageId) => void;
  unreadCount: number;
}

export function Sidebar({ currentPage, onNavigate, unreadCount }: SidebarProps) {
  useSyncExternalStore(subscribeToLanguage, getLanguage, getLanguage);
  const navItems: readonly NavItem[] = [
    { id: "home", label: ui.nav.home, icon: House },
    { id: "search", label: ui.nav.search, icon: Search },
    { id: "notifications", label: ui.nav.notifications, icon: Bell },
    { id: "settings", label: ui.nav.settings, icon: Settings },
  ];

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-white/[0.06] bg-[#1d1427]/80">
      <div className="flex items-center gap-3 px-5 pt-6 pb-8">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#f78bbb] to-[#d94a8c] text-primary-foreground shadow-[0_10px_28px_-10px_rgba(240,108,168,0.9)]">
          <Tv2 className="size-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] leading-tight font-bold tracking-tight text-foreground">
            {ui.app.name}
          </p>
          <p className="mt-0.5 whitespace-normal text-[11px] leading-tight text-muted-foreground">
            {ui.app.tagline}
          </p>
        </div>
      </div>

      <nav aria-label={ui.nav.ariaLabel} className="flex flex-col gap-1.5 px-3">
        {navItems.map((item) => {
          const active = item.id === currentPage;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => {
                onNavigate(item.id);
              }}
              className={cn(
                "group relative flex h-11 w-full items-center gap-3 rounded-xl px-3.5 text-sm font-medium outline-none transition-all duration-150 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98]",
                active
                  ? "bg-primary/15 text-primary shadow-[inset_0_0_0_1px_rgba(240,108,168,0.28)]"
                  : "text-muted-foreground hover:bg-white/[0.05] hover:text-foreground",
              )}
            >
              <Icon
                className={cn(
                  "size-[18px] shrink-0 transition-colors duration-150",
                  active ? "text-primary" : "text-muted-foreground group-hover:text-foreground",
                )}
                aria-hidden="true"
              />
              <span>{item.label}</span>
              {item.id === "notifications" && unreadCount > 0 ? (
                <span
                  role="status"
                  aria-label={ui.nav.unreadCount(unreadCount)}
                  className="ml-auto min-w-5 rounded-full bg-primary/20 px-1.5 py-0.5 text-center text-[11px] leading-none text-primary"
                >
                  {unreadCount}
                </span>
              ) : null}
              {active ? (
                <span aria-hidden="true" className="absolute right-3 size-1.5 rounded-full bg-primary" />
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="mt-auto px-5 pb-5">
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2.5 text-[11px] text-muted-foreground">
          {ui.sidebar.footer}
        </div>
      </div>
    </aside>
  );
}
