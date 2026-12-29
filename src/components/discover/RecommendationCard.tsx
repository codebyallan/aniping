import { Check, Plus, Star, Tv2, X } from "lucide-react";

import { CoverImage } from "@/components/CoverImage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ui } from "@/i18n";
import { primaryTitle, secondaryTitle } from "@/lib/anime";
import { cn } from "@/lib/utils";
import type { AnimeMetadata } from "@/types/domain";
import type { RecommendedAnime } from "@/types/recommendations";

interface RecommendationCardProps {
  recommendation: RecommendedAnime;
  isFollowed: boolean;
  busy: boolean;
  onFollow: (anime: AnimeMetadata) => void;
  onUnfollow: (anime: AnimeMetadata) => void;
  onDismiss: (recommendation: RecommendedAnime) => void;
  onOpenDetails: (anime: AnimeMetadata) => void;
}

/** One Discover recommendation. Purely presentational: data and callbacks come from props. */
export function RecommendationCard({
  recommendation,
  isFollowed,
  busy,
  onFollow,
  onUnfollow,
  onDismiss,
  onOpenDetails,
}: RecommendationCardProps) {
  const anime = recommendation.anime;
  const title = primaryTitle(anime);
  const secondary = secondaryTitle(anime);
  const firstSource = recommendation.sources[0];
  const reason =
    firstSource === undefined
      ? null
      : ui.discover.reason(firstSource.title, recommendation.sources.length - 1);
  const followLabel = isFollowed ? ui.search.unfollowAction(title) : ui.search.followAction(title);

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

          {anime.averageScore !== null ? (
            <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-foreground/80">
              <Star className="size-3.5 text-primary" aria-hidden="true" />
              {ui.anime.score(anime.averageScore)}
            </p>
          ) : null}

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
        {reason !== null ? (
          <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{reason}</p>
        ) : null}

        <div className="relative z-20 mt-auto flex flex-wrap items-center gap-2 pt-3">
          <Button
            type="button"
            size="sm"
            variant={isFollowed ? "outline" : "default"}
            disabled={busy}
            aria-busy={busy}
            aria-label={followLabel}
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
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label={ui.discover.notInterestedFor(title)}
            onClick={() => {
              onDismiss(recommendation);
            }}
          >
            <X aria-hidden="true" />
            <span>{ui.discover.notInterested}</span>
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
