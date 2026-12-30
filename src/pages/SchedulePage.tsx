import { AlertCircle, CalendarDays, RefreshCw, Search, WifiOff } from "lucide-react";

import { PageHeader } from "@/components/layout/PageHeader";
import { ScheduleDayColumn } from "@/components/schedule/ScheduleDayColumn";
import { ScheduleToolbar } from "@/components/schedule/ScheduleToolbar";
import { UnscheduledSection } from "@/components/schedule/UnscheduledSection";
import { ScheduleContentSkeleton } from "@/components/skeletons/SchedulePageSkeleton";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { Button } from "@/components/ui/button";
import { useSchedule } from "@/hooks/useSchedule";
import { ui } from "@/i18n";
import {
  resolveScheduleNotificationDelay,
  type NotificationSettings,
} from "@/lib/schedule";
import type { Anime } from "@/types/domain";

interface SchedulePageProps {
  following: Anime[];
  followingLoading: boolean;
  followingError: boolean;
  notificationSettings: NotificationSettings;
  onRetryFollowing: () => void;
  onBrowse: () => void;
  onOpenDetails: (anime: Anime) => void;
  now?: () => number;
}

export function SchedulePage({
  following,
  followingLoading,
  followingError,
  notificationSettings,
  onRetryFollowing,
  onBrowse,
  onOpenDetails,
  now,
}: SchedulePageProps) {
  const activeFollowing = following.filter((anime) => anime.completedAt === null);
  const schedule = useSchedule({
    following: activeFollowing,
    enabled: !followingLoading && activeFollowing.length > 0,
    now,
  });

  const hasAnyDelay = schedule.events.some(
    (event) => resolveScheduleNotificationDelay(event.anime, notificationSettings) !== null,
  );

  const showBanner = schedule.usingCache && schedule.errorKind !== null;
  const bannerMessage =
    schedule.errorKind === "offline"
      ? ui.schedule.offlineCached
      : schedule.errorKind === "rate-limit"
        ? ui.schedule.rateLimitCached
        : ui.schedule.staleCached;

  return (
    <div>
      <PageHeader title={ui.pages.schedule.title} subtitle={ui.pages.schedule.subtitle} />

      {followingLoading ? <ScheduleContentSkeleton /> : null}

      {!followingLoading && followingError && activeFollowing.length === 0 ? (
        <ErrorState
          title={ui.schedule.errorTitle}
          description={ui.schedule.errorDescription}
          onRetry={onRetryFollowing}
        />
      ) : null}

      {!followingLoading && !followingError && activeFollowing.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          animation="calendar"
          title={ui.schedule.noFollowingTitle}
          description={ui.schedule.noFollowingDescription}
          action={
            <Button type="button" onClick={onBrowse}>
              <Search aria-hidden="true" />
              {ui.schedule.browseAction}
            </Button>
          }
        />
      ) : null}

      {!followingLoading && activeFollowing.length > 0 ? (
        <>
          <ScheduleToolbar
            weekRange={schedule.weekRange}
            isCurrentWeek={schedule.isCurrentWeek}
            refreshing={schedule.refreshing}
            disableRefresh={schedule.loading}
            onPreviousWeek={schedule.goToPreviousWeek}
            onNextWeek={schedule.goToNextWeek}
            onToday={schedule.goToToday}
            onRefresh={() => {
              void schedule.refresh();
            }}
          />

          {showBanner ? (
            <div
              role="status"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/25 bg-amber-300/[0.08] px-4 py-2.5 text-xs text-foreground"
            >
              <span className="inline-flex items-center gap-2">
                {schedule.errorKind === "offline" ? (
                  <WifiOff className="size-4 shrink-0 text-amber-300" aria-hidden="true" />
                ) : (
                  <AlertCircle className="size-4 shrink-0 text-amber-300" aria-hidden="true" />
                )}
                <span>{bannerMessage}</span>
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void schedule.retry();
                }}
              >
                <RefreshCw aria-hidden="true" />
                {ui.common.retry}
              </Button>
            </div>
          ) : null}

          {schedule.truncated ? (
            <p
              role="status"
              className="mb-4 rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-2 text-xs text-muted-foreground"
            >
              {ui.schedule.truncatedWarning}
            </p>
          ) : null}

          {schedule.loading ? (
            <ScheduleContentSkeleton />
          ) : schedule.error ? (
            schedule.errorKind === "offline" ? (
              <EmptyState
                icon={WifiOff}
                animation="calendar"
                title={ui.schedule.offlineTitle}
                description={ui.schedule.offlineDescription}
                action={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      void schedule.retry();
                    }}
                  >
                    <RefreshCw aria-hidden="true" />
                    {ui.common.retry}
                  </Button>
                }
              />
            ) : (
              <ErrorState
                title={ui.schedule.errorTitle}
                description={
                  schedule.errorKind === "rate-limit"
                    ? ui.schedule.rateLimitError
                    : ui.schedule.errorDescription
                }
                onRetry={() => {
                  void schedule.retry();
                }}
              />
            )
          ) : (
            <>
              {hasAnyDelay ? (
                <p className="mb-3 text-xs text-muted-foreground">{ui.schedule.delayNotice}</p>
              ) : null}

              <div className="@container">
                <div
                  role="region"
                  aria-label={ui.schedule.gridLabel}
                  className="grid grid-cols-1 gap-3 @[900px]:grid-cols-7"
                >
                  {schedule.days.map((day) => (
                    <ScheduleDayColumn
                      key={day.date.toISOString()}
                      day={day}
                      nowMs={schedule.nowMs}
                      notificationSettings={notificationSettings}
                      onOpenDetails={onOpenDetails}
                    />
                  ))}
                </div>
              </div>

              {schedule.events.length === 0 ? (
                <div className="mt-6">
                  <EmptyState
                    icon={CalendarDays}
                    animation="calendar"
                    title={ui.schedule.emptyWeekTitle}
                    description={ui.schedule.emptyWeekDescription}
                  />
                </div>
              ) : null}

              <UnscheduledSection
                animeList={schedule.unscheduled}
                onOpenDetails={onOpenDetails}
              />
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
