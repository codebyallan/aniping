import { AlertTriangle, Check, CheckCircle2, Clock, Plus, RotateCcw, Star, Tv2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ManualLinkEditor } from "@/components/details/ManualLinkEditor";
import { WatchAction } from "@/components/details/WatchAction";
import { WatchProgressEditor } from "@/components/details/WatchProgressEditor";
import { CoverImage } from "@/components/CoverImage";
import { FavoriteButton } from "@/components/FavoriteButton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useNow } from "@/hooks/useNow";
import { ui } from "@/i18n";
import { primaryTitle, secondaryTitle, statusBadgeVariant } from "@/lib/anime";
import { countdownValue } from "@/lib/countdown";
import { formatAiringDate } from "@/lib/datetime";
import { getCountdown } from "@/services/countdown";
import { latestAiredEpisode } from "@/services/episodes";
import { airedEpisodeLimit } from "@/services/watchProgress";
import {
  NOTIFICATION_DELAY_OPTIONS,
  notificationDelayMinutesSchema,
  type Anime,
  type ManualWatchLink,
  type NotificationDelayMinutes,
} from "@/types/domain";

interface AnimeDetailsSheetProps {
  anime: Anime;
  isFollowed: boolean;
  preferredPlatforms: readonly string[];
  platformSettingsAvailable: boolean;
  onClose: () => void;
  onFollow: (anime: Anime) => Promise<void>;
  onUnfollow: (id: number) => Promise<void>;
  onToggleFavorite: (id: number, isFavorite: boolean) => Promise<void>;
  onToggleMuted: (id: number, notificationsMuted: boolean) => Promise<void>;
  onSetNotificationDelay: (id: number, delayMinutes: NotificationDelayMinutes | null) => Promise<void>;
  onSetLastWatchedEpisode: (id: number, episode: number) => Promise<void>;
  onSaveManualLink: (id: number, link: ManualWatchLink | null) => Promise<void>;
  onMoveToCompleted: (id: number, markAllWatched: boolean) => Promise<void>;
  onRemoveFromCompleted: (id: number) => Promise<void>;
}

/** Right-side details sheet: metadata, countdown, watch action, follow toggle and manual link. */
export function AnimeDetailsSheet({
  anime,
  isFollowed,
  preferredPlatforms,
  platformSettingsAvailable,
  onClose,
  onFollow,
  onUnfollow,
  onToggleFavorite,
  onToggleMuted,
  onSetNotificationDelay,
  onSetLastWatchedEpisode,
  onSaveManualLink,
  onMoveToCompleted,
  onRemoveFromCompleted,
}: AnimeDetailsSheetProps) {
  const nowMs = useNow();
  const [followBusy, setFollowBusy] = useState(false);
  const [muteBusy, setMuteBusy] = useState(false);
  const [delayBusy, setDelayBusy] = useState(false);
  const [confirmUnfollow, setConfirmUnfollow] = useState(false);
  const [completeBusy, setCompleteBusy] = useState(false);
  const [confirmComplete, setConfirmComplete] = useState(false);

  const title = primaryTitle(anime);
  const secondary = secondaryTitle(anime);
  const latest = latestAiredEpisode(anime);
  const countdown = anime.nextEpisodeAiringAt !== null ? getCountdown(anime.nextEpisodeAiringAt, nowMs) : null;

  const meta: string[] = [];
  if (anime.seasonYear !== null) {
    meta.push(String(anime.seasonYear));
  }
  if (anime.format !== null) {
    meta.push(ui.anime.format[anime.format]);
  }
  if (anime.totalEpisodes !== null) {
    meta.push(ui.anime.episodeCount(anime.totalEpisodes));
  }
  if (anime.durationMinutes !== null) {
    meta.push(ui.anime.duration(anime.durationMinutes));
  }

  const nativeTitle =
    anime.titleNative !== null && anime.titleNative !== title && anime.titleNative !== secondary
      ? anime.titleNative
      : null;

  const followLabel = isFollowed ? ui.details.unfollowAction(title) : ui.details.followAction(title);
  const hasWatchedProgress = anime.lastWatchedEpisode > 0;
  const isCompleted = anime.completedAt !== null;
  const completionTarget = airedEpisodeLimit(anime) ?? anime.totalEpisodes;
  const hasUnwatchedEpisodes =
    isFollowed &&
    !isCompleted &&
    completionTarget !== null &&
    completionTarget > anime.lastWatchedEpisode;

  async function performFollowToggle(): Promise<void> {
    setFollowBusy(true);
    try {
      if (isFollowed) {
        await onUnfollow(anime.id);
      } else {
        await onFollow(anime);
      }
    } catch (cause: unknown) {
      console.error("Failed to update follow state", cause);
      toast.error(isFollowed ? ui.details.unfollowError : ui.details.followError);
    } finally {
      setFollowBusy(false);
    }
  }

  function handleToggleFollow(): void {
    if (isFollowed && hasWatchedProgress && !confirmUnfollow) {
      setConfirmUnfollow(true);
      return;
    }
    setConfirmUnfollow(false);
    void performFollowToggle();
  }

  async function handleToggleMuted(nextMuted: boolean): Promise<void> {
    setMuteBusy(true);
    try {
      await onToggleMuted(anime.id, nextMuted);
    } catch (cause: unknown) {
      console.error("Failed to update notification mute state", cause);
      toast.error(ui.details.muteNotificationsError);
    } finally {
      setMuteBusy(false);
    }
  }

  async function performMoveToCompleted(markAllWatched: boolean): Promise<void> {
    setConfirmComplete(false);
    setCompleteBusy(true);
    try {
      await onMoveToCompleted(anime.id, markAllWatched);
    } catch (cause: unknown) {
      console.error("Failed to move anime to completed", cause);
      toast.error(ui.details.completionError);
    } finally {
      setCompleteBusy(false);
    }
  }

  function handleMoveToCompleted(): void {
    if (hasUnwatchedEpisodes) {
      setConfirmComplete(true);
      return;
    }
    void performMoveToCompleted(false);
  }

  async function handleRemoveFromCompleted(): Promise<void> {
    setCompleteBusy(true);
    try {
      await onRemoveFromCompleted(anime.id);
    } catch (cause: unknown) {
      console.error("Failed to remove anime from completed", cause);
      toast.error(ui.details.completionError);
    } finally {
      setCompleteBusy(false);
    }
  }

  async function handleNotificationDelay(value: string): Promise<void> {
    let nextDelay: NotificationDelayMinutes | null = null;
    if (value !== "default") {
      const parsed = notificationDelayMinutesSchema.safeParse(Number(value));
      if (!parsed.success) {
        return;
      }
      nextDelay = parsed.data;
    }
    setDelayBusy(true);
    try {
      await onSetNotificationDelay(anime.id, nextDelay);
    } catch (cause: unknown) {
      console.error("Failed to update notification delay", cause);
      toast.error(ui.details.notificationDelayError);
    } finally {
      setDelayBusy(false);
    }
  }

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <SheetContent className="p-0">
        {isFollowed ? (
          <FavoriteButton
            title={title}
            isFavorite={anime.isFavorite}
            className="absolute top-4 right-[60px] z-10 size-9"
            onToggle={(nextFavorite) => onToggleFavorite(anime.id, nextFavorite)}
          />
        ) : null}
        <ScrollArea className="min-h-0 flex-1">
          <div className="relative h-40 w-full shrink-0 overflow-hidden bg-gradient-to-br from-[#3a2748] to-[#241830]">
            {anime.bannerUrl !== null ? <CoverImage src={anime.bannerUrl} fallbackIcon={Tv2} loading="eager" /> : null}
            <div className="absolute inset-0 bg-gradient-to-t from-[#1f1629] via-[#1f1629]/45 to-transparent" />
          </div>

          <div className="relative -mt-16 px-6 pb-8">
            <div className="flex items-end gap-4">
              <div className="relative aspect-[2/3] w-[112px] shrink-0 overflow-hidden rounded-xl border border-white/10 bg-gradient-to-br from-[#3a2748] to-[#241830] shadow-[0_18px_40px_-18px_rgba(0,0,0,0.9)]">
                <CoverImage src={anime.coverUrl} fallbackIcon={Tv2} fallbackClassName="size-8" loading="eager" />
              </div>

              <div className="min-w-0 flex-1 pb-1">
                <Badge variant={statusBadgeVariant(anime.status)}>{ui.anime.status[anime.status]}</Badge>
                <SheetHeader className="mt-2 gap-1">
                  <SheetTitle className="text-xl leading-tight font-bold text-foreground">{title}</SheetTitle>
                  <SheetDescription className="sr-only">{ui.details.description}</SheetDescription>
                </SheetHeader>
                {secondary !== null ? (
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{secondary}</p>
                ) : null}
                {nativeTitle !== null ? (
                  <p lang="ja" className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                    {nativeTitle}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground">
              {meta.length > 0 ? <span>{meta.join(" • ")}</span> : null}
              {anime.averageScore !== null ? (
                <span className="inline-flex items-center gap-1 font-medium text-foreground/80">
                  <Star className="size-3.5 text-primary" aria-hidden="true" />
                  {ui.anime.score(anime.averageScore)}
                </span>
              ) : null}
            </div>

            {anime.genres.length > 0 ? (
              <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={ui.anime.genresLabel}>
                {anime.genres.map((genre) => (
                  <li key={genre}>
                    <Badge variant="secondary">{genre}</Badge>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="mt-5">
              <WatchAction
                key={`${String(anime.id)}:${preferredPlatforms.join("\u0000")}`}
                anime={anime}
                isFollowed={isFollowed}
                preferredPlatforms={preferredPlatforms}
                platformSettingsAvailable={platformSettingsAvailable}
                onMarkWatched={(episode) => onSetLastWatchedEpisode(anime.id, episode)}
              />
            </div>

            <Button
              type="button"
              variant={isFollowed ? "outline" : "secondary"}
              className={
                isFollowed
                  ? "mt-3 w-full border-primary/40 bg-primary/10 text-primary hover:border-primary/60 hover:bg-primary/15"
                  : "mt-3 w-full"
              }
              disabled={followBusy || confirmUnfollow}
              aria-busy={followBusy}
              aria-label={followLabel}
              onClick={handleToggleFollow}
            >
              {isFollowed ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />}
              {isFollowed ? ui.common.following : ui.common.follow}
            </Button>

            {isFollowed && confirmUnfollow ? (
              <div
                role="alert"
                className="mt-3 space-y-3 rounded-xl border border-destructive/30 bg-destructive/[0.08] px-4 py-3"
              >
                <p className="flex items-start gap-2 text-xs leading-relaxed text-foreground">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
                  {ui.details.unfollowProgressWarning}
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmUnfollow(false)}
                  >
                    {ui.common.cancel}
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={followBusy}
                    onClick={() => {
                      setConfirmUnfollow(false);
                      void performFollowToggle();
                    }}
                  >
                    {ui.details.unfollowProgressConfirm}
                  </Button>
                </div>
              </div>
            ) : null}

            {isFollowed ? (
              <>
                <WatchProgressEditor
                  anime={anime}
                  onSetWatched={(episode) => onSetLastWatchedEpisode(anime.id, episode)}
                />

                <div className="mt-3 rounded-xl border border-white/[0.06] bg-white/[0.03] px-4 py-3">
                  {isCompleted ? (
                    <div className="space-y-2.5">
                      <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                        <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
                        {ui.details.completedLabel}
                      </p>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {anime.completionSource === "auto"
                          ? ui.details.completedAuto
                          : ui.details.completedManual}
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={completeBusy}
                        aria-busy={completeBusy}
                        onClick={() => {
                          void handleRemoveFromCompleted();
                        }}
                      >
                        <RotateCcw aria-hidden="true" />
                        {ui.details.removeFromCompleted}
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={completeBusy || confirmComplete}
                      aria-busy={completeBusy}
                      onClick={handleMoveToCompleted}
                    >
                      <CheckCircle2 aria-hidden="true" />
                      {ui.details.moveToCompleted}
                    </Button>
                  )}
                </div>

                {confirmComplete ? (
                  <div
                    role="alert"
                    className="mt-3 space-y-3 rounded-xl border border-primary/30 bg-primary/[0.06] px-4 py-3"
                  >
                    <p className="text-sm font-semibold text-foreground">
                      {ui.details.unwatchedBeforeCompleteTitle}
                    </p>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {ui.details.unwatchedBeforeCompleteDescription}
                    </p>
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={completeBusy}
                        onClick={() => {
                          setConfirmComplete(false);
                        }}
                      >
                        {ui.common.cancel}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={completeBusy}
                        onClick={() => {
                          void performMoveToCompleted(false);
                        }}
                      >
                        {ui.details.completeWithoutWatching}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={completeBusy}
                        onClick={() => {
                          void performMoveToCompleted(true);
                        }}
                      >
                        {ui.details.markAllAndComplete}
                      </Button>
                    </div>
                  </div>
                ) : null}

                <div className="mt-3 flex items-start justify-between gap-4 rounded-xl border border-white/[0.06] bg-white/[0.03] px-4 py-3">
                  <div className="min-w-0">
                    <Label htmlFor={`mute-notifications-${String(anime.id)}`}>
                      {ui.details.muteNotificationsLabel}
                    </Label>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {ui.details.muteNotificationsDescription}
                    </p>
                  </div>
                  <Switch
                    id={`mute-notifications-${String(anime.id)}`}
                    checked={anime.notificationsMuted}
                    disabled={muteBusy}
                    aria-label={ui.details.muteNotificationsLabel}
                    onCheckedChange={(checked) => {
                      void handleToggleMuted(checked);
                    }}
                  />
                </div>

                <div className="mt-3 rounded-xl border border-white/[0.06] bg-white/[0.03] px-4 py-3">
                  <div className="space-y-1.5">
                    <Label htmlFor={`notification-delay-${String(anime.id)}`}>
                      {ui.details.notificationDelayLabel}
                    </Label>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {ui.details.notificationDelayDescription}
                    </p>
                  </div>
                  <Select
                    value={
                      anime.notificationDelayMinutes === null
                        ? "default"
                        : String(anime.notificationDelayMinutes)
                    }
                    disabled={delayBusy}
                    onValueChange={(value) => {
                      void handleNotificationDelay(value);
                    }}
                  >
                    <SelectTrigger
                      id={`notification-delay-${String(anime.id)}`}
                      className="mt-2.5"
                      aria-label={ui.details.notificationDelayLabel}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="default">{ui.details.notificationDelayUseDefault}</SelectItem>
                      {NOTIFICATION_DELAY_OPTIONS.map((option) => (
                        <SelectItem key={option} value={String(option)}>
                          {ui.settings.notifications.delayOption(option)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            ) : null}

            <section className="mt-6">
              <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                {ui.details.episodesTitle}
              </h3>
              <div className="mt-2 rounded-xl border border-white/[0.06] bg-white/[0.03] px-4 py-3">
                {anime.nextEpisodeNumber !== null && anime.nextEpisodeAiringAt !== null && countdown !== null ? (
                  <>
                    <p className="text-sm font-semibold text-foreground">
                      {ui.anime.nextEpisode(anime.nextEpisodeNumber)}
                    </p>
                    {countdown.kind === "available" ? (
                      <p className="mt-1 text-sm font-bold text-success">{countdownValue(countdown)}</p>
                    ) : (
                      <p className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                          {ui.anime.countdown.label}
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-lg leading-none font-bold text-foreground">
                          <Clock className="size-4 text-primary" aria-hidden="true" />
                          {countdownValue(countdown)}
                        </span>
                      </p>
                    )}
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      {formatAiringDate(anime.nextEpisodeAiringAt)}
                    </p>
                  </>
                ) : anime.nextEpisodeNumber !== null ? (
                  <p className="text-sm font-semibold text-foreground">
                    {ui.anime.nextEpisode(anime.nextEpisodeNumber)}
                  </p>
                ) : latest !== null ? (
                  <>
                    <p className="text-sm font-semibold text-foreground">{ui.anime.latestEpisode(latest)}</p>
                    {anime.totalEpisodes !== null && anime.totalEpisodes !== latest ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {ui.anime.totalEpisodes(latest, anime.totalEpisodes)}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">{ui.anime.noEpisodesAired}</p>
                )}
              </div>
            </section>

            <section className="mt-6">
              <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                {ui.details.synopsisTitle}
              </h3>
              {anime.synopsis.length > 0 ? (
                <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-muted-foreground">
                  {anime.synopsis}
                </p>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">{ui.details.noSynopsis}</p>
              )}
            </section>

            {isFollowed ? (
              <ManualLinkEditor
                key={`${String(anime.id)}:${anime.manualWatchUrl ?? ""}:${anime.manualWatchLabel ?? ""}`}
                initialUrl={anime.manualWatchUrl}
                initialLabel={anime.manualWatchLabel}
                onSave={(link) => onSaveManualLink(anime.id, link)}
              />
            ) : (
              <p className="mt-6 border-t border-white/[0.06] pt-5 text-xs leading-relaxed text-muted-foreground">
                {ui.details.manualLinkRequiresFollow}
              </p>
            )}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
