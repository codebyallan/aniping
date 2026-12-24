import type * as React from "react";

import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  const reducedMotion = usePrefersReducedMotion();

  return (
    <div
      aria-hidden="true"
      className={cn("rounded-lg bg-white/[0.07]", !reducedMotion && "animate-pulse", className)}
      {...props}
    />
  );
}

export { Skeleton };
