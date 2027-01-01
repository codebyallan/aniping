import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Bell, SearchX, Trash2 } from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { NotificationRow } from "@/components/notifications/NotificationRow";
import { DateRangeFilter } from "@/components/DateRangeFilter";
import { PaginationControls } from "@/components/PaginationControls";
import { EmptyState, ErrorState } from "@/components/StateMessage";
import { PageHeader } from "@/components/layout/PageHeader";
import { NotificationsContentSkeleton } from "@/components/skeletons/NotificationsPageSkeleton";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useNow } from "@/hooks/useNow";
import type { NotificationsController } from "@/hooks/useNotifications";
import { ui } from "@/i18n";
import { motionTokens, motionTween } from "@/lib/motion";
import { isWithinDateRange, type DateRange } from "@/lib/dateRange";
import { openExternalUrl } from "@/services/native";
import type { Anime } from "@/types/domain";
import type { EpisodeNotification } from "@/services/repositories/notificationRepository";

const EMPTY_STATE_TRANSITION = motionTween("base");
const EMPTY_STATE_INITIAL = { opacity: 0 };
const EMPTY_STATE_VISIBLE = { opacity: 1 };
const CLEAR_FALLBACK_MS = motionTokens.durationMs.slow * 2;
const PAGE_SIZE = 12;

interface NotificationsPageProps {
  controller: NotificationsController;
  preferredPlatforms: readonly string[];
  onOpenDetails: (anime: Anime) => void;
}

export function NotificationsPage({
  controller,
  preferredPlatforms,
  onOpenDetails,
}: NotificationsPageProps) {
  const nowMilliseconds = useNow();
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearComplete, setClearComplete] = useState(false);
  const [dateRange, setDateRange] = useState<DateRange>({ from: "", to: "" });
  const [page, setPage] = useState(1);
  const filteredNotifications = useMemo(
    () =>
      controller.notifications.filter((notification) =>
        isWithinDateRange(notification.notifiedAt, dateRange),
      ),
    [controller.notifications, dateRange],
  );
  const pageCount = Math.max(1, Math.ceil(filteredNotifications.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibleNotifications = filteredNotifications.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  useEffect(() => {
    if (!clearing || !clearComplete) {
      return;
    }
    const fallback = window.setTimeout(() => {
      setClearing(false);
      setClearComplete(false);
    }, CLEAR_FALLBACK_MS);
    return () => {
      window.clearTimeout(fallback);
    };
  }, [clearComplete, clearing]);

  function finishClear(): void {
    setClearing(false);
    setClearComplete(false);
  }

  async function openDetails(notification: EpisodeNotification): Promise<void> {
    onOpenDetails(notification.anime);
    try {
      await controller.markRead(notification.animeId, notification.episodeNumber);
    } catch (cause: unknown) {
      console.error("Failed to mark episode notification as read", cause);
      toast.error(ui.notifications.actionError);
    }
  }

  async function openWatchLink(notification: EpisodeNotification, url: string): Promise<void> {
    try {
      await Promise.all([
        controller.markRead(notification.animeId, notification.episodeNumber),
        openExternalUrl(url),
      ]);
    } catch (cause: unknown) {
      console.error("Failed to open episode notification watch link", cause);
      toast.error(ui.notifications.actionError);
    }
  }

  async function restoreNotification(notification: EpisodeNotification): Promise<void> {
    try {
      await controller.restore(notification.animeId, notification.episodeNumber);
    } catch (cause: unknown) {
      console.error("Failed to undo notification removal", cause);
      toast.error(ui.notifications.actionError);
    }
  }

  async function removeNotification(notification: EpisodeNotification): Promise<void> {
    try {
      await controller.hide(notification.animeId, notification.episodeNumber);
      toast.success(ui.notifications.hiddenToast, {
        action: {
          label: ui.common.undo,
          onClick: () => {
            void restoreNotification(notification);
          },
        },
      });
    } catch (cause: unknown) {
      console.error("Failed to remove episode notification from the list", cause);
      toast.error(ui.notifications.actionError);
    }
  }

  async function clearNotifications(): Promise<void> {
    setConfirmClearAll(false);
    setClearing(true);
    setClearComplete(false);
    try {
      await controller.clearAll();
      setClearComplete(true);
      toast.success(ui.notifications.clearSuccess);
    } catch (cause: unknown) {
      console.error("Failed to clear episode notifications", cause);
      setClearing(false);
      toast.error(ui.notifications.actionError);
    }
  }

  function handleExitComplete(): void {
    if (clearing && clearComplete) {
      finishClear();
    }
  }

  return (
    <div>
      <PageHeader
        title={ui.pages.notifications.title}
        subtitle={ui.pages.notifications.subtitle}
        actions={
          controller.notifications.length > 0 && !controller.loading && !controller.error ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmClearAll(true)}
              className="focus-visible:ring-2"
            >
              <Trash2 aria-hidden="true" />
              {ui.notifications.clearAll}
            </Button>
          ) : null
        }
      />

      {controller.loading ? (
        <NotificationsContentSkeleton hasNotifications={controller.notifications.length > 0} />
      ) : null}

      {!controller.loading && controller.error ? (
        <ErrorState
          title={ui.notifications.loadErrorTitle}
          description={ui.notifications.loadErrorDescription}
          onRetry={() => {
            void controller.retry();
          }}
        />
      ) : null}

      {!controller.loading && !controller.error && controller.notifications.length === 0 && !clearing ? (
        <m.div initial={EMPTY_STATE_INITIAL} animate={EMPTY_STATE_VISIBLE} transition={EMPTY_STATE_TRANSITION}>
          <EmptyState
            icon={Bell}
            animation="bell"
            title={ui.notifications.emptyTitle}
            description={ui.notifications.emptyDescription}
          />
        </m.div>
      ) : null}

      {!controller.loading && !controller.error && controller.notifications.length > 0 ? (
        <fieldset className="mb-5">
          <legend className="mb-1 text-xs text-muted-foreground">{ui.notifications.receivedDateRange}</legend>
          <DateRangeFilter
            value={dateRange}
            onChange={(value) => {
              setPage(1);
              setDateRange(value);
            }}
          />
        </fieldset>
      ) : null}

      {!controller.loading && !controller.error && controller.notifications.length > 0 && filteredNotifications.length === 0 ? (
        <EmptyState
          icon={SearchX}
          animation="search"
          title={ui.notifications.noDateResults}
          description={ui.notifications.noDateResultsDescription}
        />
      ) : null}

      {!controller.loading && !controller.error && filteredNotifications.length > 0 ? (
        <ul aria-label={ui.notifications.listLabel} className="relative space-y-2">
          <AnimatePresence
            initial={false}
            mode="popLayout"
            onExitComplete={handleExitComplete}
          >
            {visibleNotifications.map((notification) => (
              <NotificationRow
                key={`${String(notification.animeId)}:${String(notification.episodeNumber)}`}
                notification={notification}
                nowMilliseconds={nowMilliseconds}
                preferredPlatforms={preferredPlatforms}
                clearing={clearing}
                onOpen={(item) => {
                  void openDetails(item);
                }}
                onOpenWatchLink={(item, url) => {
                  void openWatchLink(item, url);
                }}
                onRemove={(item) => {
                  void removeNotification(item);
                }}
              />
            ))}
          </AnimatePresence>
        </ul>
      ) : null}
      {!controller.loading && !controller.error ? (
        <PaginationControls
          page={currentPage}
          pageSize={PAGE_SIZE}
          totalItems={filteredNotifications.length}
          onPageChange={setPage}
        />
      ) : null}

      <DialogPrimitive.Root open={confirmClearAll} onOpenChange={setConfirmClearAll}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[70] bg-black/70" />
          <DialogPrimitive.Content className="fixed top-1/2 left-1/2 z-[71] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/10 bg-[#261b30] shadow-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ScrollArea
              className="overflow-hidden rounded-[inherit]"
              viewportClassName="max-h-[calc(100vh-2rem)]"
              contentClassName="p-6"
            >
              <DialogPrimitive.Title className="text-lg font-semibold text-foreground">
                {ui.notifications.clearAllTitle}
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {ui.notifications.clearAllDescription}
              </DialogPrimitive.Description>
              <div className="mt-6 flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmClearAll(false)}
                >
                  {ui.common.cancel}
                </Button>
                <Button type="button" variant="destructive" onClick={() => void clearNotifications()}>
                  {ui.notifications.confirmClearAll}
                </Button>
              </div>
            </ScrollArea>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </div>
  );
}
