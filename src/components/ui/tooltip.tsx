import { Slot } from "@radix-ui/react-slot";
import {
  createContext,
  useCallback,
  useContext,
  useId,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/utils";

interface TooltipProviderProps {
  children: ReactNode;
}

function TooltipProvider({ children }: TooltipProviderProps) {
  return <>{children}</>;
}

interface TooltipPosition {
  top: number;
  bottom: number;
  left: number;
  right: number;
  height: number;
}

interface TooltipContextValue {
  open: boolean;
  disabled: boolean;
  contentId: string;
  position: TooltipPosition | null;
  show: (element: HTMLElement) => void;
  hide: () => void;
}

const TooltipContext = createContext<TooltipContextValue | null>(null);

function useTooltipContext(): TooltipContextValue {
  const context = useContext(TooltipContext);
  if (context === null) {
    throw new Error("Tooltip components must be used within a Tooltip");
  }
  return context;
}

interface TooltipProps {
  children: ReactNode;
  disabled?: boolean;
}

function Tooltip({ children, disabled = false }: TooltipProps) {
  const contentId = useId();
  const [open, setOpen] = useState(false);
  const [prevDisabled, setPrevDisabled] = useState(disabled);
  const [position, setPosition] = useState<TooltipPosition | null>(null);

  if (prevDisabled !== disabled) {
    setPrevDisabled(disabled);
    if (disabled) {
      setOpen(false);
    }
  }

  const show = useCallback(
    (element: HTMLElement) => {
      if (disabled) {
        return;
      }
      const rect = element.getBoundingClientRect();
      setPosition({
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
        height: rect.height,
      });
      setOpen(true);
    },
    [disabled],
  );

  const hide = useCallback(() => {
    setOpen(false);
  }, []);

  return (
    <TooltipContext.Provider value={{ open: open && !disabled, disabled, contentId, position, show, hide }}>
      {children}
    </TooltipContext.Provider>
  );
}

interface TooltipTriggerProps {
  asChild?: boolean;
  children: ReactNode;
  className?: string;
}

function TooltipTrigger({ asChild = false, children, className }: TooltipTriggerProps) {
  const { open, disabled, contentId, show, hide } = useTooltipContext();
  const Comp = asChild ? Slot : "span";

  const handleMouseEnter = (event: MouseEvent<HTMLElement>) => {
    show(event.currentTarget);
  };

  const handleMouseLeave = () => {
    hide();
  };

  const handleFocus = (event: FocusEvent<HTMLElement>) => {
    show(event.currentTarget);
  };

  const handleBlur = () => {
    hide();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") {
      hide();
    }
  };

  const handleClick = () => {
    hide();
  };

  return (
    <Comp
      aria-describedby={open && !disabled ? contentId : undefined}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      onClick={handleClick}
      className={className}
    >
      {children}
    </Comp>
  );
}

interface TooltipContentProps {
  children: ReactNode;
  side?: "right" | "bottom";
  align?: "start" | "end";
  sideOffset?: number;
  className?: string;
}

function TooltipContent({
  children,
  side = "right",
  align = "start",
  sideOffset = 10,
  className,
}: TooltipContentProps) {
  const { open, disabled, contentId, position } = useTooltipContext();

  if (!open || disabled || position === null || typeof document === "undefined") {
    return null;
  }

  const style =
    side === "bottom"
      ? {
          top: position.bottom + sideOffset,
          left: align === "end" ? position.right : position.left,
        }
      : {
          top: position.top + position.height / 2,
          left: position.right + sideOffset,
        };

  return createPortal(
    <div
      id={contentId}
      role="tooltip"
      data-side={side}
      data-state="open"
      style={style}
      className={cn(
        "pointer-events-none fixed z-[80] whitespace-nowrap rounded-lg border border-border bg-popover px-2.5 py-1.5 text-xs font-medium text-popover-foreground shadow-xl",
        side === "right" && "-translate-y-1/2",
        side === "bottom" && align === "end" && "-translate-x-full",
        className,
      )}
    >
      {children}
    </div>,
    document.body,
  );
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
