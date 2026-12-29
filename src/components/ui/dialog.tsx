import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import * as m from "motion/react-m";
import type * as React from "react";

import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { ui } from "@/i18n";
import { motionTween } from "@/lib/motion";
import { cn } from "@/lib/utils";

const OVERLAY_TRANSITION = motionTween("fast");
const CONTENT_TRANSITION = motionTween("fast");
const OVERLAY_INITIAL = { opacity: 0 };
const OVERLAY_VISIBLE = { opacity: 1 };
const CONTENT_INITIAL = { opacity: 0, scale: 0.97, y: -8 };
const CONTENT_VISIBLE = { opacity: 1, scale: 1, y: 0 };
const CONTENT_REDUCED_INITIAL = { opacity: 0 };
const CONTENT_REDUCED_VISIBLE = { opacity: 1 };

function Dialog({ ...props }: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger({ ...props }: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay asChild {...props}>
      <m.div
        data-slot="dialog-overlay"
        className={cn("fixed inset-x-0 top-9 bottom-0 z-[70] bg-black/65 backdrop-blur-[2px]", className)}
        initial={OVERLAY_INITIAL}
        animate={OVERLAY_VISIBLE}
        transition={OVERLAY_TRANSITION}
      />
    </DialogPrimitive.Overlay>
  );
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean;
}) {
  const reducedMotion = usePrefersReducedMotion();

  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content asChild {...props}>
        <m.div
          data-slot="dialog-content"
          className={cn(
            "fixed top-[14vh] left-1/2 z-[71] flex w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 flex-col overflow-hidden rounded-2xl border border-white/10 bg-popover text-popover-foreground shadow-[0_28px_80px_-20px_rgba(0,0,0,0.9)] outline-hidden",
            className,
          )}
          initial={reducedMotion ? CONTENT_REDUCED_INITIAL : CONTENT_INITIAL}
          animate={reducedMotion ? CONTENT_REDUCED_VISIBLE : CONTENT_VISIBLE}
          transition={CONTENT_TRANSITION}
        >
          {children}
          {showCloseButton ? (
            <DialogPrimitive.Close
              data-slot="dialog-close"
              className="motion-control motion-press absolute top-3.5 right-3.5 inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground outline-hidden hover:bg-white/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={ui.common.close}
            >
              <X className="size-4" aria-hidden="true" />
            </DialogPrimitive.Close>
          ) : null}
        </m.div>
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="dialog-header" className={cn("flex flex-col gap-1.5", className)} {...props} />
  );
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn("flex items-center justify-end gap-2", className)}
      {...props}
    />
  );
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg font-semibold text-foreground", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
