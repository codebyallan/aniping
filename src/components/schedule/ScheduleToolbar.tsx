import { CalendarDays, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ui } from "@/i18n";
import { formatWeekRange } from "@/lib/datetime";
import type { ScheduleWeekRange } from "@/lib/schedule";

interface ScheduleToolbarProps {
  weekRange: ScheduleWeekRange;
  isCurrentWeek: boolean;
  refreshing: boolean;
  disableRefresh?: boolean;
  onPreviousWeek: () => void;
  onNextWeek: () => void;
  onToday: () => void;
  onRefresh: () => void;
}

/** Week navigation and manual refresh toolbar for the Schedule page. */
export function ScheduleToolbar({
  weekRange,
  isCurrentWeek,
  refreshing,
  disableRefresh = false,
  onPreviousWeek,
  onNextWeek,
  onToday,
  onRefresh,
}: ScheduleToolbarProps) {
  const firstDay = weekRange.days[0];
  const lastDay = weekRange.days[weekRange.days.length - 1];
  const rangeLabel = firstDay && lastDay ? formatWeekRange(firstDay, lastDay) : "";

  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <nav
        aria-label={ui.schedule.navigationLabel}
        className="flex flex-wrap items-center gap-2"
      >
        <div className="inline-flex items-center rounded-xl border border-white/[0.08] bg-card p-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={ui.schedule.previousWeek}
            onClick={onPreviousWeek}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <span
            aria-live="polite"
            className="inline-flex min-w-[168px] items-center justify-center gap-1.5 px-3 text-sm font-semibold text-foreground"
          >
            <CalendarDays className="size-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="whitespace-nowrap">{rangeLabel}</span>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={ui.schedule.nextWeek}
            onClick={onNextWeek}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>

        <Button
          type="button"
          variant={isCurrentWeek ? "secondary" : "outline"}
          size="sm"
          disabled={isCurrentWeek}
          onClick={onToday}
        >
          {ui.schedule.todayButton}
        </Button>
      </nav>

      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={refreshing || disableRefresh}
        aria-busy={refreshing}
        onClick={onRefresh}
      >
        <RefreshCw className={refreshing ? "animate-spin" : undefined} aria-hidden="true" />
        <span>{refreshing ? ui.schedule.refreshing : ui.schedule.refresh}</span>
      </Button>
    </div>
  );
}
