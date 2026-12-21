import { Clock, Tv2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { ui } from "@/i18n";
import { primaryTitle, secondaryTitle, statusBadgeVariant } from "@/lib/anime";
import { countdownValue } from "@/lib/countdown";
import { latestAiredEpisode } from "@/services/episodes";
import { getCountdown } from "@/services/countdown";
import type { Anime } from "@/types/domain";

interface FollowingCardProps {
  anime: Anime;
  nowMs: number;
  onOpenDetails: (anime: Anime) => void;
}

/** Poster card for the "Acompanhando" carousel, including finished series. */
export function FollowingCard({ anime, nowMs, onOpenDetails }: FollowingCardProps) {
  const title = primaryTitle(anime);
  const secondary = secondaryTitle(anime);
  const latest = latestAiredEpisode(anime);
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
    <article className="relative flex w-[176px] shrink-0 snap-start flex-col rounded-2xl border border-white/[0.06] bg-card p-2.5 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)] transition-colors duration-150 hover:border-primary/25">
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-gradient-to-br from-[#3a2748] to-[#241830]">
        {anime.coverUrl !== null ? (
          <img
            src={anime.coverUrl}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground">
            <Tv2 className="size-7" aria-hidden="true" />
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/70 to-transparent" />
        <Badge variant={statusBadgeVariant(anime.status)} className="absolute top-2 left-2">
          {ui.anime.status[anime.status]}
        </Badge>
      </div>

      <div className="mt-2.5 flex flex-1 flex-col px-0.5 pb-0.5">
        <h3 className="line-clamp-2 text-sm leading-snug font-semibold text-foreground">{title}</h3>
        {secondary !== null ? (
          <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">{secondary}</p>
        ) : null}

        <div className="mt-auto pt-2 text-xs text-muted-foreground">
          {episodeLine !== null ? <p className="line-clamp-1">{episodeLine}</p> : null}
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
    </article>
  );
}
