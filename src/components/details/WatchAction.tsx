import { ExternalLink, Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ui } from "@/i18n";
import { openExternalUrl } from "@/services/native";
import { resolveWatchLink } from "@/services/watchLink";
import type { Anime } from "@/types/domain";

interface WatchActionProps {
  anime: Anime;
  preferredPlatforms: readonly string[];
}

/**
 * Watch button following the link priority (D7): manual link, matching
 * streaming episode by preferred platform, or the AniList series page.
 */
export function WatchAction({ anime, preferredPlatforms }: WatchActionProps) {
  const watchLink = useMemo(
    () => resolveWatchLink(anime, preferredPlatforms),
    [anime, preferredPlatforms],
  );
  const [opening, setOpening] = useState(false);

  if (watchLink === null) {
    return <p className="text-sm text-muted-foreground">{ui.details.noWatchLink}</p>;
  }

  const link = watchLink;
  const label = link.source === "series" ? ui.details.openPlatform : ui.details.watchEpisode;
  let sourceText: string;
  if (link.source === "manual") {
    sourceText = ui.details.watchSourceManual;
  } else if (link.source === "series") {
    sourceText = ui.details.watchSourceSeries;
  } else if (link.site !== null) {
    sourceText = ui.details.watchSourceStreaming(link.site);
  } else {
    sourceText = ui.details.watchSourceStreamingUnknown;
  }

  async function handleOpen(): Promise<void> {
    setOpening(true);
    try {
      await openExternalUrl(link.url);
    } catch (cause: unknown) {
      console.error("Failed to open watch link", cause);
      toast.error(ui.details.openingLink);
    } finally {
      setOpening(false);
    }
  }

  return (
    <div>
      <Button
        type="button"
        size="lg"
        className="w-full"
        disabled={opening}
        aria-busy={opening}
        onClick={() => {
          void handleOpen();
        }}
      >
        {opening ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : (
          <ExternalLink aria-hidden="true" />
        )}
        {label}
      </Button>
      <p className="mt-2 text-center text-xs text-muted-foreground">{sourceText}</p>
    </div>
  );
}
