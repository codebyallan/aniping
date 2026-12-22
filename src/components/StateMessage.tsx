import type { LucideIcon } from "lucide-react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { ui } from "@/i18n";
import { cn } from "@/lib/utils";

export type EmptyStateAnimation = "bell" | "search" | "tv" | "calendar";

interface EmptyStateProps {
  icon: LucideIcon;
  animation: EmptyStateAnimation;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

const EMPTY_STATE_ANIMATION_CLASSES: Record<EmptyStateAnimation, string> = {
  bell: "animate-empty-state-bell",
  search: "animate-empty-state-search",
  tv: "animate-empty-state-tv",
  calendar: "animate-empty-state-calendar",
};

export function EmptyState({ icon: Icon, animation, title, description, action, className }: EmptyStateProps) {
  const [documentVisible, setDocumentVisible] = useState(
    () => typeof document === "undefined" || document.visibilityState === "visible",
  );

  useEffect(() => {
    const updateVisibility = () => {
      setDocumentVisible(document.visibilityState === "visible");
    };
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  }, []);

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-12 text-center",
        className,
      )}
    >
      <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Icon
          className={cn("size-6", documentVisible && EMPTY_STATE_ANIMATION_CLASSES[animation])}
          aria-hidden="true"
        />
      </div>
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorState({
  title = ui.common.errorTitle,
  description = ui.common.unexpectedError,
  onRetry,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-destructive/20 bg-destructive/[0.06] px-6 py-10 text-center",
        className,
      )}
    >
      <div className="mb-3 flex size-11 items-center justify-center rounded-2xl bg-destructive/15 text-destructive">
        <AlertTriangle className="size-5" aria-hidden="true" />
      </div>
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">{description}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-5">
          <RefreshCw aria-hidden="true" />
          {ui.common.retry}
        </Button>
      ) : null}
    </div>
  );
}
