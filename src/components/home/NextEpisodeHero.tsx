import { CalendarClock, Clock, ExternalLink, Tv2 } from "lucide-react";

import { CoverImage } from "@/components/CoverImage";
import { FavoriteButton } from "@/components/FavoriteButton";
import { Button } from "@/components/ui/button";
import { ui } from "@/i18n";
import { countdownValue } from "@/lib/countdown";
import { formatAiringDate } from "@/lib/datetime";
import { primaryTitle } from "@/lib/anime";
import { getCountdown } from "@/services/countdown";
import type { Anime } from "@/types/domain";

interface NextEpisodeHeroProps {
  anime: Anime & { nextEpisodeAiringAt: number };
  nowMs: number;
  onOpenDetails: (anime: Anime) => void;
  onToggleFavorite: (id: number, isFavorite: boolean) => Promise<void>;
}

export function NextEpisodeHero({
  anime,
  nowMs,
  onOpenDetails,
  onToggleFavorite,
}: NextEpisodeHeroProps) {
  const title = primaryTitle(anime);
  const countdown = getCountdown(anime.nextEpisodeAiringAt, nowMs);

  return (
    <section
      aria-label={ui.home.nextEpisodeHeroLabel}
      className="anime-card group relative mb-7 flex min-h-[200px] overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-r from-[#322342] via-card to-card shadow-[0_24px_70px_-45px_rgba(240,108,168,0.5)]"
    >
      <div className="relative w-[132px] shrink-0 overflow-hidden sm:w-[170px]">
        <CoverImage src={anime.bannerUrl ?? anime.coverUrl} fallbackIcon={Tv2} />
        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-card/20 to-card" />
      </div>
      <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-center gap-2 px-4 py-4 sm:px-7">
        <p className="flex items-center gap-2 text-[10px] font-bold tracking-[0.16em] text-primary uppercase">
          <CalendarClock className="size-3.5" aria-hidden="true" />
          {ui.home.nextEpisodeEyebrow}
        </p>
        <h2 className="truncate text-lg font-bold text-foreground sm:text-2xl">{title}</h2>
        <p className="text-sm font-medium text-foreground/90">
          {anime.nextEpisodeNumber === null
            ? ui.anime.status[anime.status]
            : ui.anime.nextEpisode(anime.nextEpisodeNumber)}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>{formatAiringDate(anime.nextEpisodeAiringAt)}</span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
            <Clock className="size-3.5" aria-hidden="true" />
            {countdownValue(countdown)}
          </span>
        </div>
        <div className="mt-1">
          <Button
            type="button"
            size="sm"
            onClick={() => {
              onOpenDetails(anime);
            }}
          >
            <ExternalLink aria-hidden="true" />
            {ui.home.viewDetails}
          </Button>
        </div>
      </div>
      <FavoriteButton
        title={title}
        isFavorite={anime.isFavorite}
        revealOnHover
        className="absolute top-3 right-3 z-20"
        onToggle={(nextFavorite) => onToggleFavorite(anime.id, nextFavorite)}
      />
    </section>
  );
}
