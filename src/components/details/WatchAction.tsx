import { ExternalLink, Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ui } from "@/i18n";
import { openExternalUrl } from "@/services/native";
import { isSafeHttpsUrl } from "@/services/url";
import { normalizePlatformName, orderPlatformLinks, resolveLatestEpisodeLink } from "@/services/watchLink";
import type { Anime } from "@/types/domain";

interface WatchActionProps {
  anime: Anime;
  preferredPlatforms: readonly string[];
  platformSettingsAvailable: boolean;
}

export function WatchAction({
  anime,
  preferredPlatforms,
  platformSettingsAvailable,
}: WatchActionProps) {
  const [showOtherPlatforms, setShowOtherPlatforms] = useState(false);
  const latestEpisodeLink = useMemo(
    () => (platformSettingsAvailable ? resolveLatestEpisodeLink(anime, preferredPlatforms) : null),
    [anime, platformSettingsAvailable, preferredPlatforms],
  );
  const platformLinks = useMemo(
    () =>
      platformSettingsAvailable
        ? orderPlatformLinks(anime.platformLinks, preferredPlatforms, {
            includeUnchecked: showOtherPlatforms,
          })
        : [],
    [anime.platformLinks, platformSettingsAvailable, preferredPlatforms, showOtherPlatforms],
  );
  const [openingUrl, setOpeningUrl] = useState<string | null>(null);

  const manualUrl =
    anime.manualWatchUrl !== null && isSafeHttpsUrl(anime.manualWatchUrl) ? anime.manualWatchUrl : null;
  const aniListUrl = isAniListSiteUrl(anime.siteUrl) ? anime.siteUrl : null;

  async function handleOpen(url: string): Promise<void> {
    setOpeningUrl(url);
    try {
      await openExternalUrl(url);
    } catch (cause: unknown) {
      console.error("Failed to open watch link", cause);
      toast.error(ui.details.openingLink);
    } finally {
      setOpeningUrl(null);
    }
  }

  function renderOpenButton(url: string, label: string, secondary = false) {
    const opening = openingUrl === url;
    return (
      <Button
        type="button"
        variant={secondary ? "outline" : "default"}
        className="w-full justify-start"
        disabled={openingUrl !== null}
        aria-busy={opening}
        onClick={() => {
          void handleOpen(url);
        }}
      >
        {opening ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ExternalLink aria-hidden="true" />}
        {label}
      </Button>
    );
  }

  return (
    <section aria-label={ui.details.watchLinksLabel} className="space-y-2">
      {manualUrl !== null ? (
        <div>
          {renderOpenButton(manualUrl, ui.details.openManualLink)}
          <p className="mt-1 text-xs text-muted-foreground">{ui.details.watchSourceManual}</p>
        </div>
      ) : null}

      {latestEpisodeLink !== null ? (
        <div>
          {renderOpenButton(latestEpisodeLink.url, ui.details.watchEpisode)}
          <p className="mt-1 text-xs text-muted-foreground">
            {latestEpisodeLink.site !== null
              ? ui.details.watchSourceStreaming(latestEpisodeLink.site)
              : ui.details.watchSourceStreamingUnknown}
          </p>
        </div>
      ) : null}

      {!platformSettingsAvailable ? (
        <p className="text-sm text-muted-foreground">{ui.details.platformSettingsUnavailable}</p>
      ) : preferredPlatforms.length === 0 ? (
        <p className="text-sm text-muted-foreground">{ui.details.noPlatformsEnabled}</p>
      ) : platformLinks.length > 0 ? (
        platformLinks.map((link) => (
          <div key={normalizePlatformName(link.site)}>
            {renderOpenButton(link.url, ui.details.openPlatformSeries(link.site), true)}
            {link.language !== null ? (
              <p className="mt-1 text-xs text-muted-foreground">{ui.details.linkLanguage(link.language)}</p>
            ) : null}
          </div>
        ))
      ) : anime.platformLinks.length > 0 ? (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{ui.details.noSelectedPlatformLinks}</p>
          <Button
            type="button"
            variant="outline"
            className="w-full justify-start"
            onClick={() => setShowOtherPlatforms(true)}
          >
            {ui.details.showOtherPlatforms}
          </Button>
          <p className="text-xs text-muted-foreground">{ui.details.showOtherPlatformsDescription}</p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{ui.details.noPlatformLinks}</p>
      )}

      {platformSettingsAvailable && preferredPlatforms.length > 0 && showOtherPlatforms ? (
        <div className="space-y-2">
          <Button
            type="button"
            variant="outline"
            className="w-full justify-start"
            onClick={() => setShowOtherPlatforms(false)}
          >
            {ui.details.hideOtherPlatforms}
          </Button>
          <p className="text-xs text-muted-foreground">{ui.details.showOtherPlatformsDescription}</p>
        </div>
      ) : null}

      {aniListUrl !== null ? renderOpenButton(aniListUrl, ui.details.viewOnAniList, true) : null}
    </section>
  );
}

function isAniListSiteUrl(value: string): boolean {
  if (!isSafeHttpsUrl(value)) {
    return false;
  }

  try {
    return new URL(value).hostname === "anilist.co";
  } catch {
    return false;
  }
}
