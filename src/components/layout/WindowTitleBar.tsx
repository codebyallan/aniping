import { Copy, Minus, Square, X } from "lucide-react";
import { useSyncExternalStore, type MouseEvent as ReactMouseEvent } from "react";

import { NotificationButton } from "@/components/layout/NotificationButton";
import { SearchTrigger } from "@/components/search/SearchTrigger";
import { Button } from "@/components/ui/button";
import { getLanguage, subscribeToLanguage, ui } from "@/i18n";

interface WindowTitleBarProps {
  title: string;
  isMaximized: boolean;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
  onStartDragging: () => void;
  searchOpen: boolean;
  onOpenSearch: () => void;
  unreadCount: number;
  notificationsActive: boolean;
  onOpenNotifications: () => void;
}

export function WindowTitleBar({
  title,
  isMaximized,
  onMinimize,
  onToggleMaximize,
  onClose,
  onStartDragging,
  searchOpen,
  onOpenSearch,
  unreadCount,
  notificationsActive,
  onOpenNotifications,
}: WindowTitleBarProps) {
  useSyncExternalStore(subscribeToLanguage, getLanguage, getLanguage);
  const MaximizeIcon = isMaximized ? Copy : Square;

  function handleDragMouseDown(event: ReactMouseEvent<HTMLDivElement>): void {
    if (event.button !== 0) {
      return;
    }
    if (event.detail === 2) {
      onToggleMaximize();
      return;
    }
    onStartDragging();
  }

  return (
    <header className="relative z-[60] grid h-9 shrink-0 grid-cols-[minmax(0,1fr)_minmax(0,440px)_minmax(0,1fr)] items-center border-b border-border/80 bg-background/95">
      <div className="flex h-full min-w-0 items-center gap-2.5 px-3">
        <img src="/app-icon.svg" alt="" className="size-6 rounded-md" />
        <span className="truncate text-xs font-semibold tracking-wide text-foreground">{title}</span>
        <div
          aria-hidden="true"
          className="h-full min-w-0 flex-1 cursor-default"
          onMouseDown={handleDragMouseDown}
        />
      </div>

      <SearchTrigger
        open={searchOpen}
        onOpen={onOpenSearch}
        className="mx-auto max-w-[440px]"
      />

      <div className="flex h-full min-w-0 items-stretch">
        <div
          aria-hidden="true"
          className="h-full min-w-0 flex-1 cursor-default"
          onMouseDown={handleDragMouseDown}
        />
        <NotificationButton
          unreadCount={unreadCount}
          active={notificationsActive}
          onClick={onOpenNotifications}
          className="h-full w-11 rounded-none focus-visible:ring-inset"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={ui.windowControls.minimize}
          onClick={onMinimize}
          className="h-full w-11 rounded-none text-muted-foreground hover:bg-muted/80 hover:text-foreground focus-visible:ring-inset active:bg-secondary"
        >
          <Minus className="size-4" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={isMaximized ? ui.windowControls.restore : ui.windowControls.maximize}
          onClick={onToggleMaximize}
          className="h-full w-11 rounded-none text-muted-foreground hover:bg-muted/80 hover:text-foreground focus-visible:ring-inset active:bg-secondary"
        >
          <MaximizeIcon className="size-3.5" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={ui.windowControls.close}
          onClick={onClose}
          className="h-full w-12 rounded-none text-muted-foreground hover:bg-destructive/20 hover:text-destructive focus-visible:ring-inset active:bg-destructive/30"
        >
          <X className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </header>
  );
}
