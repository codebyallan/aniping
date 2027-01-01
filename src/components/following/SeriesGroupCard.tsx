import { ChevronDown, ChevronRight, MoreHorizontal, Tv2 } from "lucide-react";
import type { ReactNode } from "react";

import { CoverImage } from "@/components/CoverImage";
import { Card } from "@/components/ui/card";
import { ui } from "@/i18n";

export interface SeriesGroupCardProps {
  groupId: string;
  title: string;
  covers: readonly { id: number; coverUrl: string | null }[];
  seasonCount: number;
  completedCount: number;
  totalCount: number;
  pendingCount: number;
  nextEpisode: string | null;
  expanded: boolean;
  onToggle: () => void;
  onEdit?: () => void;
  children: ReactNode;
}

export function SeriesGroupCard({
  groupId,
  title,
  covers,
  seasonCount,
  completedCount,
  totalCount,
  pendingCount,
  nextEpisode,
  expanded,
  onToggle,
  onEdit,
  children,
}: SeriesGroupCardProps) {
  const detailsId = `series-group-${groupId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-4 p-4 text-left outline-none transition-colors hover:bg-white/[0.03] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <span className="relative flex h-20 w-24 shrink-0 items-center justify-center">
            {covers.slice(0, 3).map((cover, index) => (
              <span
                key={cover.id}
                className="absolute h-[68px] w-12 overflow-hidden rounded-lg border border-white/20 shadow-lg"
                style={{ left: `${String(index * 24)}px`, zIndex: covers.length - index }}
              >
                <CoverImage src={cover.coverUrl} fallbackIcon={Tv2} />
              </span>
            ))}
          </span>

          <span className="min-w-0 flex-1">
            <span className="block truncate text-base font-semibold text-foreground">{title}</span>
            <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>{ui.following.seasonCount(seasonCount)}</span>
              <span>{ui.following.pendingCount(pendingCount)}</span>
              <span>{ui.following.completedCount(completedCount, totalCount)}</span>
            </span>
            {nextEpisode !== null ? (
              <span className="mt-1.5 block truncate text-xs font-medium text-primary">{nextEpisode}</span>
            ) : null}
          </span>
          {expanded ? (
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          ) : (
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
        </button>
        {onEdit === undefined ? null : (
          <button
            type="button"
            aria-label={ui.following.editGroup(title)}
            onClick={onEdit}
            className="mr-3 inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-white/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MoreHorizontal aria-hidden="true" />
          </button>
        )}
      </div>
      <div
        id={detailsId}
        hidden={!expanded}
        className="border-t border-white/[0.06] p-4"
      >
        {children}
      </div>
    </Card>
  );
}
