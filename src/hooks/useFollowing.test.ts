import { act, renderHook, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useFollowing } from "@/hooks/useFollowing";
import {
  clearAnimeCompletion,
  followAnime,
  listCompleted,
  listFollowing,
  setAnimeCompleted,
  setAnimeFavorite,
  setAnimeLastWatchedEpisode,
  unfollowAnime,
} from "@/services/repositories/animeRepository";
import { makeAnime } from "@/test/fixtures";
import { ui } from "@/i18n";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/services/repositories/animeRepository", () => ({
  listFollowing: vi.fn(),
  listCompleted: vi.fn(),
  followAnime: vi.fn(),
  unfollowAnime: vi.fn(),
  setAnimeFavorite: vi.fn(),
  setAnimeNotificationsMuted: vi.fn(),
  setAnimeNotificationDelay: vi.fn(),
  setAnimeLastWatchedEpisode: vi.fn(),
  setManualWatchLink: vi.fn(),
  setAnimeCompleted: vi.fn(),
  clearAnimeCompletion: vi.fn(),
}));

const NOW = 1_800_000_000;

type ToastCall = [
  string,
  options?: { action?: { label: string; onClick?: () => void } },
];

function lastToast(): ToastCall {
  const calls = vi.mocked(toast.success).mock.calls;
  const call = calls[calls.length - 1];
  if (call === undefined) {
    throw new Error("Expected a success toast");
  }
  return call as ToastCall;
}

describe("useFollowing completion behavior", () => {
  const listFollowingMock = vi.mocked(listFollowing);
  const listCompletedMock = vi.mocked(listCompleted);
  const setCompletedMock = vi.mocked(setAnimeCompleted);
  const clearCompletionMock = vi.mocked(clearAnimeCompletion);
  const setWatchedMock = vi.mocked(setAnimeLastWatchedEpisode);
  const setFavoriteMock = vi.mocked(setAnimeFavorite);
  const followMock = vi.mocked(followAnime);
  const unfollowMock = vi.mocked(unfollowAnime);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Date, "now").mockReturnValue(NOW * 1000);
    listFollowingMock.mockResolvedValue([]);
    listCompletedMock.mockResolvedValue([]);
    setCompletedMock.mockResolvedValue(undefined);
    clearCompletionMock.mockResolvedValue(undefined);
    setWatchedMock.mockResolvedValue(undefined);
    setFavoriteMock.mockResolvedValue(undefined);
    followMock.mockResolvedValue(undefined);
    unfollowMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function renderLoaded(
    following = [] as ReturnType<typeof makeAnime>[],
    completed = [] as ReturnType<typeof makeAnime>[],
  ) {
    listFollowingMock.mockResolvedValue(following);
    listCompletedMock.mockResolvedValue(completed);
    const rendered = renderHook(() => useFollowing());
    await waitFor(() => {
      expect(rendered.result.current.loading).toBe(false);
    });
    expect(rendered.result.current.following).toEqual(following);
    expect(rendered.result.current.completed).toEqual(completed);
    return rendered;
  }

  it("loads both followed and completed lists", async () => {
    const following = [makeAnime({ id: 21 })];
    const completed = [
      makeAnime({ id: 22, completedAt: NOW, completionSource: "auto" }),
    ];
    await renderLoaded(following, completed);

    expect(listFollowingMock).toHaveBeenCalledTimes(1);
    expect(listCompletedMock).toHaveBeenCalledTimes(1);
  });

  it("auto-completes a finished anime when progress reaches the total and offers undo", async () => {
    const anime = makeAnime({
      status: "FINISHED",
      totalEpisodes: 12,
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      lastWatchedEpisode: 11,
    });
    const { result } = await renderLoaded([anime]);

    await act(async () => {
      await result.current.setLastWatchedEpisode(21, 12);
    });

    expect(setWatchedMock).toHaveBeenCalledWith(21, 12, NOW);
    expect(setCompletedMock).toHaveBeenCalledWith(21, "auto", NOW);
    expect(clearCompletionMock).not.toHaveBeenCalled();
    const [message, options] = lastToast();
    expect(message).toBe(ui.completed.autoCompleteToast("One Piece"));
    expect(options?.action?.label).toBe(ui.common.undo);

    options?.action?.onClick?.();
    await waitFor(() => {
      expect(clearCompletionMock).toHaveBeenCalledWith(21, NOW, true);
    });
  });

  it("does not auto-complete while an anime is still releasing", async () => {
    const anime = makeAnime({
      status: "RELEASING",
      totalEpisodes: 12,
      nextEpisodeNumber: 13,
      nextEpisodeAiringAt: null,
      lastWatchedEpisode: 11,
    });
    const { result } = await renderLoaded([anime]);

    await act(async () => {
      await result.current.setLastWatchedEpisode(21, 12);
    });

    expect(setWatchedMock).toHaveBeenCalledWith(21, 12, NOW);
    expect(setCompletedMock).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("returns an automatically completed anime to Following when progress is lowered", async () => {
    const completed = makeAnime({
      status: "FINISHED",
      totalEpisodes: 12,
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      lastWatchedEpisode: 12,
      completedAt: NOW - 100,
      completionSource: "auto",
    });
    const { result } = await renderLoaded([], [completed]);

    await act(async () => {
      await result.current.setLastWatchedEpisode(21, 5);
    });

    expect(setWatchedMock).toHaveBeenCalledWith(21, 5, NOW);
    expect(clearCompletionMock).toHaveBeenCalledWith(21, NOW, false);
    expect(setCompletedMock).not.toHaveBeenCalled();
  });

  it("keeps a manually completed anime completed when progress is lowered", async () => {
    const completed = makeAnime({
      status: "FINISHED",
      totalEpisodes: 12,
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      lastWatchedEpisode: 12,
      completedAt: NOW - 100,
      completionSource: "manual",
    });
    const { result } = await renderLoaded([], [completed]);

    await act(async () => {
      await result.current.setLastWatchedEpisode(21, 5);
    });

    expect(setWatchedMock).toHaveBeenCalledWith(21, 5, NOW);
    expect(clearCompletionMock).not.toHaveBeenCalled();
    expect(setCompletedMock).not.toHaveBeenCalled();
  });

  it("moves to completed and marks all episodes watched when requested", async () => {
    const anime = makeAnime({
      status: "FINISHED",
      totalEpisodes: 12,
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      lastWatchedEpisode: 5,
    });
    const { result } = await renderLoaded([anime]);

    await act(async () => {
      await result.current.moveToCompleted(21, true);
    });

    expect(setWatchedMock).toHaveBeenCalledWith(21, 12, NOW);
    expect(setCompletedMock).toHaveBeenCalledWith(21, "manual", NOW);
    const [message, options] = lastToast();
    expect(message).toBe(ui.completed.completeToast("One Piece"));
    expect(options?.action?.label).toBe(ui.common.undo);

    options?.action?.onClick?.();
    await waitFor(() => {
      expect(clearCompletionMock).toHaveBeenCalledWith(21, NOW, true);
    });
  });

  it("moves to completed without touching progress when mark-all is declined", async () => {
    const anime = makeAnime({
      status: "FINISHED",
      totalEpisodes: 12,
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      lastWatchedEpisode: 5,
    });
    const { result } = await renderLoaded([anime]);

    await act(async () => {
      await result.current.moveToCompleted(21, false);
    });

    expect(setWatchedMock).not.toHaveBeenCalled();
    expect(setCompletedMock).toHaveBeenCalledWith(21, "manual", NOW);
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("moves to completed without prompt side effects when progress is unknown", async () => {
    const anime = makeAnime({
      status: "RELEASING",
      totalEpisodes: null,
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      lastWatchedEpisode: 5,
    });
    const { result } = await renderLoaded([anime]);

    await act(async () => {
      await result.current.moveToCompleted(21, true);
    });

    expect(setWatchedMock).not.toHaveBeenCalled();
    expect(setCompletedMock).toHaveBeenCalledWith(21, "manual", NOW);
  });

  it("clamps mark-all to the aired episodes of a releasing series", async () => {
    const anime = makeAnime({
      status: "RELEASING",
      totalEpisodes: 24,
      nextEpisodeNumber: 6,
      nextEpisodeAiringAt: NOW * 1000,
      lastWatchedEpisode: 2,
    });
    const { result } = await renderLoaded([anime]);

    await act(async () => {
      await result.current.moveToCompleted(21, true);
    });

    expect(setWatchedMock).toHaveBeenCalledWith(21, 5, NOW);
    expect(setCompletedMock).toHaveBeenCalledWith(21, "manual", NOW);
  });

  it("removes from completed without changing progress or unfollowing and offers undo", async () => {
    const completedAt = NOW - 500;
    const completed = makeAnime({
      status: "FINISHED",
      totalEpisodes: 12,
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      lastWatchedEpisode: 12,
      isFavorite: true,
      completedAt,
      completionSource: "manual",
    });
    const { result } = await renderLoaded([], [completed]);

    await act(async () => {
      await result.current.removeFromCompleted(21);
    });

    expect(clearCompletionMock).toHaveBeenCalledWith(21, NOW, true);
    expect(setWatchedMock).not.toHaveBeenCalled();
    expect(unfollowMock).not.toHaveBeenCalled();
    const [message, options] = lastToast();
    expect(message).toBe(ui.completed.removeToast("One Piece"));
    expect(options?.action?.label).toBe(ui.common.undo);

    options?.action?.onClick?.();
    await waitFor(() => {
      expect(setCompletedMock).toHaveBeenCalledWith(21, "manual", completedAt);
    });
  });
});
