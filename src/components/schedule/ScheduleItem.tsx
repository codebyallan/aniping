import { BellOff, CheckCircle2, Clock, Star, Tv2 } from "lucide-react";

import { CoverImage } from "@/components/CoverImage";
import { ui } from "@/i18n";
import { primaryTitle } from "@/lib/anime";
import { formatLocalTime } from "@/lib/datetime";
import {
  isScheduleEventPast,
  resolveScheduleNotificationDelay,
  type NotificationSettings,
} from "@/lib/schedule";
import { cn } from "@/lib/utils";
import type { Anime } from "@/types/domain";
import type { ScheduleEvent } from "@/types/schedule";

interface ScheduleItemProps {
  event: ScheduleEvent;
  nowMs: number;
  notificationSettings: NotificationSettings;
  onOpenDetails: (anime: Anime) => void;
}

/** One scheduled episode entry inside a day column or mobile day list. */
export function ScheduleItem({
  event,
  nowMs,
  notificationSettings,
  onOpenDetails,
}: ScheduleItemProps) {
  const { anime, episodeNumber, airingAt } = event;
  const title = primaryTitle(anime);
  const timeLabel = formatLocalTime(airingAt);
  const isPast = isScheduleEventPast(airingAt, nowMs);
  const isWatched = anime.lastWatchedEpisode >= episodeNumber;
  const delayMinutes = resolveScheduleNotificationDelay(anime, notificationSettings);

  return (
    <button
      type="button"
      data-past={isPast ? "true" : "false"}
      aria-label={ui.schedule.openItem(title, episodeNumber, timeLabel)}
      onClick={() => {
        onOpenDetails(anime);
      }}
      className={cn(
        "group flex w-full min-w-0 flex-row items-start gap-2.5 rounded-xl border border-white/[0.06] bg-background/50 p-2 text-left outline-none transition-colors hover:border-primary/45 hover:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-ring @[900px]:flex-col @[900px]:gap-2",
        isPast && "opacity-65 hover:opacity-90",
      )}
    >
      <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-[#3a2748] to-[#241830] @[900px]:hidden">
        <CoverImage src={anime.coverUrl} fallbackIcon={Tv2} fallbackClassName="size-4" />
      </div>

      <div className="flex w-full min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span
            className={cn(
              "inline-flex items-center gap-1 text-xs font-semibold tabular-nums",
              isPast ? "text-muted-foreground" : "text-primary",
            )}
          >
            <Clock className="size-3 shrink-0" aria-hidden="true" />
            <time dateTime={new Date(airingAt * 1000).toISOString()}>{timeLabel}</time>
          </span>
          <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-foreground/90">
            {ui.schedule.episodeShort(episodeNumber)}
          </span>
        </div>

        <div className="flex min-w-0 items-start gap-2">
          <div className="relative hidden h-12 w-9 shrink-0 overflow-hidden rounded-md bg-gradient-to-br from-[#3a2748] to-[#241830] @[900px]:block">
            <CoverImage src={anime.coverUrl} fallbackIcon={Tv2} fallbackClassName="size-3.5" />
          </div>
          <p className="line-clamp-2 min-w-0 flex-1 text-xs leading-snug font-semibold text-foreground">
            {title}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
          {anime.isFavorite ? (
            <span
              role="img"
              aria-label={ui.schedule.favorite}
              title={ui.schedule.favorite}
              className="inline-flex items-center text-amber-400"
            >
              <Star className="size-3 fill-current" aria-hidden="true" />
            </span>
          ) : null}

          {anime.notificationsMuted ? (
            <span
              role="img"
              aria-label={ui.schedule.muted}
              title={ui.schedule.muted}
              className="inline-flex items-center text-muted-foreground"
            >
              <BellOff className="size-3" aria-hidden="true" />
            </span>
          ) : null}

          {isWatched ? (
            <span
              role="img"
              aria-label={ui.schedule.watched}
              title={ui.schedule.watched}
              className="inline-flex items-center gap-0.5 font-medium text-success"
            >
              <CheckCircle2 className="size-3" aria-hidden="true" />
              <span className="@[900px]:sr-only">{ui.schedule.watched}</span>
            </span>
          ) : null}

          {isPast ? (
            <span className="rounded bg-white/[0.06] px-1 py-0.5 text-[10px] font-medium text-muted-foreground">
              {ui.schedule.pastLabel}
            </span>
          ) : null}

          {delayMinutes !== null ? (
            <span
              title={ui.schedule.delayNote(delayMinutes)}
              aria-label={ui.schedule.delayNote(delayMinutes)}
              className="rounded border border-primary/25 bg-primary/10 px-1 py-0.5 text-[10px] font-medium text-primary/90"
            >
              {ui.schedule.delayBadge(delayMinutes)}
            </span>
          ) : null}
        </div>
      </div>
    </button>
  );
}
