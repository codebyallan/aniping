import { LogOut, Pencil } from "lucide-react";
import { useState } from "react";

import { FollowingCard } from "@/components/home/FollowingCard";
import { SeriesActionsMenu } from "@/components/following/SeriesActionsMenu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ui } from "@/i18n";
import { primaryTitle } from "@/lib/anime";
import type { Anime } from "@/types/domain";

interface SeriesGroupCardProps {
  title: string;
  seasons: readonly { anime: Anime; completed: boolean }[];
  nowMs: number;
  seasonCount: number;
  completedCount: number;
  totalCount: number;
  pendingCount: number;
  nextEpisode: string | null;
  onOpenDetails: (anime: Anime) => void;
  onToggleFavorite: (id: number, isFavorite: boolean) => Promise<void>;
  onMoveOutFromGroup: (animeId: number) => void;
  onEdit?: () => void;
}

const RESPONSIVE_CARD_GRID_STYLE = {
  gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
};

export function SeriesGroupCard({
  title,
  seasons,
  nowMs,
  seasonCount,
  completedCount,
  totalCount,
  pendingCount,
  nextEpisode,
  onOpenDetails,
  onToggleFavorite,
  onMoveOutFromGroup,
  onEdit,
}: SeriesGroupCardProps) {
  const [open, setOpen] = useState(false);
  const covers = seasons.map(({ anime }) => ({ id: anime.id, coverUrl: anime.coverUrl }));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <div className="relative h-full min-w-0 before:absolute before:inset-x-1 before:top-1 before:bottom-1 before:z-0 before:rounded-2xl before:border before:border-white/[0.06] before:bg-card/70 before:shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)]">
        <FollowingCard
          groupCard={{
            title,
            covers,
            seasonCount,
            completedCount,
            totalCount,
            pendingCount,
            nextEpisode,
          }}
          className="relative z-10"
        />
      </div>

      <DialogContent className="top-1/2 h-[min(82dvh,60rem)] max-h-[calc(100dvh-3rem)] max-w-5xl -translate-y-1/2 p-0 max-sm:top-9 max-sm:left-0 max-sm:h-[calc(100dvh-2.25rem)] max-sm:max-h-none max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none">
        <DialogHeader className="shrink-0 gap-2 border-b border-white/[0.08] px-5 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-4 pr-12">
            <DialogTitle className="min-w-0 truncate text-xl">{title}</DialogTitle>
            {onEdit === undefined ? null : (
              <div className="group shrink-0">
                <SeriesActionsMenu
                  label={ui.following.groupActions}
                  actions={[
                    {
                      label: ui.following.editGroup(title),
                      icon: Pencil,
                      onSelect: onEdit,
                    },
                  ]}
                />
              </div>
            )}
          </div>
          <DialogDescription>{ui.following.groupDialogDescription}</DialogDescription>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span>{ui.following.pendingCount(pendingCount)}</span>
            <span>{ui.following.completedCount(completedCount, totalCount)}</span>
          </div>
        </DialogHeader>

        <ScrollArea className="min-h-0 flex-1" viewportClassName="p-4 sm:p-6">
          <div
            role="list"
            aria-label={ui.following.seasonListLabel}
            className="grid items-start gap-4"
            style={RESPONSIVE_CARD_GRID_STYLE}
          >
            {seasons.map(({ anime, completed }) => (
              <div key={anime.id} role="listitem" className="min-w-0">
                <FollowingCard
                  anime={anime}
                  nowMs={nowMs}
                  layout="grid"
                  completed={completed}
                  onOpenDetails={onOpenDetails}
                  onToggleFavorite={onToggleFavorite}
                  actionMenu={
                    <SeriesActionsMenu
                      actions={[
                        {
                          label: ui.following.moveOutOfGroup(primaryTitle(anime)),
                          icon: LogOut,
                          onSelect: () => {
                            onMoveOutFromGroup(anime.id);
                          },
                        },
                      ]}
                    />
                  }
                  className="h-[420px]"
                />
              </div>
            ))}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
