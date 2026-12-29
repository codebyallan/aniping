import { Check, Loader2, Plus, Tv2 } from "lucide-react";

import { CoverImage } from "@/components/CoverImage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CommandItem } from "@/components/ui/command";
import { ui } from "@/i18n";
import { primaryTitle, secondaryTitle, statusBadgeVariant } from "@/lib/anime";
import type { AnimeMetadata } from "@/types/domain";

interface QuickSearchItemProps {
  value: string;
  anime: AnimeMetadata;
  isFollowed: boolean;
  showFollowControl?: boolean;
  followPending?: boolean;
  onSelect: () => void;
  onFollow?: (anime: AnimeMetadata) => void;
}

/** Compact anime row inside the quick search palette. */
export function QuickSearchItem({
  value,
  anime,
  isFollowed,
  showFollowControl = false,
  followPending = false,
  onSelect,
  onFollow,
}: QuickSearchItemProps) {
  const title = primaryTitle(anime);
  const secondary = secondaryTitle(anime);
  const meta: string[] = [];
  if (anime.seasonYear !== null) {
    meta.push(String(anime.seasonYear));
  }
  if (anime.format !== null) {
    meta.push(ui.anime.format[anime.format]);
  }

  return (
    <CommandItem value={value} onSelect={onSelect} className="gap-3 py-2">
      <div className="relative h-11 w-8 shrink-0 overflow-hidden rounded-md bg-gradient-to-br from-[#3a2748] to-[#241830]">
        <CoverImage src={anime.coverUrl} fallbackIcon={Tv2} fallbackClassName="size-3.5" />
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{title}</p>
        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted-foreground">
          {secondary !== null ? <span className="truncate">{secondary}</span> : null}
          {secondary !== null && meta.length > 0 ? <span aria-hidden="true">•</span> : null}
          {meta.length > 0 ? <span className="shrink-0">{meta.join(" • ")}</span> : null}
        </div>
      </div>

      <Badge variant={statusBadgeVariant(anime.status)} className="hidden shrink-0 sm:inline-flex">
        {ui.anime.status[anime.status]}
      </Badge>

      {showFollowControl ? (
        isFollowed ? (
          <span className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2.5 text-xs font-semibold text-primary">
            <Check className="size-3.5" aria-hidden="true" />
            <span>{ui.common.following}</span>
          </span>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={followPending}
            aria-busy={followPending}
            aria-label={ui.quickSearch.followAction(title)}
            onPointerDown={(event) => {
              event.stopPropagation();
            }}
            onClick={(event) => {
              event.stopPropagation();
              onFollow?.(anime);
            }}
            className="h-7 shrink-0 gap-1 px-2.5 text-xs"
          >
            {followPending ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="size-3.5" aria-hidden="true" />
            )}
            <span>{ui.common.follow}</span>
          </Button>
        )
      ) : null}
    </CommandItem>
  );
}
