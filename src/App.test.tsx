import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import App from "@/App";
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
  setManualWatchUrl: vi.fn(),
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
  useSettings: () => ({
    settings: {
      language: "en-US",
      notificationsEnabled: true,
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
  }),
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
});
