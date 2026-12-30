import { BellOff, CheckCircle2, Star, Tv2 } from "lucide-react";

import { CoverImage } from "@/components/CoverImage";
import { ui } from "@/i18n";
import { primaryTitle } from "@/lib/anime";
import type { Anime } from "@/types/domain";

interface UnscheduledSectionProps {
  animeList: readonly Anime[];
  onOpenDetails: (anime: Anime) => void;
}

/** Displays followed, non-completed anime that have no confirmed airing time. */
export function UnscheduledSection({ animeList, onOpenDetails }: UnscheduledSectionProps) {
  if (animeList.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="schedule-unscheduled-heading" className="mt-8">
      <div className="mb-3">
        <h2
          id="schedule-unscheduled-heading"
          className="text-base font-semibold text-foreground"
        >
          {ui.schedule.unscheduledTitle}
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{ui.schedule.unscheduledSubtitle}</p>
      </div>

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {animeList.map((anime) => {
          const title = primaryTitle(anime);
          return (
            <li key={anime.id}>
              <button
                type="button"
                aria-label={ui.schedule.openUnscheduledItem(title)}
                onClick={() => {
                  onOpenDetails(anime);
                }}
                className="flex w-full min-w-0 items-center gap-3 rounded-2xl border border-white/[0.06] bg-card p-3 text-left outline-none transition-colors hover:border-primary/45 hover:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="relative h-14 w-10 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-[#3a2748] to-[#241830]">
                  <CoverImage src={anime.coverUrl} fallbackIcon={Tv2} fallbackClassName="size-4" />
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">{title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {ui.anime.status[anime.status]}
                  </p>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                    {anime.isFavorite ? (
                      <span
                        role="img"
                        aria-label={ui.schedule.favorite}
                        title={ui.schedule.favorite}
                        className="text-amber-400"
                      >
                        <Star className="size-3.5 fill-current" aria-hidden="true" />
                      </span>
                    ) : null}
                    {anime.notificationsMuted ? (
                      <span
                        role="img"
                        aria-label={ui.schedule.muted}
                        title={ui.schedule.muted}
                      >
                        <BellOff className="size-3.5" aria-hidden="true" />
                      </span>
                    ) : null}
                    {anime.lastWatchedEpisode > 0 ? (
                      <span className="inline-flex items-center gap-1 text-success">
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        <span>{ui.schedule.episodeShort(anime.lastWatchedEpisode)}</span>
                      </span>
                    ) : null}
                  </div>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
