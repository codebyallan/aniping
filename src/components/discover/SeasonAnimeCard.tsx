import { Check, Clock, Plus, Star, Tv2 } from "lucide-react";

import { CoverImage } from "@/components/CoverImage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ui } from "@/i18n";
import { primaryTitle, secondaryTitle, statusBadgeVariant } from "@/lib/anime";
import { countdownValue } from "@/lib/countdown";
import { cn } from "@/lib/utils";
import { getCountdown } from "@/services/countdown";
import type { AnimeMetadata } from "@/types/domain";

interface SeasonAnimeCardProps {
  anime: AnimeMetadata;
  nowMs: number;
  isFollowed: boolean;
  busy: boolean;
  onFollow: (anime: AnimeMetadata) => void;
  onUnfollow: (anime: AnimeMetadata) => void;
  onOpenDetails: (anime: AnimeMetadata) => void;
}

/** One seasonal anime card. Purely presentational: data and callbacks come from props. */
export function SeasonAnimeCard({
  anime,
  nowMs,
  isFollowed,
  busy,
  onFollow,
  onUnfollow,
  onOpenDetails,
}: SeasonAnimeCardProps) {
  const title = primaryTitle(anime);
  const secondary = secondaryTitle(anime);
  const followLabel = isFollowed ? ui.search.unfollowAction(title) : ui.search.followAction(title);
  const countdown =
    anime.nextEpisodeAiringAt !== null ? getCountdown(anime.nextEpisodeAiringAt, nowMs) : null;

  const scheduleText =
    countdown === null
      ? ui.discover.season.noSchedule
      : anime.nextEpisodeNumber !== null
        ? ui.discover.season.nextEpisodeCountdown(anime.nextEpisodeNumber, countdownValue(countdown))
        : countdownValue(countdown);

  return (
    <article className="anime-card relative flex h-full min-w-0 flex-col rounded-2xl border border-white/[0.06] bg-card p-4 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)]">
      <div className="flex min-w-0 gap-4">
        <div className="anime-card__cover relative h-[132px] w-[92px] shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-[#3a2748] to-[#241830]">
          <CoverImage src={anime.coverUrl} fallbackIcon={Tv2} />
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="line-clamp-2 text-[15px] leading-snug font-semibold text-foreground">
            {title}
          </h2>
          {secondary !== null ? (
            <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{secondary}</p>
          ) : null}

          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <Badge variant={statusBadgeVariant(anime.status)} className="px-2 py-0 text-[10px]">
              {ui.anime.status[anime.status]}
            </Badge>
            {anime.format !== null ? <span>{ui.anime.format[anime.format]}</span> : null}
            {anime.averageScore !== null ? (
              <span className="inline-flex items-center gap-1 font-medium text-foreground/80">
                <Star className="size-3.5 text-primary" aria-hidden="true" />
                {ui.anime.score(anime.averageScore)}
              </span>
            ) : null}
          </div>

          {anime.genres.length > 0 ? (
            <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={ui.anime.genresLabel}>
              {anime.genres.slice(0, 3).map((genre) => (
                <li key={genre}>
                  <Badge variant="secondary">{genre}</Badge>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>

      <div className="mt-3 flex min-w-0 flex-1 flex-col">
        <p
          className={cn(
            "inline-flex items-center gap-1.5 text-xs",
            countdown?.kind === "available" ? "font-semibold text-success" : "text-muted-foreground",
          )}
        >
          <Clock
            className={cn(
              "size-3.5 shrink-0",
              countdown !== null ? "text-primary" : "text-muted-foreground/70",
            )}
            aria-hidden="true"
          />
          <span className="truncate">{scheduleText}</span>
        </p>

        <div className="relative z-20 mt-auto flex flex-wrap items-center gap-2 pt-3">
          <Button
            type="button"
            size="sm"
            variant={isFollowed ? "outline" : "default"}
            disabled={busy}
            aria-busy={busy}
            aria-label={followLabel}
            aria-pressed={isFollowed}
            onClick={() => {
              if (isFollowed) {
                onUnfollow(anime);
              } else {
                onFollow(anime);
              }
            }}
            className={cn(
              isFollowed &&
                "border-primary/40 bg-primary/10 text-primary hover:border-primary/60 hover:bg-primary/15",
            )}
          >
            {isFollowed ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />}
            <span>{isFollowed ? ui.common.following : ui.common.follow}</span>
          </Button>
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
