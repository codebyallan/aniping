import { Bell } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { getLanguage, subscribeToLanguage, ui } from "@/i18n";
import { cn } from "@/lib/utils";

interface NotificationButtonProps {
  unreadCount: number;
  active: boolean;
  onClick: () => void;
  className?: string;
}

export function NotificationButton({
  unreadCount,
  active,
  onClick,
  className,
}: NotificationButtonProps) {
  useSyncExternalStore(subscribeToLanguage, getLanguage, getLanguage);
  const [previousUnreadCount, setPreviousUnreadCount] = useState(unreadCount);
  const [badgePopKey, setBadgePopKey] = useState(0);

  if (previousUnreadCount !== unreadCount) {
    const increased = unreadCount > previousUnreadCount;
    setPreviousUnreadCount(unreadCount);
    if (increased) {
      setBadgePopKey((key) => key + 1);
    }
  }

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={ui.nav.notificationsButtonLabel(unreadCount)}
            aria-current={active ? "page" : undefined}
            onClick={onClick}
            className={cn(
              "relative",
              active && "bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary",
              className,
            )}
          >
            <Bell aria-hidden="true" />
            {unreadCount > 0 ? (
              <span
                key={badgePopKey}
                role="status"
                aria-label={ui.nav.unreadCount(unreadCount)}
                className={cn(
                  "absolute top-1 right-1 min-w-4 rounded-full bg-primary px-1 py-0.5 text-center text-[10px] leading-none font-semibold text-primary-foreground shadow-[0_0_0_2px_#1d1427]",
                  badgePopKey > 0 && "animate-badge-pop",
                )}
              >
                {unreadCount}
              </span>
            ) : null}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{ui.nav.notifications}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
