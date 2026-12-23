import { ExternalLink, Trash2, Tv2 } from "lucide-react";
import * as m from "motion/react-m";
import { useMemo } from "react";

import type { EpisodeNotification } from "@/services/repositories/notificationRepository";
import { resolveWatchLink } from "@/services/watchLink";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { primaryTitle } from "@/lib/anime";
import { motionSpring, motionTokens, motionTween } from "@/lib/motion";
import { formatRelativeTime } from "@/lib/relativeTime";
import { ui } from "@/i18n";
import { CoverImage } from "@/components/CoverImage";
import { Button } from "@/components/ui/button";

interface NotificationRowProps {
  notification: EpisodeNotification;
  nowMilliseconds: number;
  preferredPlatforms: readonly string[];
  clearing?: boolean;
  onOpen: (notification: EpisodeNotification) => void;
  onOpenWatchLink: (notification: EpisodeNotification, url: string) => void;
  onRemove: (notification: EpisodeNotification) => void;
}

const ROW_TRANSITION = {
  ...motionTween("fast"),
  layout: motionSpring(),
};

export function NotificationRow({
  notification,
  nowMilliseconds,
  preferredPlatforms,
  clearing = false,
  onOpen,
  onOpenWatchLink,
  onRemove,
}: NotificationRowProps) {
  const reducedMotion = usePrefersReducedMotion();
  const title = primaryTitle(notification.anime);
  const watchLink = resolveWatchLink(notification.anime, preferredPlatforms);
  const episodeLabel = ui.anime.episode(notification.episodeNumber);
  const exitOffset = motionTokens.distancePx.notificationExit;

  const initial = useMemo(
    () => (reducedMotion ? { opacity: 0 } : { opacity: 0, x: exitOffset }),
    [exitOffset, reducedMotion],
  );
  const visible = useMemo(
    () => (reducedMotion ? { opacity: 1 } : { opacity: 1, x: 0 }),
    [reducedMotion],
  );
  const exit = useMemo(() => {
    if (clearing || reducedMotion) {
      return { opacity: 0 };
    }
    return { opacity: 0, x: exitOffset };
  }, [clearing, exitOffset, reducedMotion]);

  return (
    <m.li
      layout={reducedMotion ? false : "position"}
      initial={initial}
      animate={visible}
      exit={exit}
      transition={ROW_TRANSITION}
      className="group flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-card p-3 hover:border-primary/25 hover:bg-white/[0.035]"
    >
      <button
        type="button"
        aria-label={ui.notifications.openDetails(title, notification.episodeNumber)}
        onClick={() => onOpen(notification)}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="relative size-16 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-[#3a2748] to-[#241830]">
          <CoverImage src={notification.anime.coverUrl} fallbackIcon={Tv2} fallbackClassName="size-6" />
        </div>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-foreground">{title}</span>
            {!notification.isRead ? (
              <span
                aria-label={ui.notifications.unread}
                className="size-2 shrink-0 rounded-full bg-primary"
              />
            ) : null}
          </span>
          <span className="mt-1 block text-sm text-muted-foreground">{episodeLabel}</span>
          <time
            dateTime={new Date(notification.notifiedAt * 1000).toISOString()}
            className="mt-1 block text-xs text-muted-foreground/80"
          >
            {formatRelativeTime(notification.notifiedAt, nowMilliseconds)}
          </time>
        </span>
      </button>

      <div className="flex shrink-0 items-center gap-1">
        {watchLink !== null ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={ui.notifications.openWatchLink(title)}
            onClick={() => onOpenWatchLink(notification, watchLink.url)}
          >
            <ExternalLink aria-hidden="true" />
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={ui.notifications.remove(title)}
          onClick={() => onRemove(notification)}
          className="text-muted-foreground hover:text-destructive focus-visible:text-destructive"
        >
          <Trash2 aria-hidden="true" />
        </Button>
      </div>
    </m.li>
  );
}
