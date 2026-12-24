import { AlertTriangle, Check, Plus, Star, Tv2 } from "lucide-react";
import { useState } from "react";

import { CoverImage } from "@/components/CoverImage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ui } from "@/i18n";
import { primaryTitle, secondaryTitle, statusBadgeVariant } from "@/lib/anime";
import { cn } from "@/lib/utils";
import type { AnimeMetadata } from "@/types/domain";

interface SearchResultCardProps {
  anime: AnimeMetadata;
  isFollowed: boolean;
  hasWatchedProgress: boolean;
  busy: boolean;
  onFollow: (anime: AnimeMetadata) => void;
  onUnfollow: (anime: AnimeMetadata) => void;
}

/** One search result. Purely presentational: all data and callbacks come from props. */
export function SearchResultCard({
  anime,
  isFollowed,
  hasWatchedProgress,
  busy,
  onFollow,
  onUnfollow,
}: SearchResultCardProps) {
  const title = primaryTitle(anime);
  const secondary = secondaryTitle(anime);
  const [confirmUnfollow, setConfirmUnfollow] = useState(false);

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
    <article className="anime-card flex h-full min-w-0 gap-4 rounded-2xl border border-white/[0.06] bg-card p-4 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)]">
      <div className="anime-card__cover relative h-[132px] w-[92px] shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-[#3a2748] to-[#241830]">
        <CoverImage src={anime.coverUrl} fallbackIcon={Tv2} />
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
            disabled={busy || confirmUnfollow}
            aria-busy={busy}
            aria-label={actionLabel}
            onClick={() => {
              if (isFollowed) {
                if (hasWatchedProgress && !confirmUnfollow) {
                  setConfirmUnfollow(true);
                  return;
                }
                setConfirmUnfollow(false);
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
          <Badge variant={statusBadgeVariant(anime.status)}>{ui.anime.status[anime.status]}</Badge>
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

        {isFollowed && confirmUnfollow ? (
          <div
            role="alert"
            className="mt-3 space-y-2 rounded-lg border border-destructive/30 bg-destructive/[0.08] px-3 py-2.5"
          >
            <p className="flex items-start gap-2 text-xs leading-relaxed text-foreground">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-destructive" aria-hidden="true" />
              {ui.details.unfollowProgressWarning}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setConfirmUnfollow(false)}
              >
                {ui.common.cancel}
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => {
                  setConfirmUnfollow(false);
                  onUnfollow(anime);
                }}
              >
                {ui.details.unfollowProgressConfirm}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </article>
  );
}
