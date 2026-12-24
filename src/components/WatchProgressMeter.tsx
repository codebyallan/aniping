import { ui } from "@/i18n";
import { cn } from "@/lib/utils";

interface WatchProgressMeterProps {
  watched: number;
  max: number | null;
  valueText?: string;
  className?: string;
}

/** Accessible horizontal progress bar used by cards and the details sheet. */
export function WatchProgressMeter({
  watched,
  max,
  valueText,
  className,
}: WatchProgressMeterProps) {
  const safeMax = max !== null && max > 0 ? max : null;
  const value = safeMax !== null ? Math.min(Math.max(0, watched), safeMax) : 0;
  const percent = safeMax !== null ? Math.min(100, Math.round((value / safeMax) * 100)) : 0;

  return (
    <div
      role="progressbar"
      aria-label={ui.anime.watchProgressLabel}
      aria-valuemin={0}
      aria-valuemax={safeMax ?? undefined}
      aria-valuenow={safeMax !== null ? value : undefined}
      aria-valuetext={valueText}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]", className)}
    >
      <div
        className="h-full rounded-full bg-primary transition-[width]"
        style={{ width: `${String(percent)}%` }}
      />
    </div>
  );
}
