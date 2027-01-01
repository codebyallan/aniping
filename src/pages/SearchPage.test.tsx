import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { useMemo } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useFollowing } from "@/hooks/useFollowing";
import { ui } from "@/i18n";
import { SearchPage } from "@/pages/SearchPage";
import { getAniListClient, type AniListClient } from "@/services/anilist";
import {
  followAnime,
  listFollowing,
  setAnimeLastWatchedEpisode,
  setManualWatchLink,
  unfollowAnime,
} from "@/services/repositories/animeRepository";
import { makeAnimeMetadata } from "@/test/fixtures";
import type { Anime } from "@/types/domain";

vi.mock("@/services/anilist", () => ({
  getAniListClient: vi.fn(),
}));

vi.mock("@/services/repositories/animeRepository", () => ({
  listFollowing: vi.fn(),
  listCompleted: vi.fn().mockResolvedValue([]),
  followAnime: vi.fn(),
  unfollowAnime: vi.fn(),
  setAnimeFavorite: vi.fn(),
  setAnimeNotificationsMuted: vi.fn(),
  setAnimeNotificationDelay: vi.fn(),
  setAnimeLastWatchedEpisode: vi.fn(),
  setManualWatchLink: vi.fn(),
  getAnimeById: vi.fn(),
  refreshAnime: vi.fn(),
  setAnimeCompleted: vi.fn(),
  clearAnimeCompletion: vi.fn(),
}));

const store = new Map<number, Anime>();
const searchMock = vi.fn<AniListClient["search"]>();

function SearchHarness() {
  const following = useFollowing();
  const followedIds = useMemo(() => new Set(following.following.map((anime) => anime.id)), [following.following]);
  const watchedProgressById = useMemo(
    () => new Map(following.following.map((anime) => [anime.id, anime.lastWatchedEpisode])),
    [following.following],
  );
  return (
    <SearchPage
      followedIds={followedIds}
      watchedProgressById={watchedProgressById}
      onFollow={following.follow}
      onUnfollow={following.unfollow}
    />
  );
}

async function typeSearch(query: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(ui.search.inputLabel), query);
  return user;
}

describe("SearchPage and follow flow", () => {
  beforeEach(() => {
    store.clear();
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    vi.mocked(listFollowing).mockImplementation(() => Promise.resolve([...store.values()]));
    vi.mocked(followAnime).mockImplementation((metadata, baseline) => {
      store.set(metadata.id, {
        ...metadata,
        manualWatchUrl: null,
        manualWatchLabel: null,
        isFavorite: false,
        notificationsMuted: false,
        notificationDelayMinutes: null,
        lastWatchedEpisode: 0,
        followedAt: baseline.followedAt,
        followedAtEpisode: baseline.followedAtEpisode,
        updatedAt: baseline.followedAt,
        completedAt: null,
        completionSource: null,
        completionManualOverride: false,
      });
      return Promise.resolve();
    });
    vi.mocked(unfollowAnime).mockImplementation((id) => {
      store.delete(id);
      return Promise.resolve();
    });
    vi.mocked(setAnimeLastWatchedEpisode).mockResolvedValue(undefined);
    vi.mocked(setManualWatchLink).mockResolvedValue(undefined);
    vi.mocked(getAniListClient).mockReturnValue({
      search: searchMock,
      fetchByIds: vi.fn(),
      fetchRelationsByIds: vi.fn(),
      fetchRecommendations: vi.fn(),
      fetchSeason: vi.fn(),
      fetchAiringSchedules: vi.fn(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows the idle state before a query is typed", () => {
    render(<SearchHarness />);

    expect(screen.getByText(ui.search.idleTitle)).toBeInTheDocument();
    expect(screen.getByText(ui.search.idleTitle).parentElement?.querySelector("svg")).toHaveClass(
      "animate-empty-state-search",
    );
    expect(searchMock).not.toHaveBeenCalled();
  });

  it("searches, follows with the latest-aired baseline, and unfollows", async () => {
    const anime = makeAnimeMetadata();
    searchMock.mockResolvedValue({ results: [anime], hasNextPage: false });
    render(<SearchHarness />);

    const user = await typeSearch("one piece");

    expect(await screen.findByRole("heading", { level: 2, name: "One Piece" })).toBeInTheDocument();
    expect(searchMock).toHaveBeenCalledTimes(1);
    expect(searchMock).toHaveBeenCalledWith("one piece", 1);
    expect(screen.getByText(ui.search.resultsCount(1))).toBeInTheDocument();

    const followButton = screen.getByRole("button", { name: ui.search.followAction("One Piece") });
    await user.click(followButton);

    const unfollowButton = await screen.findByRole("button", { name: ui.search.unfollowAction("One Piece") });
    expect(unfollowButton).toHaveTextContent(ui.common.following);
    expect(store.get(21)?.followedAtEpisode).toBe(1181);
    const [, baseline] = vi.mocked(followAnime).mock.calls[0] ?? [];
    expect(baseline?.followedAtEpisode).toBe(1181);
    expect(typeof baseline?.followedAt).toBe("number");

    await user.click(unfollowButton);

    expect(await screen.findByRole("button", { name: ui.search.followAction("One Piece") })).toBeInTheDocument();
    expect(store.size).toBe(0);
    expect(unfollowAnime).toHaveBeenCalledWith(21, expect.any(Number));
  });

  it("warns before unfollowing a result with watched progress and allows cancel", async () => {
    const anime = makeAnimeMetadata();
    store.set(21, {
      ...anime,
      manualWatchUrl: null,
      manualWatchLabel: null,
      isFavorite: false,
      notificationsMuted: false,
      notificationDelayMinutes: null,
      lastWatchedEpisode: 5,
      followedAt: 1,
      followedAtEpisode: 1181,
      updatedAt: 1,
      completedAt: null,
      completionSource: null,
      completionManualOverride: false,
    });
    searchMock.mockResolvedValue({ results: [anime], hasNextPage: false });
    render(<SearchHarness />);

    const user = await typeSearch("one piece");
    await user.click(
      await screen.findByRole("button", { name: ui.search.unfollowAction("One Piece") }),
    );

    expect(screen.getByRole("alert")).toHaveTextContent(ui.details.unfollowProgressWarning);
    expect(unfollowAnime).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: ui.common.cancel }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(store.has(21)).toBe(true);

    await user.click(screen.getByRole("button", { name: ui.search.unfollowAction("One Piece") }));
    await user.click(screen.getByRole("button", { name: ui.details.unfollowProgressConfirm }));

    await waitFor(() => {
      expect(unfollowAnime).toHaveBeenCalledWith(21, expect.any(Number));
    });
    expect(store.has(21)).toBe(false);
  });

  it("shows the empty state when the search has no results", async () => {
    searchMock.mockResolvedValue({ results: [], hasNextPage: false });
    render(<SearchHarness />);

    await typeSearch("zzzz");

    expect(await screen.findByText(ui.search.noResultsTitle, {}, { timeout: 2500 })).toBeInTheDocument();
    expect(screen.getByText(ui.search.noResultsDescription("zzzz"))).toBeInTheDocument();
    expect(screen.getByText(ui.search.noResultsTitle).parentElement?.querySelector("svg")).toHaveClass(
      "animate-empty-state-search",
    );
  });

  it("shows an error with retry and recovers on retry", async () => {
    const anime = makeAnimeMetadata({ id: 154587, titleEnglish: "Frieren", titleRomaji: "Sousou no Frieren" });
    searchMock.mockRejectedValueOnce(new Error("network down"));
    searchMock.mockResolvedValueOnce({ results: [anime], hasNextPage: false });
    render(<SearchHarness />);

    const user = await typeSearch("frieren");

    expect(await screen.findByText(ui.search.errorTitle, {}, { timeout: 2500 })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(document.querySelector(".animate-empty-state-search")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.common.retry }));

    expect(await screen.findByRole("heading", { level: 2, name: "Frieren" })).toBeInTheDocument();
    expect(searchMock).toHaveBeenCalledTimes(2);
  });

  it("loads the next page and does not duplicate results", async () => {
    const first = makeAnimeMetadata();
    const second = makeAnimeMetadata({ id: 16498, titleEnglish: "Attack on Titan", titleRomaji: "Shingeki no Kyojin" });
    searchMock.mockResolvedValueOnce({ results: [first], hasNextPage: true });
    searchMock.mockResolvedValueOnce({ results: [first, second], hasNextPage: false });
    render(<SearchHarness />);

    const user = await typeSearch("a");
    expect(await screen.findByRole("heading", { level: 2, name: "One Piece" }, { timeout: 2500 })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.search.loadMore }));

    expect(await screen.findByRole("heading", { level: 2, name: "Attack on Titan" })).toBeInTheDocument();
    expect(searchMock).toHaveBeenLastCalledWith("a", 2);
    expect(screen.getAllByRole("heading", { level: 2, name: "One Piece" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: ui.search.loadMore })).not.toBeInTheDocument();
  });

  it("reports a follow failure and re-enables the button", async () => {
    const anime = makeAnimeMetadata();
    searchMock.mockResolvedValue({ results: [anime], hasNextPage: false });
    vi.mocked(followAnime).mockRejectedValueOnce(new Error("disk full"));
    const toastSpy = vi.spyOn(toast, "error").mockReturnValue("toast-id");
    render(<SearchHarness />);

    const user = await typeSearch("one piece");
    const followButton = await screen.findByRole(
      "button",
      { name: ui.search.followAction("One Piece") },
      { timeout: 2500 },
    );
    await user.click(followButton);

    await waitFor(() => {
      expect(toastSpy).toHaveBeenCalledWith(ui.search.followError);
    });
    expect(screen.getByRole("button", { name: ui.search.followAction("One Piece") })).toBeEnabled();
    expect(store.size).toBe(0);
  });
});
