import { Check, Clock, Plus, Star, Tv2 } from "lucide-react";
import * as m from "motion/react-m";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { ManualLinkEditor } from "@/components/details/ManualLinkEditor";
import { WatchAction } from "@/components/details/WatchAction";
import { CoverImage } from "@/components/CoverImage";
import { FavoriteButton } from "@/components/FavoriteButton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useNow } from "@/hooks/useNow";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { ui } from "@/i18n";
import { primaryTitle, secondaryTitle, statusBadgeVariant } from "@/lib/anime";
import { countdownValue } from "@/lib/countdown";
import { formatAiringDate } from "@/lib/datetime";
import { motionTween, staggerDelaySeconds } from "@/lib/motion";
import { getCountdown } from "@/services/countdown";
import { latestAiredEpisode } from "@/services/episodes";
import type { Anime } from "@/types/domain";

const FADE_INITIAL = { opacity: 0 };
const FADE_VISIBLE = { opacity: 1 };

interface StaggerFadeProps {
  index: number;
  className?: string;
  children: ReactNode;
}

function StaggerFade({ index, className, children }: StaggerFadeProps) {
  const reducedMotion = usePrefersReducedMotion();
  const transition = useMemo(
    () => ({ ...motionTween("base"), delay: reducedMotion ? 0 : staggerDelaySeconds(index) }),
    [index, reducedMotion],
  );

  return (
    <m.div
      className={className}
      initial={FADE_INITIAL}
      animate={FADE_VISIBLE}
      transition={transition}
    >
      {children}
    </m.div>
  );
}

interface AnimeDetailsSheetProps {
  anime: Anime;
  isFollowed: boolean;
  preferredPlatforms: readonly string[];
  platformSettingsAvailable: boolean;
  onClose: () => void;
  onFollow: (anime: Anime) => Promise<void>;
  onUnfollow: (id: number) => Promise<void>;
  onToggleFavorite: (id: number, isFavorite: boolean) => Promise<void>;
  onSaveManualLink: (id: number, url: string | null) => Promise<void>;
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
  onSaveManualLink,
}: AnimeDetailsSheetProps) {
  const nowMs = useNow();
  const [followBusy, setFollowBusy] = useState(false);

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

  async function handleToggleFollow(): Promise<void> {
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
        <div className="min-h-0 flex-1 overflow-y-auto">
          <StaggerFade
            index={0}
            className="relative h-40 w-full shrink-0 overflow-hidden bg-gradient-to-br from-[#3a2748] to-[#241830]"
          >
            {anime.bannerUrl !== null ? <CoverImage src={anime.bannerUrl} fallbackIcon={Tv2} loading="eager" /> : null}
            <div className="absolute inset-0 bg-gradient-to-t from-[#1f1629] via-[#1f1629]/45 to-transparent" />
          </StaggerFade>

          <div className="relative -mt-16 px-6 pb-8">
            <StaggerFade index={1} className="flex items-end gap-4">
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
            </StaggerFade>

            <StaggerFade
              index={2}
              className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground"
            >
              {meta.length > 0 ? <span>{meta.join(" • ")}</span> : null}
              {anime.averageScore !== null ? (
                <span className="inline-flex items-center gap-1 font-medium text-foreground/80">
                  <Star className="size-3.5 text-primary" aria-hidden="true" />
                  {ui.anime.score(anime.averageScore)}
                </span>
              ) : null}
            </StaggerFade>

            {anime.genres.length > 0 ? (
              <StaggerFade index={3}>
                <ul className="mt-3 flex flex-wrap gap-1.5" aria-label={ui.anime.genresLabel}>
                  {anime.genres.map((genre) => (
                    <li key={genre}>
                      <Badge variant="secondary">{genre}</Badge>
                    </li>
                  ))}
                </ul>
              </StaggerFade>
            ) : null}

            <StaggerFade index={4} className="mt-5">
              <WatchAction
                key={`${String(anime.id)}:${preferredPlatforms.join("\u0000")}`}
                anime={anime}
                preferredPlatforms={preferredPlatforms}
                platformSettingsAvailable={platformSettingsAvailable}
              />
            </StaggerFade>

            <StaggerFade index={5}>
              <Button
                type="button"
                variant={isFollowed ? "outline" : "secondary"}
                className={
                  isFollowed
                    ? "mt-3 w-full border-primary/40 bg-primary/10 text-primary hover:border-primary/60 hover:bg-primary/15"
                    : "mt-3 w-full"
                }
                disabled={followBusy}
                aria-busy={followBusy}
                aria-label={followLabel}
                onClick={() => {
                  void handleToggleFollow();
                }}
              >
                {isFollowed ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />}
                {isFollowed ? ui.common.following : ui.common.follow}
              </Button>
            </StaggerFade>

            <StaggerFade index={6}>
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
            </StaggerFade>

            <StaggerFade index={7}>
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
            </StaggerFade>

            <StaggerFade index={8}>
              {isFollowed ? (
                <ManualLinkEditor
                  key={`${String(anime.id)}:${anime.manualWatchUrl ?? ""}`}
                  initialUrl={anime.manualWatchUrl}
                  onSave={(url) => onSaveManualLink(anime.id, url)}
                />
              ) : (
                <p className="mt-6 border-t border-white/[0.06] pt-5 text-xs leading-relaxed text-muted-foreground">
                  {ui.details.manualLinkRequiresFollow}
                </p>
              )}
            </StaggerFade>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
