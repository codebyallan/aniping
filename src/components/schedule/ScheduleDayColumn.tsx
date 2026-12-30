import { ScheduleItem } from "@/components/schedule/ScheduleItem";
import { ui } from "@/i18n";
import { formatDayMonth, formatWeekday } from "@/lib/datetime";
import type { NotificationSettings } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import type { Anime } from "@/types/domain";
import type { ScheduleDay } from "@/types/schedule";

interface ScheduleDayColumnProps {
  day: ScheduleDay;
  nowMs: number;
  notificationSettings: NotificationSettings;
  onOpenDetails: (anime: Anime) => void;
}

/** One weekday column (desktop) or day section (narrow windows). */
export function ScheduleDayColumn({
  day,
  nowMs,
  notificationSettings,
  onOpenDetails,
}: ScheduleDayColumnProps) {
  const shortName = formatWeekday(day.date, "short");
  const longName = formatWeekday(day.date, "long");
  const dateLabel = formatDayMonth(day.date);

  return (
    <section
      aria-label={ui.schedule.daySummary(longName, day.events.length)}
      aria-current={day.isToday ? "date" : undefined}
      data-today={day.isToday ? "true" : "false"}
      className={cn(
        "flex min-w-0 flex-col rounded-2xl border p-2.5",
        day.isToday
          ? "border-primary/50 bg-primary/[0.06] shadow-[0_0_0_1px_rgba(240,108,168,0.18)]"
          : "border-white/[0.06] bg-card",
      )}
    >
      <header className="mb-2.5 flex items-center justify-between gap-2 border-b border-white/[0.06] pb-2 @[900px]:flex-col @[900px]:items-start @[900px]:gap-0.5">
        <div className="flex min-w-0 items-baseline gap-1.5 @[900px]:w-full @[900px]:justify-between">
          <h2
            className={cn(
              "truncate text-sm font-semibold capitalize",
              day.isToday ? "text-primary" : "text-foreground",
            )}
          >
            <span className="@[900px]:hidden">{longName}</span>
            <span className="hidden @[900px]:inline">{shortName}</span>
          </h2>
          {day.isToday ? (
            <span className="shrink-0 rounded-full bg-primary/20 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
              {ui.schedule.today}
            </span>
          ) : null}
        </div>
        <p className="shrink-0 text-xs text-muted-foreground">{dateLabel}</p>
      </header>

      {day.events.length === 0 ? (
        <p className="py-3 text-center text-xs text-muted-foreground/80 @[900px]:py-6">
          {ui.schedule.dayEmpty}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {day.events.map((event) => (
            <li key={`${String(event.anime.id)}:${String(event.episodeNumber)}`}>
              <ScheduleItem
                event={event}
                nowMs={nowMs}
                notificationSettings={notificationSettings}
                onOpenDetails={onOpenDetails}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
