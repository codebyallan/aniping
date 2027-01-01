import { Pencil } from "lucide-react";
import type { ReactNode } from "react";

import { FollowingCard } from "@/components/home/FollowingCard";
import { SeriesActionsMenu } from "@/components/following/SeriesActionsMenu";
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
  return (
    <div className="relative min-w-0 before:absolute before:inset-x-1 before:top-1 before:bottom-1 before:z-0 before:rounded-2xl before:border before:border-white/[0.06] before:bg-card/70 before:shadow-[0_18px_40px_-24px_rgba(0,0,0,0.8)]">
      <FollowingCard
        groupCard={{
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
          children,
        }}
        actionMenu={
          onEdit === undefined ? undefined : (
            <SeriesActionsMenu
              actions={[
                {
                  label: ui.following.editGroup(title),
                  icon: Pencil,
                  onSelect: onEdit,
                },
              ]}
            />
          )
        }
        className="relative z-10"
      />
    </div>
  );
}
