import { MoreHorizontal, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";

import { ui } from "@/i18n";

export interface SeriesCardAction {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
}

interface SeriesActionsMenuProps {
  actions: readonly SeriesCardAction[];
  label?: string;
}

export function SeriesActionsMenu({
  actions,
  label = ui.following.cardActions,
}: SeriesActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const firstActionRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) {
      firstActionRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    window.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => {
      window.removeEventListener("pointerdown", closeOnOutsidePointer);
    };
  }, [open]);

  function selectAction(event: MouseEvent<HTMLButtonElement>, action: SeriesCardAction): void {
    event.stopPropagation();
    action.onSelect();
    setOpen(false);
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => {
          setOpen((previous) => !previous);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className="motion-control motion-press flex size-8 cursor-pointer list-none items-center justify-center rounded-full border border-white/25 bg-[#100b14]/85 text-white opacity-0 shadow-md outline-none hover:border-primary/60 hover:bg-[#1a1220]/95 hover:text-primary focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-[#100b14] group-hover:opacity-100 group-focus-within:opacity-100 [&::-webkit-details-marker]:hidden"
      >
        <MoreHorizontal className="size-4" aria-hidden="true" />
      </button>
      {open ? (
        <div
          className="absolute top-10 right-0 z-50 min-w-48 rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-2xl"
          onKeyDown={handleMenuKeyDown}
        >
          {actions.map((action, index) => {
            const Icon = action.icon;
            return (
              <button
                key={action.label}
                ref={index === 0 ? firstActionRef : undefined}
                type="button"
                onClick={(event) => {
                  selectAction(event, action);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-foreground outline-none hover:bg-primary/15 focus-visible:bg-primary/15 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>{action.label}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
