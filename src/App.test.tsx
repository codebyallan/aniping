import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import App from "@/App";
import { useSettings } from "@/hooks/useSettings";
import { ui } from "@/i18n";
import { listFollowing } from "@/services/repositories/animeRepository";
import { makeAnime } from "@/test/fixtures";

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
  followAnime: vi.fn(),
  unfollowAnime: vi.fn(),
  setAnimeFavorite: vi.fn(),
  setAnimeLastWatchedEpisode: vi.fn(),
  setAnimeNotificationsMuted: vi.fn(),
  setAnimeNotificationDelay: vi.fn(),
  setManualWatchLink: vi.fn(),
  getAnimeById: vi.fn(),
  refreshAnime: vi.fn(),
}));

vi.mock("@/hooks/useEpisodeChecker", () => ({
  useEpisodeChecker: vi.fn(),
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
    },
    loading: false,
    error: false,
    savingKey: null,
    refresh: vi.fn().mockResolvedValue(undefined),
    retry: vi.fn().mockResolvedValue(undefined),
    update: vi.fn().mockResolvedValue(undefined),
  })),
}));

describe("App shell", () => {
  it("renders the sidebar and navigates between pages", async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByRole("navigation", { name: ui.nav.ariaLabel })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 1, name: ui.pages.home.title })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 2, name: ui.home.upcomingTitle })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: ui.home.followingTitle })).toBeInTheDocument();
    expect(screen.getByText(ui.home.followingEmptyTitle)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.nav.search }));
    expect(await screen.findByRole("heading", { level: 1, name: ui.pages.search.title })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.nav.search })).toHaveAttribute("aria-current", "page");

    await user.click(screen.getByRole("button", { name: ui.nav.settings }));
    expect(await screen.findByRole("heading", { level: 1, name: ui.pages.settings.title })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Notifications/ }));
    expect(
      await screen.findByRole("heading", { level: 1, name: ui.pages.notifications.title }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.nav.home }));
    expect(await screen.findByRole("heading", { level: 1, name: ui.pages.home.title })).toBeInTheDocument();
  });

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
});
