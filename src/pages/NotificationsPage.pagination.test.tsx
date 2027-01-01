import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { NotificationsPage } from "@/pages/NotificationsPage";
import type { NotificationsController } from "@/hooks/useNotifications";
import { ui } from "@/i18n";
import type { EpisodeNotification } from "@/services/repositories/notificationRepository";
import { makeAnime } from "@/test/fixtures";

describe("NotificationsPage pagination and date filter", () => {
  it("paginates the inbox and filters by the received date", async () => {
    const user = userEvent.setup();
    const receivedDay = Math.floor(new Date(2024, 0, 15, 12).getTime() / 1000);
    const notifications: EpisodeNotification[] = Array.from({ length: 13 }, (_, index) => {
      const animeId = 300 + index;
      const title = `Notification ${String(index + 1).padStart(2, "0")}`;
      return {
        animeId,
        episodeNumber: 1,
        notifiedAt: index === 12 ? receivedDay : receivedDay - 86_400 * 30,
        isRead: index % 2 === 0,
        anime: makeAnime({ id: animeId, titleRomaji: title, titleEnglish: title }),
      };
    });
    const controller: NotificationsController = {
      notifications,
      unreadCount: notifications.filter((item) => !item.isRead).length,
      loading: false,
      error: false,
      refresh: vi.fn().mockResolvedValue(undefined),
      retry: vi.fn().mockResolvedValue(undefined),
      markRead: vi.fn().mockResolvedValue(undefined),
      hide: vi.fn().mockResolvedValue(undefined),
      restore: vi.fn().mockResolvedValue(undefined),
      clearAll: vi.fn().mockResolvedValue(undefined),
    };
    render(
      <NotificationsPage
        controller={controller}
        preferredPlatforms={[]}
        onOpenDetails={vi.fn()}
      />,
    );

    expect(screen.getAllByRole("listitem")).toHaveLength(12);
    await user.click(screen.getByRole("button", { name: ui.pagination.next }));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);

    fireEvent.change(screen.getByLabelText(ui.dateRange.from), { target: { value: "2024-01-15" } });
    fireEvent.change(screen.getByLabelText(ui.dateRange.to), { target: { value: "2024-01-15" } });
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Notification 13")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.notifications.clearAll })).toBeInTheDocument();
  });
});
