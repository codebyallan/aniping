import { Clock, Tv2 } from "lucide-react";

import { FavoriteButton } from "@/components/FavoriteButton";
import { Badge } from "@/components/ui/badge";
import { ui } from "@/i18n";
import { primaryTitle, secondaryTitle } from "@/lib/anime";
import { countdownValue } from "@/lib/countdown";
import { formatAiringDate } from "@/lib/datetime";
import { getCountdown } from "@/services/countdown";
import type { Anime } from "@/types/domain";

export type UpcomingAnime = Anime & { nextEpisodeAiringAt: number };

interface UpcomingCardProps {
  anime: UpcomingAnime;
  nowMs: number;
  onOpenDetails: (anime: Anime) => void;
  onToggleFavorite: (id: number, isFavorite: boolean) => Promise<void>;
}

/** Large card for the "Próximos episódios" carousel with a live countdown. */
export function UpcomingCard({ anime, nowMs, onOpenDetails, onToggleFavorite }: UpcomingCardProps) {
  const title = primaryTitle(anime);
  const secondary = secondaryTitle(anime);
  const countdown = getCountdown(anime.nextEpisodeAiringAt, nowMs);
  const imageUrl = anime.bannerUrl ?? anime.coverUrl;
  const episodeLabel =
    anime.nextEpisodeNumber !== null ? ui.anime.nextEpisode(anime.nextEpisodeNumber) : ui.anime.status[anime.status];

  return (
    <article className="group relative flex h-[310px] w-[318px] shrink-0 snap-start flex-col rounded-2xl border border-white/[0.06] bg-card shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)] transition-colors duration-150 hover:border-primary/25 focus-within:border-primary/40">
      <div className="relative h-[136px] w-full shrink-0 overflow-hidden rounded-t-[15px] bg-gradient-to-br from-[#3a2748] to-[#241830]">
        {imageUrl !== null ? (
          <img
            src={imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground">
            <Tv2 className="size-8" aria-hidden="true" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-card via-card/30 to-transparent" />
        <Badge variant="cover" className="absolute top-3 left-3">
          {ui.anime.status[anime.status]}
        </Badge>
      </div>

      <div className="relative flex flex-1 flex-col p-4">
        <h3 className="truncate text-sm leading-5 font-semibold text-foreground">{title}</h3>
        <p aria-hidden={secondary === null} className="mt-0.5 h-4 truncate text-xs leading-4 text-muted-foreground">
          {secondary ?? "\u00a0"}
        </p>

        <div className="mt-auto rounded-xl border border-primary/20 bg-primary/[0.07] px-3 py-2.5">
          <p className="text-xs font-semibold text-foreground/90">{episodeLabel}</p>
          {countdown.kind === "available" ? (
            <p className="mt-1.5 text-sm font-bold text-success">{countdownValue(countdown)}</p>
          ) : (
            <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                {ui.anime.countdown.label}
              </span>
              <span className="inline-flex items-center gap-1.5 text-lg leading-none font-bold text-foreground">
                <Clock className="size-4 text-primary" aria-hidden="true" />
                {countdownValue(countdown)}
              </span>
            </p>
          )}
          <p className="mt-1.5 text-xs text-muted-foreground">{formatAiringDate(anime.nextEpisodeAiringAt)}</p>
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
    </article>
  );
}
