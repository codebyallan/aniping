import { Star } from "lucide-react";
import { useState, type DragEvent, type MouseEvent, type PointerEvent } from "react";
import { toast } from "sonner";

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ui } from "@/i18n";
import { cn } from "@/lib/utils";

interface FavoriteButtonProps {
  title: string;
  isFavorite: boolean;
  revealOnHover?: boolean;
  className?: string;
  onToggle: (nextFavorite: boolean) => Promise<void>;
}

/** Star toggle readable over any cover artwork, isolated from card open and drag handlers. */
export function FavoriteButton({
  title,
  isFavorite,
  revealOnHover = false,
  className,
  onToggle,
}: FavoriteButtonProps) {
  const [busy, setBusy] = useState(false);
  const [previousFavorite, setPreviousFavorite] = useState(isFavorite);
  const [popKey, setPopKey] = useState(0);

  if (previousFavorite !== isFavorite) {
    setPreviousFavorite(isFavorite);
    setPopKey((key) => key + 1);
  }

  const label = isFavorite ? ui.favorites.removeFor(title) : ui.favorites.addFor(title);
  const tooltip = isFavorite ? ui.favorites.remove : ui.favorites.add;

  function stopParentInteraction(event: MouseEvent<HTMLButtonElement> | PointerEvent<HTMLButtonElement>): void {
    event.stopPropagation();
  }

  function handleDragStart(event: DragEvent<HTMLButtonElement>): void {
    event.preventDefault();
    event.stopPropagation();
  }

  async function handleClick(event: MouseEvent<HTMLButtonElement>): Promise<void> {
    event.stopPropagation();
    setBusy(true);
    try {
      await onToggle(!isFavorite);
    } catch (cause: unknown) {
      console.error("Failed to update favorite state", cause);
      toast.error(ui.favorites.updateError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={label}
            aria-pressed={isFavorite}
            aria-busy={busy}
            disabled={busy}
            onMouseDown={stopParentInteraction}
            onPointerDown={stopParentInteraction}
            onDragStart={handleDragStart}
            onClick={(event) => {
              void handleClick(event);
            }}
            className={cn(
              "motion-control motion-press inline-flex size-8 items-center justify-center rounded-full border shadow-md outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[#100b14] disabled:pointer-events-none disabled:opacity-60",
              isFavorite
                ? "border-amber-300/60 bg-[#100b14]/90 text-amber-400 opacity-100 hover:border-amber-300/90 hover:bg-[#1a1220]/95 hover:text-amber-300"
                : "border-white/25 bg-[#100b14]/85 text-white hover:border-primary/60 hover:bg-[#1a1220]/95 hover:text-primary",
              !isFavorite &&
                revealOnHover &&
                "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100",
              className,
            )}
          >
            <Star
              key={popKey}
              className={cn(
                "size-4 shrink-0",
                popKey > 0 && "animate-star-pop",
                isFavorite && "fill-current",
              )}
              aria-hidden="true"
            />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom" align="end" sideOffset={6}>
          {tooltip}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
