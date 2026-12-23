import * as SheetPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import * as m from "motion/react-m";
import type * as React from "react";

import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { ui } from "@/i18n";
import { motionTokens, motionTween } from "@/lib/motion";
import { cn } from "@/lib/utils";

const Sheet = SheetPrimitive.Root;
const SheetTrigger = SheetPrimitive.Trigger;
const SheetClose = SheetPrimitive.Close;

function SheetOverlay({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Overlay>) {
  return (
    <SheetPrimitive.Overlay asChild {...props}>
      <m.div
        className={cn("fixed inset-x-0 top-9 bottom-0 z-50 bg-black/65", className)}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={motionTween("fast")}
      />
    </SheetPrimitive.Overlay>
  );
}

function SheetContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & { showCloseButton?: boolean }) {
  const reducedMotion = usePrefersReducedMotion();
  const slideDistance = motionTokens.distancePx.sheet;

  return (
    <SheetPrimitive.Portal>
      <SheetOverlay />
      <SheetPrimitive.Content asChild {...props}>
        <m.div
          className={cn(
            "fixed top-9 right-0 bottom-0 z-50 flex h-auto w-full max-w-[560px] flex-col border-l border-white/[0.08] bg-[#1f1629] shadow-[-24px_0_60px_-20px_rgba(0,0,0,0.8)] outline-none",
            className,
          )}
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, x: slideDistance }}
          animate={reducedMotion ? { opacity: 1 } : { opacity: 1, x: 0 }}
          transition={motionTween("base")}
        >
          {children}
          {showCloseButton ? (
            <SheetPrimitive.Close
              className="motion-control motion-press absolute top-4 right-4 z-10 inline-flex size-9 items-center justify-center rounded-full border border-white/10 bg-black/40 text-foreground/90 outline-none hover:bg-black/60 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={ui.common.close}
            >
              <X className="size-4" />
            </SheetPrimitive.Close>
          ) : null}
        </m.div>
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  );
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-1.5", className)} {...props} />;
}

function SheetTitle({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return <SheetPrimitive.Title className={cn("text-lg font-semibold text-foreground", className)} {...props} />;
}

function SheetDescription({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Description>) {
  return <SheetPrimitive.Description className={cn("text-sm text-muted-foreground", className)} {...props} />;
}

export { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetOverlay, SheetTitle, SheetTrigger };
