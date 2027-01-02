import { BellOff, Clock, Tv2 } from "lucide-react";

import { CoverImage } from "@/components/CoverImage";
import { FavoriteButton } from "@/components/FavoriteButton";
import { WatchProgressMeter } from "@/components/WatchProgressMeter";
import { Badge } from "@/components/ui/badge";
import { ui } from "@/i18n";
import { countdownValue } from "@/lib/countdown";
import { primaryTitle } from "@/lib/anime";
import { getCountdown } from "@/services/countdown";
import { getWatchProgress } from "@/services/watchProgress";
import type { Anime } from "@/types/domain";

interface HomeAnimeCardProps {
  anime: Anime;
  nowMs: number;
  onOpenDetails: (anime: Anime) => void;
  onToggleFavorite: (id: number, isFavorite: boolean) => Promise<void>;
}

export function HomeAnimeCard({
  anime,
  nowMs,
  onOpenDetails,
  onToggleFavorite,
}: HomeAnimeCardProps) {
  const title = primaryTitle(anime);
  const progress = getWatchProgress(anime);
  const countdown =
    anime.nextEpisodeAiringAt === null ? null : getCountdown(anime.nextEpisodeAiringAt, nowMs);

  return (
    <article className="anime-card group relative flex h-[214px] w-[170px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-card shadow-[0_14px_36px_-24px_rgba(0,0,0,0.8)]">
      <div className="anime-card__cover relative h-[120px] w-full shrink-0 overflow-hidden rounded-t-[15px] bg-gradient-to-br from-[#3a2748] to-[#241830]">
        <CoverImage src={anime.coverUrl} fallbackIcon={Tv2} />
        <div className="absolute inset-0 bg-gradient-to-t from-card/80 via-transparent to-transparent" />
        <Badge variant="cover" className="absolute top-2 left-2 max-w-[130px] truncate text-[10px]">
          {ui.anime.status[anime.status]}
        </Badge>
        {anime.notificationsMuted ? (
          <span
            role="img"
            aria-label={ui.anime.notificationsMuted}
            title={ui.anime.notificationsMuted}
            className="absolute bottom-2 left-2 z-10 rounded-full bg-black/55 p-1 text-white"
          >
            <BellOff className="size-3" aria-hidden="true" />
          </span>
        ) : null}
      </div>

      <div className="flex min-h-0 flex-1 flex-col px-3 py-2">
        <h3 className="truncate text-xs leading-4 font-semibold text-foreground">{title}</h3>
        <div className="mt-auto flex min-w-0 items-center justify-between gap-1 pt-1 text-[10px] leading-3 text-muted-foreground">
          <span className="truncate">
            {anime.nextEpisodeNumber === null
              ? ui.anime.status[anime.status]
              : ui.anime.nextEpisode(anime.nextEpisodeNumber)}
          </span>
          {progress.remaining !== null && progress.remaining > 0 ? (
            <span className="shrink-0 font-medium text-primary">{ui.anime.toWatch(progress.remaining)}</span>
          ) : null}
        </div>
        {progress.remaining !== null && progress.remaining > 0 ? (
          <WatchProgressMeter
            watched={progress.watched}
            max={progress.barMax}
            className="mt-1 h-1"
          />
        ) : null}
        {countdown !== null ? (
          <p className="mt-1 flex items-center gap-1 truncate text-[10px] font-medium text-primary">
            <Clock className="size-3 shrink-0" aria-hidden="true" />
            {countdownValue(countdown)}
          </p>
        ) : (
          <span className="mt-1 h-3" aria-hidden="true" />
        )}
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
    </article>
  );
}
