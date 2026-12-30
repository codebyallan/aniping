import { CheckCircle2, RotateCcw, Star, Tv2 } from "lucide-react";

import { CoverImage } from "@/components/CoverImage";
import { FavoriteButton } from "@/components/FavoriteButton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ui } from "@/i18n";
import { primaryTitle, secondaryTitle } from "@/lib/anime";
import { formatCalendarDate } from "@/lib/datetime";
import type { Anime } from "@/types/domain";

interface CompletedCardProps {
  anime: Anime;
  busy: boolean;
  onOpenDetails: (anime: Anime) => void;
  onToggleFavorite: (id: number, isFavorite: boolean) => Promise<void>;
  onRemove: (id: number) => Promise<void>;
}

/** One completed anime card with completion date, favorite and remove actions. */
export function CompletedCard({
  anime,
  busy,
  onOpenDetails,
  onToggleFavorite,
  onRemove,
}: CompletedCardProps) {
  const title = primaryTitle(anime);
  const secondary = secondaryTitle(anime);

  return (
    <article className="anime-card relative flex h-full min-w-0 flex-col rounded-2xl border border-white/[0.06] bg-card p-4 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)]">
      <div className="flex min-w-0 gap-4">
        <div className="anime-card__cover relative h-[132px] w-[92px] shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-[#3a2748] to-[#241830]">
          <CoverImage src={anime.coverUrl} fallbackIcon={Tv2} />
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-w-0 items-start gap-1">
            <h2 className="line-clamp-2 min-w-0 flex-1 text-[15px] leading-snug font-semibold text-foreground">
              {title}
            </h2>
            <FavoriteButton
              title={title}
              isFavorite={anime.isFavorite}
              className="relative z-20 -mt-1 -mr-1 size-8 shrink-0"
              onToggle={(nextFavorite) => onToggleFavorite(anime.id, nextFavorite)}
            />
          </div>
          {secondary !== null ? (
            <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{secondary}</p>
          ) : null}

          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <Badge variant="success" className="px-2 py-0 text-[10px]">
              <CheckCircle2 className="size-3" aria-hidden="true" />
              {ui.completed.completedBadge}
            </Badge>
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

      <div className="relative z-20 mt-3 flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-xs text-muted-foreground">
          {anime.completedAt !== null
            ? ui.completed.completedOn(formatCalendarDate(anime.completedAt))
            : null}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          aria-busy={busy}
          aria-label={ui.completed.removeAction(title)}
          onClick={() => {
            void onRemove(anime.id);
          }}
        >
          <RotateCcw aria-hidden="true" />
          <span>{ui.details.removeFromCompleted}</span>
        </Button>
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
