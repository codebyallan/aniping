import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useNotifications } from "@/hooks/useNotifications";
import {
  countUnreadEpisodeNotifications,
  hideAllDeliveredEpisodeNotifications,
  listDeliveredEpisodeNotifications,
  markEpisodeNotificationRead,
  setEpisodeNotificationHidden,
} from "@/services/repositories/notificationRepository";
import { makeAnime } from "@/test/fixtures";

vi.mock("@/services/repositories/notificationRepository", () => ({
  countUnreadEpisodeNotifications: vi.fn(),
  hideAllDeliveredEpisodeNotifications: vi.fn(),
  listDeliveredEpisodeNotifications: vi.fn(),
  markEpisodeNotificationRead: vi.fn(),
  setEpisodeNotificationHidden: vi.fn(),
}));

const notification = {
  animeId: 21,
  episodeNumber: 1181,
  notifiedAt: 1_700_000_000,
  isRead: false,
  anime: makeAnime(),
};

describe("useNotifications", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listDeliveredEpisodeNotifications).mockResolvedValue([notification]);
    vi.mocked(countUnreadEpisodeNotifications).mockResolvedValue(1);
    vi.mocked(markEpisodeNotificationRead).mockResolvedValue(undefined);
    vi.mocked(setEpisodeNotificationHidden).mockResolvedValue(undefined);
    vi.mocked(hideAllDeliveredEpisodeNotifications).mockResolvedValue(undefined);
  });

  it("loads notifications and the unread count", async () => {
    const { result } = renderHook(() => useNotifications());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.notifications).toEqual([notification]);
    expect(result.current.unreadCount).toBe(1);
    expect(result.current.error).toBe(false);
  });

  it("refreshes the unread count after another notification arrives", async () => {
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.loading).toBe(false));

    vi.mocked(countUnreadEpisodeNotifications).mockResolvedValueOnce(2);
    await act(async () => {
      await result.current.refresh();
    });

    expect(result.current.unreadCount).toBe(2);
  });

  it("marks read, removes, undoes removal, and clears all through the repository", async () => {
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.markRead(21, 1181);
      await result.current.hide(21, 1181);
      await result.current.restore(21, 1181);
      await result.current.clearAll();
    });

    expect(markEpisodeNotificationRead).toHaveBeenCalledWith(21, 1181);
    expect(setEpisodeNotificationHidden).toHaveBeenNthCalledWith(1, 21, 1181, true);
    expect(setEpisodeNotificationHidden).toHaveBeenNthCalledWith(2, 21, 1181, false);
    expect(hideAllDeliveredEpisodeNotifications).toHaveBeenCalledTimes(1);
  });
});
