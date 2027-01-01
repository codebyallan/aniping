import { BellOff, Clock, Tv2 } from "lucide-react";
import type { ReactNode } from "react";

import { CoverImage } from "@/components/CoverImage";
import { FavoriteButton } from "@/components/FavoriteButton";
import { WatchProgressMeter } from "@/components/WatchProgressMeter";
import { Badge } from "@/components/ui/badge";
import { ui } from "@/i18n";
import { primaryTitle, secondaryTitle } from "@/lib/anime";
import { countdownValue } from "@/lib/countdown";
import { latestAiredEpisode } from "@/services/episodes";
import { getCountdown } from "@/services/countdown";
import { getWatchProgress } from "@/services/watchProgress";
import type { Anime } from "@/types/domain";

interface FollowingCardProps {
  anime: Anime;
  nowMs: number;
  onOpenDetails: (anime: Anime) => void;
  onToggleFavorite: (id: number, isFavorite: boolean) => Promise<void>;
  seriesActions?: ReactNode;
}

/** Poster card for the "Acompanhando" carousel, including finished series. */
export function FollowingCard({
  anime,
  nowMs,
  onOpenDetails,
  onToggleFavorite,
  seriesActions,
}: FollowingCardProps) {
  const title = primaryTitle(anime);
  const secondary = secondaryTitle(anime);
  const latest = latestAiredEpisode(anime);
  const progress = getWatchProgress(anime);
  const airingAt = anime.nextEpisodeAiringAt;
  const nextNumber = anime.nextEpisodeNumber;
  const countdown = airingAt !== null ? getCountdown(airingAt, nowMs) : null;

  let episodeLine: string | null = null;
  if (nextNumber !== null) {
    episodeLine = ui.anime.nextEpisode(nextNumber);
  } else if (latest !== null) {
    episodeLine = ui.anime.latestEpisode(latest);
  }

  return (
    <article className="anime-card group relative flex h-[320px] w-[176px] shrink-0 snap-start flex-col rounded-2xl border border-white/[0.06] bg-card shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)]">
      <div className="anime-card__cover relative h-[176px] w-full shrink-0 overflow-hidden rounded-t-[15px] bg-gradient-to-br from-[#3a2748] to-[#241830]">
        <CoverImage src={anime.coverUrl} fallbackIcon={Tv2} />
        <div className="absolute inset-0 bg-gradient-to-t from-card via-card/30 to-transparent" />
        <Badge variant="cover" className="absolute top-3 left-3">
          {ui.anime.status[anime.status]}
        </Badge>
      </div>

      <div className="flex flex-1 flex-col p-4">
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

        <div className="mt-auto pt-2 text-xs text-muted-foreground">
          {episodeLine !== null ? <p className="line-clamp-1">{episodeLine}</p> : null}
          {progress.remaining !== null && progress.remaining > 0 ? (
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

      <button
        type="button"
        aria-label={ui.details.openFor(title)}
        onClick={() => {
          onOpenDetails(anime);
        }}
        className="absolute inset-0 z-10 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <FavoriteButton
        title={title}
        isFavorite={anime.isFavorite}
        revealOnHover
        className="absolute top-2 right-2 z-20"
        onToggle={(nextFavorite) => onToggleFavorite(anime.id, nextFavorite)}
      />
      {seriesActions === undefined ? null : (
        <div className="absolute bottom-2 left-2 z-20">{seriesActions}</div>
      )}
    </article>
  );
}
