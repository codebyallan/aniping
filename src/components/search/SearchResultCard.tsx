import { Check, Plus, Star, Tv2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ui } from "@/i18n";
import { primaryTitle, secondaryTitle } from "@/lib/anime";
import { cn } from "@/lib/utils";
import type { AnimeMetadata, AnimeStatus } from "@/types/domain";

type StatusBadgeVariant = "default" | "secondary" | "outline" | "success";

const STATUS_BADGE_VARIANT: Record<AnimeStatus, StatusBadgeVariant> = {
  RELEASING: "default",
  FINISHED: "success",
  NOT_YET_RELEASED: "outline",
  CANCELLED: "secondary",
  HIATUS: "secondary",
};

interface SearchResultCardProps {
  anime: AnimeMetadata;
  isFollowed: boolean;
  busy: boolean;
  onFollow: (anime: AnimeMetadata) => void;
  onUnfollow: (anime: AnimeMetadata) => void;
}

/** One search result. Purely presentational: all data and callbacks come from props. */
export function SearchResultCard({ anime, isFollowed, busy, onFollow, onUnfollow }: SearchResultCardProps) {
  const title = primaryTitle(anime);
  const secondary = secondaryTitle(anime);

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

  const actionLabel = isFollowed ? ui.search.unfollowAction(title) : ui.search.followAction(title);

  return (
    <article className="flex gap-4 rounded-2xl border border-white/[0.06] bg-card p-4 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)] transition-colors duration-150 hover:border-primary/25">
      <div className="relative h-[132px] w-[92px] shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-[#3a2748] to-[#241830]">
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
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="line-clamp-2 text-[15px] leading-snug font-semibold text-foreground">{title}</h2>
            {secondary !== null ? (
              <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{secondary}</p>
            ) : null}
          </div>
          <Button
            type="button"
            size="sm"
            variant={isFollowed ? "outline" : "default"}
            disabled={busy}
            aria-busy={busy}
            aria-label={actionLabel}
            onClick={() => {
              if (isFollowed) {
                onUnfollow(anime);
              } else {
                onFollow(anime);
              }
            }}
            className={cn(
              "shrink-0",
              isFollowed && "border-primary/40 bg-primary/10 text-primary hover:border-primary/60 hover:bg-primary/15",
            )}
          >
            {isFollowed ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />}
            <span>{isFollowed ? ui.common.following : ui.common.follow}</span>
          </Button>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground">
          <Badge variant={STATUS_BADGE_VARIANT[anime.status]}>{ui.anime.status[anime.status]}</Badge>
          {meta.length > 0 ? <span>{meta.join(" • ")}</span> : null}
          {anime.averageScore !== null ? (
            <span className="inline-flex items-center gap-1 font-medium text-foreground/80">
              <Star className="size-3.5 text-primary" aria-hidden="true" />
              {ui.anime.score(anime.averageScore)}
            </span>
          ) : null}
        </div>

        {anime.genres.length > 0 ? (
          <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label={ui.anime.genresLabel}>
            {anime.genres.slice(0, 3).map((genre) => (
              <li key={genre}>
                <Badge variant="secondary">{genre}</Badge>
              </li>
            ))}
          </ul>
        ) : null}

        {anime.synopsis.length > 0 ? (
          <p className="mt-2.5 line-clamp-3 text-xs leading-relaxed text-muted-foreground">{anime.synopsis}</p>
        ) : null}
      </div>
    </article>
  );
}
