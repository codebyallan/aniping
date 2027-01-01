import { BellOff, Clock, Tv2 } from "lucide-react";
import type { ReactNode } from "react";

import { CoverImage } from "@/components/CoverImage";
import { FavoriteButton } from "@/components/FavoriteButton";
import { WatchProgressMeter } from "@/components/WatchProgressMeter";
import { Badge } from "@/components/ui/badge";
import { DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { ui } from "@/i18n";
import { primaryTitle, secondaryTitle } from "@/lib/anime";
import { countdownValue } from "@/lib/countdown";
import { latestAiredEpisode } from "@/services/episodes";
import { getCountdown } from "@/services/countdown";
import { getWatchProgress } from "@/services/watchProgress";
import type { Anime } from "@/types/domain";

interface AnimeCardProps {
  anime: Anime;
  nowMs: number;
  onOpenDetails: (anime: Anime) => void;
  onToggleFavorite: (id: number, isFavorite: boolean) => Promise<void>;
  layout?: "carousel" | "grid";
  completed?: boolean;
  actionMenu?: ReactNode;
  className?: string;
  fullCardClickable?: boolean;
}

interface SeriesCardProps {
  groupCard: {
    title: string;
    covers: readonly { id: number; coverUrl: string | null }[];
    seasonCount: number;
    completedCount: number;
    totalCount: number;
    pendingCount: number;
    nextEpisode: string | null;
  };
  className?: string;
}

type FollowingCardProps = AnimeCardProps | SeriesCardProps;

function SeriesCard({ groupCard, className }: SeriesCardProps) {
  const cover = groupCard.covers[0];

  return (
    <article
      className={cn(
        "anime-card group relative flex h-auto w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-white/[0.06] bg-card shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)]",
        className,
      )}
    >
      <div className="relative flex flex-col">
        <div className="anime-card__cover relative aspect-square w-full shrink-0 overflow-hidden rounded-t-[15px] bg-gradient-to-br from-[#3a2748] to-[#241830]">
          <CoverImage src={cover?.coverUrl ?? null} fallbackIcon={Tv2} />
          <div className="absolute inset-0 bg-gradient-to-t from-card via-card/30 to-transparent" />
          {groupCard.covers.slice(1, 3).map((stackedCover, index) => (
            <span
              key={stackedCover.id}
              className="absolute top-3 right-3 h-16 w-11 overflow-hidden rounded-md border border-white/40 shadow-lg"
              style={{ transform: `translateX(-${String(index * 9)}px)`, zIndex: 3 - index }}
            >
              <CoverImage src={stackedCover.coverUrl} fallbackIcon={Tv2} />
            </span>
          ))}
          <Badge variant="cover" className="absolute top-3 left-3">
            {ui.following.seasonCount(groupCard.seasonCount)}
          </Badge>
        </div>

        <div className="flex flex-1 flex-col p-4">
          <div className="flex items-center gap-1">
            <h3 className="min-w-0 flex-1 truncate text-sm leading-5 font-semibold text-foreground">
              {groupCard.title}
            </h3>
          </div>
          <p className="mt-0.5 h-4 truncate text-xs leading-4 text-muted-foreground">
            {ui.following.seasonCount(groupCard.seasonCount)}
          </p>

          <div className="mt-auto space-y-1 pt-2 text-xs text-muted-foreground">
            <p className="line-clamp-1">{ui.following.pendingCount(groupCard.pendingCount)}</p>
            <p className="line-clamp-1">
              {ui.following.completedCount(groupCard.completedCount, groupCard.totalCount)}
            </p>
            {groupCard.nextEpisode !== null ? (
              <p className="line-clamp-1 font-medium text-primary">{groupCard.nextEpisode}</p>
            ) : null}
          </div>
        </div>

        <DialogTrigger asChild>
          <button
            type="button"
            aria-label={`${groupCard.title}, ${ui.following.seasonCount(groupCard.seasonCount)}, ${ui.following.pendingCount(groupCard.pendingCount)}, ${ui.following.completedCount(groupCard.completedCount, groupCard.totalCount)}`}
            className="absolute inset-0 z-10 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </DialogTrigger>
      </div>
    </article>
  );
}

function AnimeFollowingCard({
  anime,
  nowMs,
  onOpenDetails,
  onToggleFavorite,
  layout = "carousel",
  completed = false,
  actionMenu,
  className,
  fullCardClickable = false,
}: AnimeCardProps) {
  const title = primaryTitle(anime);
  const secondary = secondaryTitle(anime);
  const latest = latestAiredEpisode(anime);
  const progress = getWatchProgress(anime);
  const gridLayout = layout === "grid";
  const airingAt = anime.nextEpisodeAiringAt;
  const nextNumber = anime.nextEpisodeNumber;
  const countdown = !completed && airingAt !== null ? getCountdown(airingAt, nowMs) : null;

  let episodeLine: string | null = null;
  if (!completed && nextNumber !== null) {
    episodeLine = ui.anime.nextEpisode(nextNumber);
  } else if (!completed && latest !== null) {
    episodeLine = ui.anime.latestEpisode(latest);
  }

  return (
    <article className={cn("anime-card group relative flex h-[320px] w-[176px] shrink-0 snap-start flex-col rounded-2xl border border-white/[0.06] bg-card shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)]", gridLayout && "h-auto w-full min-w-0", className)}>
      <div className={cn("anime-card__cover relative w-full shrink-0 overflow-hidden rounded-t-[15px] bg-gradient-to-br from-[#3a2748] to-[#241830]", gridLayout ? "aspect-square" : "h-[176px]")}>
        <CoverImage src={anime.coverUrl} fallbackIcon={Tv2} />
        <div className="absolute inset-0 bg-gradient-to-t from-card via-card/30 to-transparent" />
        <Badge variant="cover" className="absolute top-3 left-3">
          {completed ? ui.details.completedLabel : ui.anime.status[anime.status]}
        </Badge>
        {fullCardClickable ? null : (
          <button
            type="button"
            aria-label={ui.details.openFor(title)}
            onClick={() => {
              onOpenDetails(anime);
            }}
            className="absolute inset-0 z-10 cursor-pointer rounded-t-[15px] outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        )}
      </div>

      <div className={cn("flex flex-1 flex-col p-4", gridLayout && "flex-none")}>
        <div className="flex items-center gap-1">
          <h3 className="min-w-0 flex-1 truncate text-sm leading-5 font-semibold text-foreground">{title}</h3>
          {anime.notificationsMuted ? (
            <span
              role="img"
              aria-label={ui.anime.notificationsMuted}
              title={ui.anime.notificationsMuted}
              className="shrink-0 text-muted-foreground"
            >
              <BellOff className="size-3.5" aria-hidden="true" />
            </span>
          ) : null}
        </div>
        <p aria-hidden={secondary === null} className="mt-0.5 h-4 truncate text-xs leading-4 text-muted-foreground">
          {secondary ?? "\u00a0"}
        </p>

        <div className={cn("pt-2 text-xs text-muted-foreground", gridLayout ? "mt-3" : "mt-auto")}>
          {episodeLine !== null ? <p className="line-clamp-1">{episodeLine}</p> : null}
          {!completed && progress.remaining !== null && progress.remaining > 0 ? (
            <div className="mt-1.5">
              <p className="text-[11px] leading-3 font-medium text-primary">
                {ui.anime.toWatch(progress.remaining)}
              </p>
              <WatchProgressMeter
                watched={progress.watched}
                max={progress.barMax}
                className="mt-1 h-1"
              />
            </div>
          ) : null}
          {completed && progress.watched > 0 && progress.barMax !== null ? (
            <WatchProgressMeter
              watched={progress.watched}
              max={progress.barMax}
              className="mt-1.5 h-1"
            />
          ) : null}
          {countdown !== null ? (
            countdown.kind === "available" ? (
              <p className="mt-1 text-xs font-semibold text-success">{countdownValue(countdown)}</p>
            ) : (
              <p className="mt-1 flex items-center gap-1 font-semibold text-primary">
                <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                {countdownValue(countdown)}
              </p>
            )
          ) : null}
        </div>
      </div>

      {fullCardClickable ? (
        <button
          type="button"
          aria-label={ui.details.openFor(title)}
          onClick={() => {
            onOpenDetails(anime);
          }}
          className="absolute inset-0 z-10 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      ) : null}
      <FavoriteButton
        title={title}
        isFavorite={anime.isFavorite}
        revealOnHover
        className="absolute top-2 right-2 z-20"
        onToggle={(nextFavorite) => onToggleFavorite(anime.id, nextFavorite)}
      />
      {actionMenu === undefined ? null : <div className="absolute top-2 right-12 z-20">{actionMenu}</div>}
    </article>
  );
}

/** Poster cards for followed anime and series groups. */
export function FollowingCard(props: FollowingCardProps) {
  return "groupCard" in props ? (
    <SeriesCard {...props} />
  ) : (
    <AnimeFollowingCard {...props} />
  );
}
