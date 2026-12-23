import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

interface CoverImageProps {
  src: string | null;
  fallbackIcon: LucideIcon;
  fallbackClassName?: string;
  loading?: "lazy" | "eager";
}

/**
 * Fills its frame without affecting layout: a skeleton shows until the image
 * loads, then the cover fades in above it.
 */
export function CoverImage({ src, fallbackIcon: FallbackIcon, fallbackClassName, loading = "lazy" }: CoverImageProps) {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const loaded = src !== null && loadedSrc === src;

  useEffect(() => {
    const image = imageRef.current;
    if (src !== null && image !== null && image.complete && image.naturalWidth > 0) {
      setLoadedSrc(src);
    }
  }, [src]);

  if (src === null) {
    return (
      <div
        data-cover-fallback="true"
        className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#3a2748] to-[#241830] text-muted-foreground"
      >
        <FallbackIcon className={cn("size-7", fallbackClassName)} aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="absolute inset-0 bg-gradient-to-br from-[#3a2748] to-[#241830]">
      {!loaded ? <div aria-hidden="true" className="absolute inset-0 animate-pulse bg-white/[0.07]" /> : null}
      <img
        ref={imageRef}
        src={src}
        alt=""
        loading={loading}
        decoding="async"
        referrerPolicy="no-referrer"
        data-loaded={loaded ? "true" : "false"}
        onLoad={() => {
          setLoadedSrc(src);
        }}
        className={cn(
          "relative h-full w-full object-cover opacity-0 transition-opacity duration-[var(--motion-duration-base)] ease-[var(--motion-ease-out)] motion-reduce:transition-none",
          loaded && "opacity-100",
        )}
      />
    </div>
  );
}
