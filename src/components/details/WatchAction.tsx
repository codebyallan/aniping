import { Check, ExternalLink, Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ui } from "@/i18n";
import { openExternalUrl } from "@/services/native";
import { isSafeHttpsUrl } from "@/services/url";
import { getWatchProgress } from "@/services/watchProgress";
import {
  normalizePlatformName,
  orderPlatformLinks,
  resolveNextEpisodeLink,
  resolveLatestEpisodeLink,
} from "@/services/watchLink";
import type { Anime } from "@/types/domain";

interface WatchActionProps {
  anime: Anime;
  isFollowed: boolean;
  preferredPlatforms: readonly string[];
  platformSettingsAvailable: boolean;
  onMarkWatched: (episode: number) => Promise<void>;
}

export function WatchAction({
  anime,
  isFollowed,
  preferredPlatforms,
  platformSettingsAvailable,
  onMarkWatched,
}: WatchActionProps) {
  const [showOtherPlatforms, setShowOtherPlatforms] = useState(false);
  const [openingUrl, setOpeningUrl] = useState<string | null>(null);
  const [suggestedEpisode, setSuggestedEpisode] = useState<number | null>(null);
  const [markBusy, setMarkBusy] = useState(false);

  const progress = getWatchProgress(anime);
  const upToDate = isFollowed && progress.watched >= progress.max;
  const nextEpisode = isFollowed && !upToDate ? progress.watched + 1 : null;

  const episodeLink = useMemo(() => {
    if (!platformSettingsAvailable) {
      return null;
    }
    if (nextEpisode !== null) {
      return resolveNextEpisodeLink(anime, preferredPlatforms)?.link ?? null;
    }
    if (!isFollowed) {
      return resolveLatestEpisodeLink(anime, preferredPlatforms);
    }
    return null;
  }, [anime, isFollowed, nextEpisode, platformSettingsAvailable, preferredPlatforms]);

  const platformLinks = useMemo(
    () =>
      platformSettingsAvailable
        ? orderPlatformLinks(anime.platformLinks, preferredPlatforms, {
            includeUnchecked: showOtherPlatforms,
          })
        : [],
    [anime.platformLinks, platformSettingsAvailable, preferredPlatforms, showOtherPlatforms],
  );

  const manualUrl =
    anime.manualWatchUrl !== null && isSafeHttpsUrl(anime.manualWatchUrl) ? anime.manualWatchUrl : null;
  const manualLabel =
    anime.manualWatchLabel !== null && anime.manualWatchLabel.trim().length > 0
      ? anime.manualWatchLabel.trim()
      : null;
  const aniListUrl = isAniListSiteUrl(anime.siteUrl) ? anime.siteUrl : null;
  const offerEpisode = nextEpisode;

  async function handleOpen(url: string, offer: number | null): Promise<void> {
    setOpeningUrl(url);
    try {
      await openExternalUrl(url);
      if (offer !== null) {
        setSuggestedEpisode(offer);
      }
    } catch (cause: unknown) {
      console.error("Failed to open watch link", cause);
      toast.error(ui.details.openingLink);
    } finally {
      setOpeningUrl(null);
    }
  }

  async function handleMarkWatched(episode: number): Promise<void> {
    setMarkBusy(true);
    try {
      await onMarkWatched(episode);
      setSuggestedEpisode(null);
      toast.success(ui.details.markEpisodeSuccess);
    } catch (cause: unknown) {
      console.error("Failed to mark episode as watched", cause);
      toast.error(ui.details.watchProgressError);
    } finally {
      setMarkBusy(false);
    }
  }

  function renderOpenButton(
    url: string,
    label: string,
    secondary = false,
    offer: number | null = offerEpisode,
  ) {
    const opening = openingUrl === url;
    return (
      <Button
        type="button"
        variant={secondary ? "outline" : "default"}
        className="w-full justify-start"
        disabled={openingUrl !== null}
        aria-busy={opening}
        onClick={() => {
          void handleOpen(url, offer);
        }}
      >
        {opening ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ExternalLink aria-hidden="true" />}
        {label}
      </Button>
    );
  }

  const suggestedReady =
    suggestedEpisode !== null && (nextEpisode === null || suggestedEpisode === nextEpisode);

  return (
    <section aria-label={ui.details.watchLinksLabel} className="space-y-2">
      {upToDate ? (
        <p
          role="status"
          className="flex items-center gap-2 rounded-lg border border-success/25 bg-success/10 px-3 py-2 text-sm font-semibold text-success"
        >
          <Check className="size-4 shrink-0" aria-hidden="true" />
          {ui.details.upToDate}
        </p>
      ) : null}

      {manualUrl !== null ? (
        <div>
          {renderOpenButton(
            manualUrl,
            manualLabel !== null ? ui.details.openManualLinkNamed(manualLabel) : ui.details.openManualLink,
          )}
          {manualLabel === null ? (
            <p className="mt-1 text-xs text-muted-foreground">{ui.details.watchSourceManual}</p>
          ) : null}
        </div>
      ) : null}

      {episodeLink !== null ? (
        <div>
          {renderOpenButton(
            episodeLink.url,
            nextEpisode !== null
              ? ui.details.watchEpisodeNumber(nextEpisode)
              : ui.details.watchEpisode,
          )}
          <p className="mt-1 text-xs text-muted-foreground">
            {episodeLink.site !== null
              ? ui.details.watchSourceStreaming(episodeLink.site)
              : ui.details.watchSourceStreamingUnknown}
          </p>
        </div>
      ) : null}

      {suggestedReady && suggestedEpisode !== null ? (
        <div
          role="status"
          className="space-y-2 rounded-lg border border-primary/25 bg-primary/[0.07] px-3 py-2.5"
        >
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="w-full justify-start"
            disabled={markBusy}
            aria-busy={markBusy}
            onClick={() => {
              void handleMarkWatched(suggestedEpisode);
            }}
          >
            {markBusy ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <Check aria-hidden="true" />
            )}
            {ui.details.markEpisodeWatched(suggestedEpisode)}
          </Button>
        </div>
      ) : null}

      {!platformSettingsAvailable ? (
        <p className="text-sm text-muted-foreground">{ui.details.platformSettingsUnavailable}</p>
      ) : preferredPlatforms.length === 0 ? (
        <p className="text-sm text-muted-foreground">{ui.details.noPlatformsEnabled}</p>
      ) : platformLinks.length > 0 ? (
        platformLinks.map((link) => (
          <div key={normalizePlatformName(link.site)}>
            {renderOpenButton(
              link.url,
              ui.details.openPlatformSeries(link.site),
              true,
              null,
            )}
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

      {aniListUrl !== null ? renderOpenButton(aniListUrl, ui.details.viewOnAniList, true, null) : null}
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
