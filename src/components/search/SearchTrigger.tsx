import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ui } from "@/i18n";
import { cn } from "@/lib/utils";

interface SearchTriggerProps {
  open: boolean;
  onOpen: () => void;
  className?: string;
}

export function SearchTrigger({ open, onOpen, className }: SearchTriggerProps) {
  return (
    <Button
      type="button"
      variant="outline"
      aria-label={ui.globalSearch.triggerLabel}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-keyshortcuts="Control+K"
      onClick={onOpen}
      className={cn(
        "h-7 w-full min-w-0 justify-start gap-2 rounded-lg border-white/[0.1] bg-white/[0.04] px-3 text-xs font-normal text-muted-foreground hover:bg-white/[0.08] hover:text-foreground focus-visible:ring-2",
        className,
      )}
    >
      <Search className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-left">
        {ui.globalSearch.triggerPlaceholder}
      </span>
      <kbd className="shrink-0 rounded border border-white/[0.12] bg-black/10 px-1.5 py-0.5 font-mono text-[10px] leading-none text-muted-foreground">
        {ui.quickSearch.shortcutHint}
      </kbd>
    </Button>
  );
}
