import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AnimeDetailsSheet } from "@/components/details/AnimeDetailsSheet";
import { ui } from "@/i18n";
import { openExternalUrl } from "@/services/native";
import { makeAnime, sampleStreamingEpisodes } from "@/test/fixtures";
import type { Anime } from "@/types/domain";

vi.mock("@/services/native", () => ({
  openExternalUrl: vi.fn(),
}));

const openMock = vi.mocked(openExternalUrl);

function renderSheet(anime: Anime, overrides: Partial<Parameters<typeof AnimeDetailsSheet>[0]> = {}) {
  const props = {
    anime,
    isFollowed: true,
    preferredPlatforms: ["Netflix", "Crunchyroll"],
    platformSettingsAvailable: true,
    onClose: vi.fn(),
    onFollow: vi.fn().mockResolvedValue(undefined),
    onUnfollow: vi.fn().mockResolvedValue(undefined),
    onToggleFavorite: vi.fn().mockResolvedValue(undefined),
    onToggleMuted: vi.fn().mockResolvedValue(undefined),
    onSetNotificationDelay: vi.fn().mockResolvedValue(undefined),
    onSetLastWatchedEpisode: vi.fn().mockResolvedValue(undefined),
    onSaveManualLink: vi.fn().mockResolvedValue(undefined),
    onMoveToCompleted: vi.fn().mockResolvedValue(undefined),
    onRemoveFromCompleted: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  return { ...props, ...render(<AnimeDetailsSheet {...props} />) };
}

describe("AnimeDetailsSheet", () => {
  beforeEach(() => {
    openMock.mockReset();
    openMock.mockResolvedValue(undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders metadata, genres, countdown and a plain-text synopsis", () => {
    const synopsis = "Linha <b>um</b> & <script>alert(1)</script>";
    const anime = makeAnime({
      synopsis,
      nextEpisodeNumber: 13,
      nextEpisodeAiringAt: Math.floor(Date.now() / 1000) + 2 * 86_400 + 3 * 3600 + 30,
      totalEpisodes: 24,
    });
    const { onClose } = renderSheet(anime);

    const dialog = screen.getByRole("dialog");
    const scrollViewport = dialog.querySelector<HTMLElement>("[data-radix-scroll-area-viewport]");
    expect(scrollViewport).not.toBeNull();
    if (scrollViewport !== null) {
      scrollViewport.scrollTop = 120;
      expect(scrollViewport.scrollTop).toBe(120);
    }
    expect(within(dialog).getByRole("heading", { level: 2, name: "One Piece" })).toBeInTheDocument();
    expect(within(dialog).getByText("ONE PIECE")).toBeInTheDocument();
    expect(within(dialog).getByText("ワンピース")).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        ["1999", "TV", ui.anime.episodeCount(24), ui.anime.duration(24)].join(" • "),
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("88%")).toBeInTheDocument();
    expect(within(dialog).getByText(ui.anime.status.RELEASING)).toBeInTheDocument();

    const genres = within(dialog).getByRole("list", { name: ui.anime.genresLabel });
    expect(within(genres).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "Action",
      "Adventure",
      "Fantasy",
    ]);

    expect(within(dialog).getByText(ui.anime.nextEpisode(13))).toBeInTheDocument();
    expect(within(dialog).getAllByText(ui.anime.countdown.label).length).toBeGreaterThan(0);
    expect(within(dialog).getByText(ui.anime.countdown.daysHours(2, 3))).toBeInTheDocument();

    // The synopsis is shown verbatim as a text node, never interpreted as HTML.
    expect(within(dialog).getByText(synopsis)).toBeInTheDocument();
    expect(dialog.querySelector("script")).toBeNull();
    expect(dialog.querySelector("b")).toBeNull();

    expect(onClose).not.toHaveBeenCalled();
  });

  it("explains when AniList has no platform links and keeps AniList as a secondary action", async () => {
    const anime = makeAnime({
      status: "FINISHED",
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      totalEpisodes: 12,
      streamingEpisodes: [],
    });
    renderSheet(anime);
    const user = userEvent.setup();

    expect(screen.getByText(ui.details.noPlatformLinks)).toBeInTheDocument();
    expect(screen.getByText(ui.anime.latestEpisode(12))).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.details.viewOnAniList }));
    expect(openMock).toHaveBeenCalledWith("https://anilist.co/anime/21");
  });

  it("uses the preferred streaming platform for the latest aired episode", async () => {
    const anime = makeAnime({
      nextEpisodeNumber: 13,
      lastWatchedEpisode: 11,
      streamingEpisodes: sampleStreamingEpisodes,
    });
    renderSheet(anime);
    const user = userEvent.setup();

    expect(screen.getByText(ui.details.watchSourceStreaming("Netflix"))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: ui.details.watchEpisodeNumber(12) }));
    expect(openMock).toHaveBeenCalledWith("https://www.netflix.com/watch/example-12");
  });

  it("uses the latest episode link from a checked platform after reopening with updated settings", async () => {
    const anime = makeAnime({
      nextEpisodeNumber: 13,
      lastWatchedEpisode: 11,
      streamingEpisodes: sampleStreamingEpisodes,
      platformLinks: [
        { site: "Netflix", url: "https://www.netflix.com/title/one-piece", language: null },
        { site: "Crunchyroll", url: "https://www.crunchyroll.com/series/one-piece", language: null },
      ],
    });
    const firstRender = renderSheet(anime);
    const user = userEvent.setup();

    expect(screen.getByRole("button", { name: ui.details.openPlatformSeries("Netflix") })).toBeInTheDocument();
    firstRender.unmount();

    renderSheet(anime, { preferredPlatforms: ["Crunchyroll"] });

    expect(screen.queryByRole("button", { name: ui.details.openPlatformSeries("Netflix") })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.details.openPlatformSeries("Crunchyroll") })).toBeInTheDocument();
    expect(screen.getByText(ui.details.watchSourceStreaming("Crunchyroll"))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: ui.details.watchEpisodeNumber(12) }));
    expect(openMock).toHaveBeenCalledWith("https://www.crunchyroll.com/watch/example-12");
  });

  it("shows only manual and AniList links when no platform is checked", () => {
    renderSheet(
      makeAnime({
        manualWatchUrl: "https://example.com/manual",
        nextEpisodeNumber: 13,
        streamingEpisodes: sampleStreamingEpisodes,
        platformLinks: [
          { site: "Netflix", url: "https://www.netflix.com/title/one-piece", language: null },
        ],
      }),
      { preferredPlatforms: [] },
    );

    const section = screen.getByRole("region", { name: ui.details.watchLinksLabel });
    expect(within(section).getAllByRole("button").map((button) => button.textContent)).toEqual([
      ui.details.openManualLink,
      ui.details.viewOnAniList,
    ]);
    expect(within(section).getByText(ui.details.noPlatformsEnabled)).toBeInTheDocument();
  });

  it("shows AniList's unknown platforms under the enabled Other platforms option", () => {
    const anime = makeAnime({
      platformLinks: [
        { site: "New Streaming Service", url: "https://example.com/series", language: null },
      ],
    });

    const enabled = renderSheet(anime, { preferredPlatforms: ["Other platforms"] });
    expect(
      screen.getByRole("button", { name: ui.details.openPlatformSeries("New Streaming Service") }),
    ).toBeInTheDocument();
    enabled.unmount();

    renderSheet(anime, { preferredPlatforms: ["Netflix"] });
    expect(
      screen.queryByRole("button", { name: ui.details.openPlatformSeries("New Streaming Service") }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.details.showOtherPlatforms })).toBeInTheDocument();
  });

  it("shows other platform series links on demand without changing automatic episode selection", async () => {
    const anime = makeAnime({
      nextEpisodeNumber: 13,
      streamingEpisodes: [
        {
          title: "Episode 12 - Finale",
          url: "https://www.hidive.com/stream/example-12",
          site: "HIDIVE",
        },
      ],
      platformLinks: [
        { site: "HIDIVE", url: "https://www.hidive.com/series/one-piece", language: null },
      ],
    });
    renderSheet(anime, { preferredPlatforms: ["Netflix"] });
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: ui.details.showOtherPlatforms }));
    expect(screen.getByRole("button", { name: ui.details.openPlatformSeries("HIDIVE") })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ui.details.watchEpisodeNumber(1) })).not.toBeInTheDocument();
    expect(screen.getByText(ui.details.showOtherPlatformsDescription)).toBeInTheDocument();
  });

  it("uses the saved manual link first and lets the user edit or remove it", async () => {
    const anime = makeAnime({
      manualWatchUrl: "https://example.com/manual",
      nextEpisodeNumber: 13,
      lastWatchedEpisode: 11,
      streamingEpisodes: sampleStreamingEpisodes,
    });
    const { onSaveManualLink } = renderSheet(anime);
    const user = userEvent.setup();

    expect(screen.getByText(ui.details.watchSourceManual)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: ui.details.openManualLink }));
    expect(openMock).toHaveBeenCalledWith("https://example.com/manual");
    await user.click(screen.getByRole("button", { name: ui.details.watchEpisodeNumber(12) }));
    expect(openMock).toHaveBeenLastCalledWith("https://www.netflix.com/watch/example-12");

    const input = screen.getByLabelText(ui.details.manualLinkLabel);
    expect(input).toHaveValue("https://example.com/manual");

    await user.clear(input);
    await user.type(input, "http://example.com/insecure");
    await user.click(screen.getByRole("button", { name: ui.details.manualLinkSave }));
    expect(screen.getByRole("alert")).toHaveTextContent(ui.details.manualLinkInvalid);
    expect(onSaveManualLink).not.toHaveBeenCalled();

    await user.clear(input);
    await user.type(input, "  https://example.com/updated  ");
    await user.click(screen.getByRole("button", { name: ui.details.manualLinkSave }));
    expect(onSaveManualLink).toHaveBeenCalledWith(21, {
      url: "https://example.com/updated",
      label: null,
    });

    await user.click(screen.getByRole("button", { name: ui.details.manualLinkRemove }));
    expect(onSaveManualLink).toHaveBeenLastCalledWith(21, null);
  });

  it("saves and displays a named manual link with an Open in name button", async () => {
    const anime = makeAnime({
      manualWatchUrl: "https://animesonline.example/series/one-piece",
      manualWatchLabel: "Animesonline",
      nextEpisodeNumber: 13,
      lastWatchedEpisode: 11,
      streamingEpisodes: sampleStreamingEpisodes,
    });
    const { onSaveManualLink } = renderSheet(anime);
    const user = userEvent.setup();
    const section = screen.getByRole("region", { name: ui.details.watchLinksLabel });

    expect(
      within(section).getByRole("button", { name: ui.details.openManualLinkNamed("Animesonline") }),
    ).toBeInTheDocument();
    expect(within(section).queryByText(ui.details.watchSourceManual)).not.toBeInTheDocument();
    expect(within(section).queryByRole("button", { name: ui.details.openManualLink })).not.toBeInTheDocument();

    await user.click(
      within(section).getByRole("button", { name: ui.details.openManualLinkNamed("Animesonline") }),
    );
    expect(openMock).toHaveBeenCalledWith("https://animesonline.example/series/one-piece");

    const nameInput = screen.getByLabelText(ui.details.manualLinkNameLabel);
    const urlInput = screen.getByLabelText(ui.details.manualLinkLabel);
    expect(nameInput).toHaveValue("Animesonline");
    expect(urlInput).toHaveValue("https://animesonline.example/series/one-piece");

    await user.clear(nameInput);
    await user.type(nameInput, "  Meu Site  ");
    await user.clear(urlInput);
    await user.type(urlInput, "https://meusite.example/one-piece");
    await user.click(screen.getByRole("button", { name: ui.details.manualLinkSave }));
    expect(onSaveManualLink).toHaveBeenCalledWith(21, {
      url: "https://meusite.example/one-piece",
      label: "Meu Site",
    });
  });

  it("orders manual, episode, checked series pages, and AniList with link language", () => {
    const anime = makeAnime({
      manualWatchUrl: "https://example.com/manual",
      nextEpisodeNumber: 13,
      lastWatchedEpisode: 11,
      streamingEpisodes: sampleStreamingEpisodes,
      platformLinks: [
        {
          site: "Crunchyroll",
          url: "https://www.crunchyroll.com/series/one-piece",
          language: "English",
        },
        {
          site: "Prime Video",
          url: "https://www.primevideo.com/detail/one-piece",
          language: null,
        },
        {
          site: "Netflix",
          url: "https://www.netflix.com/title/one-piece",
          language: "Português",
        },
      ],
    });
    renderSheet(anime);
    const section = screen.getByRole("region", { name: ui.details.watchLinksLabel });
    const labels = within(section)
      .getAllByRole("button")
      .map((button) => button.textContent ?? "");

    expect(labels).toEqual([
      ui.details.openManualLink,
      ui.details.watchEpisodeNumber(12),
      ui.details.openPlatformSeries("Netflix"),
      ui.details.openPlatformSeries("Crunchyroll"),
      ui.details.viewOnAniList,
    ]);
    expect(
      within(section).getByText(ui.details.linkLanguage("Português")),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: ui.details.openPlatformSeries("Netflix") }),
    ).not.toHaveTextContent(/episode|episódio/i);
  });

  it("opens the platform series URL exactly as provided by AniList", async () => {
    const url = "https://www.primevideo.com/detail/series-id";
    renderSheet(
      makeAnime({
        platformLinks: [{ site: "Prime Video", url, language: null }],
      }),
      { preferredPlatforms: ["Prime Video"] },
    );
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: ui.details.openPlatformSeries("Prime Video") }));

    expect(openMock).toHaveBeenCalledWith(url);
  });

  it("follows an anime that is not followed and hides the manual link editor", async () => {
    const anime = makeAnime();
    const props = renderSheet(anime, { isFollowed: false });
    const user = userEvent.setup();

    expect(screen.getByText(ui.details.manualLinkRequiresFollow)).toBeInTheDocument();
    expect(screen.queryByLabelText(ui.details.manualLinkLabel)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.details.followAction("One Piece") }));
    expect(props.onFollow).toHaveBeenCalledWith(anime);
    expect(props.onUnfollow).not.toHaveBeenCalled();
  });

  it("unfollows an anime that is already followed", async () => {
    const props = renderSheet(makeAnime());
    const user = userEvent.setup();

    expect(screen.getByLabelText(ui.details.manualLinkLabel)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: ui.details.unfollowAction("One Piece") }));
    expect(props.onUnfollow).toHaveBeenCalledWith(21);
    expect(props.onFollow).not.toHaveBeenCalled();
  });

  it("shows up to date for a finished series with every episode watched", () => {
    renderSheet(
      makeAnime({
        status: "FINISHED",
        nextEpisodeNumber: null,
        nextEpisodeAiringAt: null,
        totalEpisodes: 12,
        lastWatchedEpisode: 12,
        streamingEpisodes: sampleStreamingEpisodes,
      }),
    );

    expect(screen.getByText(ui.details.upToDate)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ui.details.watchEpisode })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ui.details.watchEpisodeNumber(12) })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ui.details.markEpisodeWatched(12) })).not.toBeInTheDocument();
  });

  it("targets episode one for a never-watched finished series", () => {
    const anime = makeAnime({
      status: "FINISHED",
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      totalEpisodes: 12,
      lastWatchedEpisode: 0,
      streamingEpisodes: [
        { title: "Episode 1 - Start", url: "https://www.crunchyroll.com/watch/example-1", site: "Crunchyroll" },
        { title: "Episode 12 - Finale", url: "https://www.crunchyroll.com/watch/example-12", site: "Crunchyroll" },
      ],
    });
    renderSheet(anime);

    expect(screen.getByText(ui.details.watchedOf(0, 12))).toBeInTheDocument();
    expect(screen.getByText(ui.anime.toWatch(12))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.details.watchEpisodeNumber(1) })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ui.details.upToDate })).not.toBeInTheDocument();
  });

  it("opens the platform series page without claiming the episode when no exact link exists", async () => {
    const anime = makeAnime({
      status: "FINISHED",
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      totalEpisodes: 12,
      lastWatchedEpisode: 0,
      streamingEpisodes: [
        { title: "Episode 12 - Finale", url: "https://www.crunchyroll.com/watch/example-12", site: "Crunchyroll" },
      ],
      platformLinks: [
        { site: "Netflix", url: "https://www.netflix.com/title/one-piece", language: null },
      ],
    });
    renderSheet(anime, { preferredPlatforms: ["Netflix"] });
    const user = userEvent.setup();

    expect(screen.queryByRole("button", { name: ui.details.watchEpisodeNumber(1) })).not.toBeInTheDocument();
    const seriesButton = screen.getByRole("button", { name: ui.details.openPlatformSeries("Netflix") });
    expect(seriesButton).not.toHaveTextContent(/episode|episódio/i);
    await user.click(seriesButton);
    expect(openMock).toHaveBeenCalledWith("https://www.netflix.com/title/one-piece");
    expect(screen.queryByRole("button", { name: ui.details.markEpisodeWatched(1) })).not.toBeInTheDocument();
  });

  it("offers to mark episode N as watched after opening a watch link but never marks automatically", async () => {
    const anime = makeAnime({
      nextEpisodeNumber: 13,
      lastWatchedEpisode: 11,
      streamingEpisodes: sampleStreamingEpisodes,
    });
    const props = renderSheet(anime);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: ui.details.watchEpisodeNumber(12) }));
    expect(openMock).toHaveBeenCalledWith("https://www.netflix.com/watch/example-12");
    expect(props.onSetLastWatchedEpisode).not.toHaveBeenCalled();

    const markButton = await screen.findByRole("button", {
      name: ui.details.markEpisodeWatched(12),
    });
    await user.click(markButton);
    expect(props.onSetLastWatchedEpisode).toHaveBeenCalledWith(21, 12);
  });

  it("shows progress for unknown counts without inventing totals or pending numbers", () => {
    renderSheet(
      makeAnime({
        status: "RELEASING",
        nextEpisodeNumber: null,
        nextEpisodeAiringAt: null,
        totalEpisodes: null,
        lastWatchedEpisode: 3,
        streamingEpisodes: [],
        platformLinks: [
          { site: "Netflix", url: "https://www.netflix.com/title/one-piece", language: null },
        ],
      }),
      { preferredPlatforms: ["Netflix"] },
    );

    expect(screen.getByText(ui.details.watchedUnknownTotal(3))).toBeInTheDocument();
    expect(screen.queryByText(ui.details.watchedOf(3, 3))).not.toBeInTheDocument();
    expect(screen.queryByText(ui.anime.toWatch(3))).not.toBeInTheDocument();
    const progressbar = screen.getByRole("progressbar", { name: ui.anime.watchProgressLabel });
    expect(progressbar).not.toHaveAttribute("aria-valuemax");
    expect(progressbar).not.toHaveAttribute("aria-valuenow");
    expect(
      screen.getByRole("button", { name: ui.details.openPlatformSeries("Netflix") }),
    ).toBeInTheDocument();
  });

  it("warns before unfollowing an anime with watched progress and allows cancelling", async () => {
    const anime = makeAnime({ lastWatchedEpisode: 5 });
    const props = renderSheet(anime);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: ui.details.unfollowAction("One Piece") }));
    expect(screen.getByRole("alert")).toHaveTextContent(ui.details.unfollowProgressWarning);
    expect(props.onUnfollow).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: ui.common.cancel }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(props.onUnfollow).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: ui.details.unfollowAction("One Piece") }));
    await user.click(screen.getByRole("button", { name: ui.details.unfollowProgressConfirm }));
    expect(props.onUnfollow).toHaveBeenCalledWith(21);
  });

  it("shows watched progress controls only for followed anime", () => {
    const unfollowed = renderSheet(makeAnime({ lastWatchedEpisode: 5 }), { isFollowed: false });
    expect(
      screen.queryByRole("region", { name: ui.details.watchProgressTitle }),
    ).not.toBeInTheDocument();
    unfollowed.unmount();

    renderSheet(makeAnime({ lastWatchedEpisode: 5 }));
    expect(
      screen.getByRole("region", { name: ui.details.watchProgressTitle }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.details.markAllWatched })).toBeInTheDocument();
  });

  it("reports a failed follow action with an error toast", async () => {
    const toastSpy = vi.spyOn(toast, "error").mockImplementation(() => "");
    const props = renderSheet(makeAnime(), { isFollowed: false });
    vi.mocked(props.onFollow).mockRejectedValueOnce(new Error("db down"));
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: ui.details.followAction("One Piece") }));
    expect(toastSpy).toHaveBeenCalledWith(ui.details.followError);
  });

  it("toggles notification mute only for followed anime and reports errors", async () => {
    const unfollowed = renderSheet(makeAnime(), { isFollowed: false });
    expect(
      screen.queryByRole("switch", { name: ui.details.muteNotificationsLabel }),
    ).not.toBeInTheDocument();
    unfollowed.unmount();

    const user = userEvent.setup();
    const props = renderSheet(makeAnime({ notificationsMuted: false }));
    const toggle = screen.getByRole("switch", { name: ui.details.muteNotificationsLabel });
    expect(toggle).not.toBeChecked();
    expect(screen.getByText(ui.details.muteNotificationsDescription)).toBeInTheDocument();
    await user.click(toggle);
    expect(props.onToggleMuted).toHaveBeenCalledWith(21, true);
    props.unmount();

    const toastSpy = vi.spyOn(toast, "error").mockImplementation(() => "");
    const second = renderSheet(makeAnime({ notificationsMuted: true }));
    const mutedToggle = screen.getByRole("switch", { name: ui.details.muteNotificationsLabel });
    expect(mutedToggle).toBeChecked();
    vi.mocked(second.onToggleMuted).mockRejectedValueOnce(new Error("db error"));
    await user.click(mutedToggle);
    expect(toastSpy).toHaveBeenCalledWith(ui.details.muteNotificationsError);
  });

  it("sets a per-anime notification delay override or returns to the default", async () => {
    const unfollowed = renderSheet(makeAnime(), { isFollowed: false });
    expect(
      screen.queryByRole("combobox", { name: ui.details.notificationDelayLabel }),
    ).not.toBeInTheDocument();
    unfollowed.unmount();

    const user = userEvent.setup();
    const props = renderSheet(makeAnime({ notificationDelayMinutes: null }));
    const trigger = screen.getByRole("combobox", { name: ui.details.notificationDelayLabel });
    expect(trigger).toHaveTextContent(ui.details.notificationDelayUseDefault);
    expect(screen.getByText(ui.details.notificationDelayDescription)).toBeInTheDocument();

    await user.click(trigger);
    await user.click(screen.getByRole("option", { name: ui.settings.notifications.delayOption(180) }));
    expect(props.onSetNotificationDelay).toHaveBeenCalledWith(21, 180);
    props.unmount();

    const overridden = renderSheet(makeAnime({ notificationDelayMinutes: 360 }));
    const overrideTrigger = screen.getByRole("combobox", {
      name: ui.details.notificationDelayLabel,
    });
    expect(overrideTrigger).toHaveTextContent(ui.settings.notifications.delayOption(360));
    await user.click(overrideTrigger);
    await user.click(screen.getByRole("option", { name: ui.details.notificationDelayUseDefault }));
    expect(overridden.onSetNotificationDelay).toHaveBeenCalledWith(21, null);
    overridden.unmount();

    const toastSpy = vi.spyOn(toast, "error").mockImplementation(() => "");
    const failing = renderSheet(makeAnime({ notificationDelayMinutes: null }));
    vi.mocked(failing.onSetNotificationDelay).mockRejectedValueOnce(new Error("db error"));
    await user.click(
      screen.getByRole("combobox", { name: ui.details.notificationDelayLabel }),
    );
    await user.click(screen.getByRole("option", { name: ui.settings.notifications.delayOption(60) }));
    expect(toastSpy).toHaveBeenCalledWith(ui.details.notificationDelayError);
  });

  it("closes through the close button", async () => {
    const { onClose } = renderSheet(makeAnime());
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: ui.common.close }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows an always-visible favorite toggle only for followed anime and handles toggle errors", async () => {
    const unfollowed = renderSheet(makeAnime({ isFavorite: false }), { isFollowed: false });
    expect(screen.queryByRole("button", { name: ui.favorites.addFor("One Piece") })).not.toBeInTheDocument();
    unfollowed.unmount();

    const user = userEvent.setup();
    const first = renderSheet(makeAnime({ isFavorite: false }));
    const addButton = screen.getByRole("button", { name: ui.favorites.addFor("One Piece") });
    expect(addButton).toHaveAttribute("aria-pressed", "false");
    expect(addButton).not.toHaveClass("opacity-0");

    await user.hover(addButton);
    expect(screen.getByRole("tooltip")).toHaveTextContent(ui.favorites.add);

    await user.click(addButton);
    expect(first.onToggleFavorite).toHaveBeenCalledWith(21, true);
    first.unmount();

    const toastSpy = vi.spyOn(toast, "error").mockImplementation(() => "");
    const second = renderSheet(makeAnime({ isFavorite: true }));
    vi.mocked(second.onToggleFavorite).mockRejectedValueOnce(new Error("db error"));
    const removeButton = screen.getByRole("button", { name: ui.favorites.removeFor("One Piece") });
    expect(removeButton).toHaveAttribute("aria-pressed", "true");
    expect(removeButton).toHaveClass("opacity-100");

    await user.click(removeButton);
    expect(toastSpy).toHaveBeenCalledWith(ui.favorites.updateError);
  });

  it("asks before completing an anime with unwatched episodes and can mark all as watched", async () => {
    const anime = makeAnime({
      status: "RELEASING",
      nextEpisodeNumber: 13,
      nextEpisodeAiringAt: Math.floor(Date.now() / 1000) + 3600,
      totalEpisodes: 24,
      lastWatchedEpisode: 11,
    });
    const props = renderSheet(anime);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: ui.details.moveToCompleted }));
    expect(screen.getByRole("alert")).toHaveTextContent(ui.details.unwatchedBeforeCompleteTitle);
    expect(screen.getByRole("alert")).toHaveTextContent(ui.details.unwatchedBeforeCompleteDescription);
    expect(props.onMoveToCompleted).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: ui.common.cancel }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(props.onMoveToCompleted).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: ui.details.moveToCompleted }));
    await user.click(screen.getByRole("button", { name: ui.details.markAllAndComplete }));
    expect(props.onMoveToCompleted).toHaveBeenCalledWith(21, true);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("allows completing an anime without marking unwatched episodes", async () => {
    const anime = makeAnime({
      status: "FINISHED",
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      totalEpisodes: 12,
      lastWatchedEpisode: 4,
    });
    const props = renderSheet(anime);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: ui.details.moveToCompleted }));
    await user.click(screen.getByRole("button", { name: ui.details.completeWithoutWatching }));
    expect(props.onMoveToCompleted).toHaveBeenCalledWith(21, false);
  });

  it("moves to completed directly when every episode has been watched", async () => {
    const anime = makeAnime({
      status: "FINISHED",
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      totalEpisodes: 12,
      lastWatchedEpisode: 12,
    });
    const props = renderSheet(anime);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: ui.details.moveToCompleted }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(props.onMoveToCompleted).toHaveBeenCalledWith(21, false);
  });

  it("shows automatic and manual completion explanations and removes from completed", async () => {
    const user = userEvent.setup();
    const autoProps = renderSheet(
      makeAnime({
        status: "FINISHED",
        nextEpisodeNumber: null,
        nextEpisodeAiringAt: null,
        totalEpisodes: 12,
        lastWatchedEpisode: 12,
        completedAt: 1_700_000_100,
        completionSource: "auto",
      }),
    );

    expect(screen.getByText(ui.details.completedLabel)).toBeInTheDocument();
    expect(screen.getByText(ui.details.completedAuto)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ui.details.moveToCompleted })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: ui.details.removeFromCompleted }));
    expect(autoProps.onRemoveFromCompleted).toHaveBeenCalledWith(21);
    autoProps.unmount();

    const manualProps = renderSheet(
      makeAnime({
        status: "FINISHED",
        nextEpisodeNumber: null,
        nextEpisodeAiringAt: null,
        totalEpisodes: 12,
        lastWatchedEpisode: 12,
        completedAt: 1_700_000_200,
        completionSource: "manual",
      }),
    );
    expect(screen.getByText(ui.details.completedManual)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: ui.details.removeFromCompleted }));
    expect(manualProps.onRemoveFromCompleted).toHaveBeenCalledWith(21);
  });

  it("reports completion and removal errors with a toast", async () => {
    const toastSpy = vi.spyOn(toast, "error").mockImplementation(() => "");
    const user = userEvent.setup();
    const moveProps = renderSheet(
      makeAnime({
        status: "FINISHED",
        nextEpisodeNumber: null,
        nextEpisodeAiringAt: null,
        totalEpisodes: 12,
        lastWatchedEpisode: 12,
      }),
    );
    vi.mocked(moveProps.onMoveToCompleted).mockRejectedValueOnce(new Error("db error"));
    await user.click(screen.getByRole("button", { name: ui.details.moveToCompleted }));
    await waitFor(() => {
      expect(toastSpy).toHaveBeenCalledWith(ui.details.completionError);
    });
    moveProps.unmount();

    toastSpy.mockClear();
    const removeProps = renderSheet(
      makeAnime({
        status: "FINISHED",
        nextEpisodeNumber: null,
        nextEpisodeAiringAt: null,
        totalEpisodes: 12,
        lastWatchedEpisode: 12,
        completedAt: 1_700_000_200,
        completionSource: "manual",
      }),
    );
    vi.mocked(removeProps.onRemoveFromCompleted).mockRejectedValueOnce(new Error("db error"));
    await user.click(screen.getByRole("button", { name: ui.details.removeFromCompleted }));
    await waitFor(() => {
      expect(toastSpy).toHaveBeenCalledWith(ui.details.completionError);
    });
  });
});
