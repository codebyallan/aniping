import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Toaster } from "sonner";
import { describe, expect, it, vi } from "vitest";

import { NotificationsPage } from "@/pages/NotificationsPage";
import type { NotificationsController } from "@/hooks/useNotifications";
import { ui } from "@/i18n";
import { openExternalUrl } from "@/services/native";
import { makeAnime } from "@/test/fixtures";

vi.mock("@/services/native", () => ({
  openExternalUrl: vi.fn().mockResolvedValue(undefined),
}));

function createController(
  overrides: Partial<NotificationsController> = {},
): NotificationsController {
  return {
    notifications: [
      {
        animeId: 21,
        episodeNumber: 1181,
        notifiedAt: 1_700_000_000,
        isRead: false,
        anime: makeAnime({ manualWatchUrl: "https://example.com/watch" }),
      },
    ],
    unreadCount: 1,
    loading: false,
    error: false,
    refresh: vi.fn().mockResolvedValue(undefined),
    retry: vi.fn().mockResolvedValue(undefined),
    markRead: vi.fn().mockResolvedValue(undefined),
    hide: vi.fn().mockResolvedValue(undefined),
    restore: vi.fn().mockResolvedValue(undefined),
    clearAll: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function renderPage(
  controller = createController(),
  onOpenDetails = vi.fn(),
  preferredPlatforms: readonly string[] = ["Netflix", "Crunchyroll"],
) {
  render(
    <>
      <NotificationsPage
        controller={controller}
        preferredPlatforms={preferredPlatforms}
        onOpenDetails={onOpenDetails}
      />
      <Toaster />
    </>,
  );
  return { controller, onOpenDetails };
}

describe("NotificationsPage", () => {
  it("animates the empty notification state", () => {
    renderPage(createController({ notifications: [], unreadCount: 0 }));

    expect(screen.getByText(ui.notifications.emptyTitle).parentElement?.querySelector("svg")).toHaveClass(
      "animate-empty-state-bell",
    );
  });

  it("does not animate empty state icons while loading or showing an error", () => {
    const { rerender } = render(
      <>
        <NotificationsPage
          controller={createController({ loading: true, notifications: [], unreadCount: 0 })}
          preferredPlatforms={["Netflix", "Crunchyroll"]}
          onOpenDetails={vi.fn()}
        />
        <Toaster />
      </>,
    );

    expect(screen.getByRole("status", { name: ui.notifications.loading })).toBeInTheDocument();
    expect(document.querySelector("[class*=\"animate-empty-state-\"]")).not.toBeInTheDocument();

    rerender(
      <>
        <NotificationsPage
          controller={createController({ error: true, notifications: [], unreadCount: 0 })}
          preferredPlatforms={["Netflix", "Crunchyroll"]}
          onOpenDetails={vi.fn()}
        />
        <Toaster />
      </>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(ui.notifications.loadErrorTitle);
    expect(document.querySelector("[class*=\"animate-empty-state-\"]")).not.toBeInTheDocument();
  });

  it("opens anime details and marks the selected episode as read", async () => {
    const user = userEvent.setup();
    const { controller, onOpenDetails } = renderPage();

    await user.click(
      screen.getByRole("button", { name: ui.notifications.openDetails("One Piece", 1181) }),
    );

    expect(onOpenDetails).toHaveBeenCalledWith(controller.notifications[0]?.anime);
    await waitFor(() => {
      expect(controller.markRead).toHaveBeenCalledWith(21, 1181);
    });
  });

  it("opens the prioritized watch link and marks the item as read", async () => {
    const user = userEvent.setup();
    const { controller } = renderPage();

    await user.click(screen.getByRole("button", { name: ui.notifications.openWatchLink("One Piece") }));

    await waitFor(() => {
      expect(controller.markRead).toHaveBeenCalledWith(21, 1181);
      expect(openExternalUrl).toHaveBeenCalledWith("https://example.com/watch");
    });
  });

  it("does not use an unchecked platform for a notification watch action", async () => {
    const anime = makeAnime({
      nextEpisodeNumber: 13,
      streamingEpisodes: [
        {
          title: "Episode 12",
          url: "https://www.netflix.com/watch/episode-12",
          site: "Netflix",
        },
      ],
    });
    const controller = createController({
      notifications: [
        {
          animeId: 21,
          episodeNumber: 1181,
          notifiedAt: 1_700_000_000,
          isRead: false,
          anime,
        },
      ],
    });
    renderPage(controller, vi.fn(), ["Crunchyroll"]);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: ui.notifications.openWatchLink("One Piece") }));

    await waitFor(() => {
      expect(openExternalUrl).toHaveBeenCalledWith("https://anilist.co/anime/21");
    });
  });

  it("hides one notification and offers undo", async () => {
    const user = userEvent.setup();
    const { controller } = renderPage();

    await user.click(screen.getByRole("button", { name: ui.notifications.remove("One Piece") }));
    await waitFor(() => {
      expect(controller.hide).toHaveBeenCalledWith(21, 1181);
    });
    await user.click(await screen.findByRole("button", { name: ui.common.undo }));

    expect(controller.restore).toHaveBeenCalledWith(21, 1181);
  });

  it("confirms before hiding all notifications", async () => {
    const user = userEvent.setup();
    const { controller } = renderPage();

    await user.click(screen.getByRole("button", { name: ui.notifications.clearAll }));
    expect(screen.getByRole("dialog")).toHaveTextContent(ui.notifications.clearAllDescription);
    await user.click(screen.getByRole("button", { name: ui.notifications.confirmClearAll }));

    await waitFor(() => {
      expect(controller.clearAll).toHaveBeenCalledTimes(1);
    });
  });
});
