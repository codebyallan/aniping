import { Search } from "lucide-react";

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { SearchPage } from "@/pages/SearchPage";
import { ui } from "@/i18n";
import type { AnimeMetadata } from "@/types/domain";

interface GlobalSearchBarProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  followedIds: ReadonlySet<number>;
  watchedProgressById: ReadonlyMap<number, number>;
  onFollow: (anime: AnimeMetadata) => Promise<void>;
  onUnfollow: (id: number) => Promise<void>;
}

export function GlobalSearchBar({
  open,
  onOpenChange,
  followedIds,
  watchedProgressById,
  onFollow,
  onUnfollow,
}: GlobalSearchBarProps) {
  return (
    <>
      <div className="shrink-0 border-b border-white/[0.06] bg-[#1d1427]/75 px-5 py-2.5 lg:px-8">
        <Button
          type="button"
          variant="outline"
          aria-label={ui.globalSearch.triggerLabel}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => onOpenChange(true)}
          className="h-10 w-full justify-start gap-3 border-white/[0.08] bg-white/[0.03] px-3 text-sm font-normal text-muted-foreground hover:bg-white/[0.06] hover:text-foreground focus-visible:ring-2"
        >
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{ui.globalSearch.triggerPlaceholder}</span>
        </Button>
      </div>
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
      >
        <DialogContent className="top-[4vh] max-h-[92vh] max-w-6xl -translate-y-0 p-0">
          <DialogTitle className="sr-only">{ui.globalSearch.dialogTitle}</DialogTitle>
          <div className="max-h-[92vh] overflow-y-auto p-6">
            <SearchPage
              followedIds={followedIds}
              watchedProgressById={watchedProgressById}
              onFollow={onFollow}
              onUnfollow={onUnfollow}
            />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
