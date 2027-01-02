import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { SearchPage } from "@/pages/SearchPage";
import type { AnimeMetadata } from "@/types/domain";
import { ui } from "@/i18n";

interface GlobalSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialQuery: string;
  followedIds: ReadonlySet<number>;
  watchedProgressById: ReadonlyMap<number, number>;
  onFollow: (anime: AnimeMetadata) => Promise<void>;
  onUnfollow: (id: number) => Promise<void>;
}

export function GlobalSearchDialog({
  open,
  onOpenChange,
  initialQuery,
  followedIds,
  watchedProgressById,
  onFollow,
  onUnfollow,
}: GlobalSearchDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[4vh] max-h-[92vh] max-w-6xl -translate-y-0 p-0">
        <DialogTitle className="sr-only">{ui.globalSearch.dialogTitle}</DialogTitle>
        <div className="max-h-[92vh] overflow-y-auto p-6">
          <SearchPage
            initialQuery={initialQuery}
            followedIds={followedIds}
            watchedProgressById={watchedProgressById}
            onFollow={onFollow}
            onUnfollow={onUnfollow}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
