import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import App from "@/App";
import { useSettings } from "@/hooks/useSettings";
import type { UpdaterController } from "@/hooks/useUpdater";
import { ui } from "@/i18n";
import { clearAnimeCompletion, listCompleted, listFollowing } from "@/services/repositories/animeRepository";
import { makeAnime } from "@/test/fixtures";

const useUpdaterMock = vi.hoisted(() => vi.fn());

vi.mock("@/hooks/useUpdater", () => ({
  useUpdater: useUpdaterMock,
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    isMaximized: vi.fn().mockResolvedValue(false),
    onResized: vi.fn().mockResolvedValue(vi.fn()),
    minimize: vi.fn().mockResolvedValue(undefined),
    toggleMaximize: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    startDragging: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock("@/services/repositories/animeRepository", () => ({
  listFollowing: vi.fn().mockResolvedValue([]),
  listCompleted: vi.fn().mockResolvedValue([]),
  followAnime: vi.fn(),
  unfollowAnime: vi.fn(),
  setAnimeFavorite: vi.fn(),
  setAnimeLastWatchedEpisode: vi.fn(),
  setAnimeNotificationsMuted: vi.fn(),
  setAnimeNotificationDelay: vi.fn(),
  setManualWatchLink: vi.fn(),
  getAnimeById: vi.fn(),
  refreshAnime: vi.fn(),
  setAnimeCompleted: vi.fn(),
  clearAnimeCompletion: vi.fn(),
}));

vi.mock("@/hooks/useEpisodeChecker", () => ({
  useEpisodeChecker: vi.fn(() => ({
    checking: false,
    checkNow: vi.fn().mockResolvedValue(undefined),
  })),
}));

vi.mock("@/hooks/useSeriesGroups", () => ({
  useSeriesGroups: () => ({
    groups: [],
    loading: false,
    error: false,
    refresh: vi.fn(),
    saveGroups: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock("@/services/repositories/recommendationRepository", () => ({
  listDismissedRecommendations: vi.fn().mockResolvedValue([]),
  dismissRecommendation: vi.fn().mockResolvedValue(undefined),
  restoreDismissedRecommendation: vi.fn().mockResolvedValue(undefined),
  readRecommendationCache: vi.fn().mockResolvedValue(null),
  writeRecommendationCache: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/hooks/useNotifications", () => ({
  useNotifications: () => ({
    notifications: [],
    unreadCount: 2,
    loading: false,
    error: false,
    refresh: vi.fn().mockResolvedValue(undefined),
    retry: vi.fn().mockResolvedValue(undefined),
    markRead: vi.fn().mockResolvedValue(undefined),
    hide: vi.fn().mockResolvedValue(undefined),
    restore: vi.fn().mockResolvedValue(undefined),
    clearAll: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock("@/hooks/useSettings", () => ({
  useSettings: vi.fn(() => ({
    settings: {
      language: "en-US",
      notificationsEnabled: true,
      notifyOnlyFavorites: false,
      notificationDelayMinutes: 0,
      checkIntervalMinutes: 60,
      preferredPlatforms: ["Crunchyroll", "Netflix"],
      startWithSystem: false,
      autoUpdate: false,
    },
    loading: false,
    error: false,
    savingKey: null,
    refresh: vi.fn().mockResolvedValue(undefined),
    retry: vi.fn().mockResolvedValue(undefined),
    update: vi.fn().mockResolvedValue(undefined),
  })),
}));

function makeUpdaterController(overrides: Partial<UpdaterController> = {}): UpdaterController {
  return {
    context: {
      currentVersion: "0.2.1",
      os: "linux",
      arch: "x86_64",
      installKind: "deb",
      canInstall: true,
      releasesUrl: "https://github.com/codebyallan/aniping/releases/latest",
    },
    contextLoading: false,
    contextError: false,
    check: null,
    phase: "idle",
    progress: null,
    error: null,
    lastCheckedAt: null,
    hasUpdate: false,
    loadContext: vi.fn().mockResolvedValue(undefined),
    checkNow: vi.fn().mockResolvedValue(undefined),
    download: vi.fn().mockResolvedValue(undefined),
    cancelDownload: vi.fn().mockResolvedValue(undefined),
    install: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe("App shell", () => {
  beforeEach(() => {
    useUpdaterMock.mockReturnValue(makeUpdaterController());
  });

  it("renders the sidebar and navigates between pages", async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByRole("navigation", { name: ui.nav.ariaLabel })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 1, name: ui.pages.home.title })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 2, name: ui.home.toWatchTitle })).toBeInTheDocument();
    expect(screen.getByText(ui.home.toWatchEmptyTitle)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.globalSearch.triggerLabel }));
    expect(await screen.findByRole("dialog", { name: ui.quickSearch.title })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(ui.quickSearch.placeholder)).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: ui.quickSearch.title })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.nav.following }));
    expect(await screen.findByRole("heading", { level: 1, name: ui.pages.following.title })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.nav.discover }));
    expect(
      await screen.findByRole("heading", { level: 1, name: ui.pages.discover.title }),
    ).toBeInTheDocument();
    expect(await screen.findByText(ui.discover.noFollowingTitle)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.nav.discover })).toHaveAttribute(
      "aria-current",
      "page",
    );

    await user.click(screen.getByRole("button", { name: ui.nav.completed }));
    expect(
      await screen.findByRole("heading", { level: 1, name: ui.pages.completed.title }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.nav.completed })).toHaveAttribute(
      "aria-current",
      "page",
    );

    await user.click(screen.getByRole("button", { name: ui.nav.settings }));
    expect(await screen.findByRole("heading", { level: 1, name: ui.pages.settings.title })).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: ui.nav.notificationsButtonLabel(2) }),
    );
    expect(
      await screen.findByRole("heading", { level: 1, name: ui.pages.notifications.title }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: ui.nav.notificationsButtonLabel(2) }),
    ).toHaveAttribute("aria-current", "page");

    await user.click(screen.getByRole("button", { name: ui.nav.home }));
    expect(await screen.findByRole("heading", { level: 1, name: ui.pages.home.title })).toBeInTheDocument();
  }, 15_000);

  it("opens Following with the pending filter selected from Home", async () => {
    const user = userEvent.setup();
    vi.mocked(listFollowing).mockResolvedValueOnce([
      makeAnime({ nextEpisodeAiringAt: Math.floor(Date.now() / 1000) - 3600 }),
    ]);
    vi.mocked(listCompleted).mockResolvedValueOnce([]);
    render(<App />);

    await user.click(await screen.findByRole("button", { name: ui.home.seeAll }));

    expect(
      await screen.findByRole("button", { name: ui.following.filters.pending }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("opens dismissed recommendations from Settings and returns there", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: ui.nav.settings }));
    await user.click(await screen.findByRole("button", { name: ui.settings.dismissed.openHistory }));
    expect(
      await screen.findByRole("heading", { level: 1, name: ui.settings.dismissed.pageTitle }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: ui.settings.dismissed.backToSettings }));
    expect(
      await screen.findByRole("heading", { level: 1, name: ui.pages.settings.title }),
    ).toBeInTheDocument();
  });

  it("shows the runtime version and opens available updates in Settings", async () => {
    useUpdaterMock.mockReturnValue(
      makeUpdaterController({
        hasUpdate: true,
        context: {
          currentVersion: "0.2.1",
          os: "linux",
          arch: "x86_64",
          installKind: "deb",
          canInstall: true,
          releasesUrl: "https://github.com/codebyallan/aniping/releases/latest",
        },
      }),
    );
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText(ui.sidebar.footer("0.2.1"))).toBeInTheDocument();
    const settingsButton = screen.getByRole("button", { name: ui.nav.settingsUpdateAvailable });
    expect(screen.getByRole("status", { name: ui.nav.updateAvailable })).toBeInTheDocument();

    await user.keyboard("{Control>}k{/Control}");
    const quickSearch = await screen.findByPlaceholderText(ui.quickSearch.placeholder);
    await user.type(quickSearch, "updates");
    await user.click(screen.getByText(ui.quickSearch.actions.goTo(ui.pages.updates.title)));

    expect(settingsButton).toHaveAttribute("aria-current", "page");
    expect(
      await screen.findByRole(
        "heading",
        { level: 2, name: ui.pages.updates.title },
        { timeout: 10000 },
      ),
    ).toBeInTheDocument();
    expect(await screen.findByText(ui.updates.formats.deb)).toBeInTheDocument();
    expect(screen.getByText("0.2.1")).toBeInTheDocument();
    expect(document.getElementById("settings-updates")).toBeInTheDocument();
    await user.keyboard("{Control>}k{/Control}");
    const quickSearchAgain = await screen.findByPlaceholderText(ui.quickSearch.placeholder);
    await user.type(quickSearchAgain, "updates");
    await user.click(screen.getByText(ui.quickSearch.actions.goTo(ui.pages.updates.title)));
    expect(await screen.findByRole("heading", { level: 2, name: ui.pages.updates.title })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.updates.checkAction })).toBeInTheDocument();
  }, 15_000);

  it("opens the details sheet from a home card and closes it again", async () => {
    const anime = makeAnime({ nextEpisodeAiringAt: Math.floor(Date.now() / 1000) + 3600 });
    vi.mocked(listFollowing).mockResolvedValueOnce([anime]);
    const user = userEvent.setup();
    render(<App />);

    const cards = await screen.findAllByRole("button", { name: ui.details.openFor("One Piece") });
    const firstCard = cards[0];
    if (firstCard === undefined) {
      throw new Error("Expected a home card");
    }
    await user.click(firstCard);

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("One Piece");
    expect(dialog).toHaveTextContent(ui.details.synopsisTitle);

    await user.click(screen.getByRole("button", { name: ui.common.close }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("waits for saved platform settings and uses updated settings after reopening details", async () => {
    const anime = makeAnime({
      nextEpisodeNumber: 13,
      streamingEpisodes: [
        {
          title: "Episode 12",
          url: "https://www.netflix.com/watch/episode-12",
          site: "Netflix",
        },
        {
          title: "Episode 12",
          url: "https://www.crunchyroll.com/watch/episode-12",
          site: "Crunchyroll",
        },
      ],
      platformLinks: [
        {
          site: "Netflix",
          url: "https://www.netflix.com/title/one-piece",
          language: null,
        },
        {
          site: "Crunchyroll",
          url: "https://www.crunchyroll.com/series/one-piece",
          language: null,
        },
      ],
    });
    vi.mocked(listFollowing).mockResolvedValueOnce([anime]);
    const loadingSettings: ReturnType<typeof useSettings> = {
      settings: {
        language: "en-US",
        notificationsEnabled: true,
        notifyOnlyFavorites: false,
        notificationDelayMinutes: 0,
        checkIntervalMinutes: 60,
        preferredPlatforms: ["Netflix", "Crunchyroll"],
        startWithSystem: false,
        autoUpdate: false,
      },
      loading: true,
      error: false,
      savingKey: null,
      refresh: vi.fn().mockResolvedValue(undefined),
      retry: vi.fn().mockResolvedValue(undefined),
      update: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(useSettings).mockReturnValue(loadingSettings);
    const user = userEvent.setup();
    const { rerender } = render(<App />);

    const firstCard = (await screen.findAllByRole("button", { name: ui.details.openFor("One Piece") }))[0];
    if (firstCard === undefined) {
      throw new Error("Expected a home card");
    }
    await user.click(firstCard);
    expect(await screen.findByText(ui.details.platformSettingsUnavailable)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ui.details.watchEpisode })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.common.close }));
    vi.mocked(useSettings).mockReturnValue({
      ...loadingSettings,
      loading: false,
      settings: { ...loadingSettings.settings, preferredPlatforms: ["Crunchyroll"] },
    });
    rerender(<App />);

    const reopenedCard = (await screen.findAllByRole("button", { name: ui.details.openFor("One Piece") }))[0];
    if (reopenedCard === undefined) {
      throw new Error("Expected a home card after reopening");
    }
    await user.click(reopenedCard);

    expect(
      await screen.findByRole("button", { name: ui.details.openPlatformSeries("Crunchyroll") }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: ui.details.openPlatformSeries("Netflix") }),
    ).not.toBeInTheDocument();
  });

  it("opens quick search with Ctrl+K and ignores Ctrl+K while details sheet is open", async () => {
    const anime = makeAnime({ nextEpisodeAiringAt: Math.floor(Date.now() / 1000) + 3600 });
    vi.mocked(listFollowing).mockResolvedValueOnce([anime]);
    const user = userEvent.setup();
    render(<App />);

    const cards = await screen.findAllByRole("button", { name: ui.details.openFor("One Piece") });
    const firstCard = cards[0];
    if (firstCard === undefined) {
      throw new Error("Expected a home card");
    }

    await user.keyboard("{Control>}k{/Control}");
    expect(await screen.findByPlaceholderText(ui.quickSearch.placeholder)).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByPlaceholderText(ui.quickSearch.placeholder)).not.toBeInTheDocument();

    await user.click(firstCard);
    expect(await screen.findByRole("dialog")).toHaveTextContent(ui.details.synopsisTitle);

    await user.keyboard("{Control>}k{/Control}");
    expect(screen.queryByPlaceholderText(ui.quickSearch.placeholder)).not.toBeInTheDocument();
  });

  it("shows completed anime only on the Completed page and removes them from the list", async () => {
    const completed = makeAnime({
      id: 154587,
      titleRomaji: "Sousou no Frieren",
      titleEnglish: "Frieren: Beyond Journey's End",
      status: "FINISHED",
      totalEpisodes: 28,
      lastWatchedEpisode: 28,
      completedAt: 1_700_000_400,
      completionSource: "auto",
    });
    vi.mocked(listFollowing).mockResolvedValueOnce([]);
    vi.mocked(listCompleted).mockResolvedValueOnce([completed]);
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByRole("heading", { level: 1, name: ui.pages.home.title })).toBeInTheDocument();
    expect(screen.getByText(ui.home.toWatchEmptyTitle)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: ui.details.openFor("Frieren: Beyond Journey's End") }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.nav.completed }));
    expect(
      await screen.findByRole("heading", { level: 1, name: ui.pages.completed.title }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: ui.details.openFor("Frieren: Beyond Journey's End") }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: ui.completed.removeAction("Frieren: Beyond Journey's End") }),
    );
    await waitFor(() => {
      expect(vi.mocked(clearAnimeCompletion)).toHaveBeenCalledWith(154587, expect.any(Number), true);
    });
  });
});
