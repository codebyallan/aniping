import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ui } from "@/i18n";
import { DiscoverPage } from "@/pages/DiscoverPage";
import type * as AniListModule from "@/services/anilist";
import { AniListError, getAniListClient } from "@/services/anilist";
import {
  dismissRecommendation,
  listDismissedRecommendations,
  readRecommendationCache,
  restoreDismissedRecommendation,
  writeRecommendationCache,
} from "@/services/repositories/recommendationRepository";
import { makeAnime, makeAnimeMetadata } from "@/test/fixtures";
import { recommendationFollowedSignature } from "@/services/recommendationScoring";
import { RECOMMENDATION_CACHE_TTL_MS } from "@/services/recommendationCache";
import {
  SEASON_CACHE_STORAGE_KEY,
  SEASON_CACHE_TTL_MS,
  writeSeasonCacheEntry,
} from "@/services/seasonCache";
import { getCurrentSeason, getNextSeason, getPreviousSeason, seasonCacheKey } from "@/lib/season";

const toastMocks = vi.hoisted(() => ({
  success: vi.fn<
    (message: string, options?: { action?: { label: string; onClick?: () => void } }) => void
  >(),
  error: vi.fn<(message: string) => void>(),
  warning: vi.fn<(message: string) => void>(),
}));

vi.mock("sonner", () => ({
  toast: toastMocks,
}));

vi.mock("@/services/anilist", async () => {
  const actual = await vi.importActual<typeof AniListModule>("@/services/anilist");
  return {
    ...actual,
    getAniListClient: vi.fn(),
  };
});

vi.mock("@/services/repositories/recommendationRepository", () => ({
  listDismissedRecommendations: vi.fn(),
  dismissRecommendation: vi.fn(),
  restoreDismissedRecommendation: vi.fn(),
  readRecommendationCache: vi.fn(),
  writeRecommendationCache: vi.fn(),
}));

const sourceAnime = makeAnime({
  id: 21,
  titleRomaji: "ONE PIECE",
  titleEnglish: "One Piece",
  genres: ["Action", "Adventure"],
});

const secondSource = makeAnime({
  id: 22,
  titleRomaji: "HUNTER×HUNTER",
  titleEnglish: "Hunter x Hunter",
  genres: ["Action"],
});

const thirdSource = makeAnime({
  id: 23,
  titleRomaji: "FULLMETAL ALCHEMIST",
  titleEnglish: "Fullmetal Alchemist",
  genres: ["Action", "Fantasy"],
});

const frierenMeta = makeAnimeMetadata({
  id: 154587,
  titleRomaji: "Sousou no Frieren",
  titleEnglish: "Frieren: Beyond Journey's End",
  genres: ["Adventure", "Drama", "Fantasy"],
  averageScore: 91,
});

describe("DiscoverPage", () => {
  const fetchRecommendationsMock = vi.fn();
  const fetchSeasonMock = vi.fn();
  const listDismissedMock = vi.mocked(listDismissedRecommendations);
  const dismissMock = vi.mocked(dismissRecommendation);
  const restoreMock = vi.mocked(restoreDismissedRecommendation);
  const readCacheMock = vi.mocked(readRecommendationCache);
  const writeCacheMock = vi.mocked(writeRecommendationCache);

  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.localStorage.removeItem(SEASON_CACHE_STORAGE_KEY);
    listDismissedMock.mockResolvedValue([]);
    dismissMock.mockResolvedValue(undefined);
    restoreMock.mockResolvedValue(undefined);
    readCacheMock.mockResolvedValue(null);
    writeCacheMock.mockResolvedValue(undefined);
    fetchSeasonMock.mockResolvedValue({
      results: [frierenMeta],
      hasNextPage: false,
      page: 1,
    });
    fetchRecommendationsMock.mockResolvedValue([
      {
        sourceId: 21,
        recommendations: [{ rating: 50, candidate: { anime: frierenMeta, isAdult: false, relations: [] } }],
      },
      {
        sourceId: 22,
        recommendations: [{ rating: 30, candidate: { anime: frierenMeta, isAdult: false, relations: [] } }],
      },
      {
        sourceId: 23,
        recommendations: [{ rating: 20, candidate: { anime: frierenMeta, isAdult: false, relations: [] } }],
      },
    ]);
    vi.mocked(getAniListClient).mockReturnValue({
      search: vi.fn(),
      fetchByIds: vi.fn(),
      fetchRelationsByIds: vi.fn(),
      fetchRecommendations: fetchRecommendationsMock,
      fetchSeason: fetchSeasonMock,
      fetchAiringSchedules: vi.fn(),
    });
  });

  function renderPage(overrides: Partial<Parameters<typeof DiscoverPage>[0]> = {}) {
    return render(
      <DiscoverPage
        following={[sourceAnime, secondSource, thirdSource]}
        followingLoading={false}
        followingError={false}
        onRetryFollowing={vi.fn().mockResolvedValue(undefined)}
        onFollow={vi.fn().mockResolvedValue(undefined)}
        onUnfollow={vi.fn().mockResolvedValue(undefined)}
        onOpenDetails={vi.fn()}
        onBrowse={vi.fn()}
        {...overrides}
      />,
    );
  }

  it("shows the empty state when the user follows no anime", async () => {
    const user = userEvent.setup();
    const onBrowse = vi.fn();
    renderPage({ following: [], onBrowse });

    expect(await screen.findByText(ui.discover.noFollowingTitle)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: ui.discover.browseAction }));
    expect(onBrowse).toHaveBeenCalledTimes(1);
  });

  it("renders loading skeleton while recommendations are loading", () => {
    readCacheMock.mockReturnValueOnce(new Promise(() => undefined));
    renderPage();

    expect(screen.getByRole("status", { name: ui.discover.loading })).toBeInTheDocument();
  });

  it("renders recommendation card details, reason, and opens the details sheet", async () => {
    const user = userEvent.setup();
    const onOpenDetails = vi.fn();
    renderPage({ onOpenDetails });

    expect(await screen.findByText("Frieren: Beyond Journey's End")).toBeInTheDocument();
    expect(screen.getByText(ui.anime.score(91))).toBeInTheDocument();
    expect(screen.getByText("Adventure")).toBeInTheDocument();
    expect(screen.getByText(ui.discover.reason("One Piece", 2))).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: ui.details.openFor("Frieren: Beyond Journey's End"),
      }),
    );
    expect(onOpenDetails).toHaveBeenCalledWith(expect.objectContaining({ id: 154587 }));
  });

  it("follows a recommendation and shows a toast with undo", async () => {
    const user = userEvent.setup();
    const onFollow = vi.fn().mockResolvedValue(undefined);
    const onUnfollow = vi.fn().mockResolvedValue(undefined);
    renderPage({ onFollow, onUnfollow });

    await user.click(
      await screen.findByRole("button", {
        name: ui.search.followAction("Frieren: Beyond Journey's End"),
      }),
    );

    await waitFor(() => {
      expect(onFollow).toHaveBeenCalledWith(frierenMeta);
      expect(toastMocks.success).toHaveBeenCalledTimes(1);
    });

    const [toastMessage, toastOptions] = toastMocks.success.mock.calls[0] ?? [];
    expect(toastMessage).toBe(ui.discover.followedToast("Frieren: Beyond Journey's End"));
    expect(toastOptions?.action?.label).toBe(ui.common.undo);
    toastOptions?.action?.onClick?.();
    await waitFor(() => {
      expect(onUnfollow).toHaveBeenCalledWith(154587);
    });
  });

  it("dismisses a recommendation and restores it via undo toast", async () => {
    const user = userEvent.setup();
    const dismissedItem = {
      animeId: 154587,
      titleRomaji: "Sousou no Frieren",
      titleEnglish: "Frieren: Beyond Journey's End",
      dismissedAt: 1_700_000_000,
    };
    listDismissedMock
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([dismissedItem])
      .mockResolvedValueOnce([]);

    renderPage();

    await user.click(
      await screen.findByRole("button", {
        name: ui.discover.notInterestedFor("Frieren: Beyond Journey's End"),
      }),
    );

    await waitFor(() => {
      expect(dismissMock).toHaveBeenCalledWith(
        {
          animeId: 154587,
          titleRomaji: "Sousou no Frieren",
          titleEnglish: "Frieren: Beyond Journey's End",
        },
        expect.any(Number),
      );
      expect(screen.getByText(ui.discover.allDismissedTitle)).toBeInTheDocument();
    });

    const [, toastOptions] = toastMocks.success.mock.calls[0] ?? [];
    expect(toastOptions?.action?.label).toBe(ui.common.undo);
    toastOptions?.action?.onClick?.();

    await waitFor(() => {
      expect(restoreMock).toHaveBeenCalledWith(154587);
    });
    expect(await screen.findByText("Frieren: Beyond Journey's End")).toBeInTheDocument();
  });

  it("shows cached results banner when offline or rate limited", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const signature = recommendationFollowedSignature([sourceAnime, secondSource, thirdSource]);
    readCacheMock.mockResolvedValueOnce({
      items: [{ anime: frierenMeta, score: 4, sources: [{ id: 21, title: "One Piece" }] }],
      followedSignature: signature,
      updatedAt: Date.now() - RECOMMENDATION_CACHE_TTL_MS - 1,
    });
    fetchRecommendationsMock.mockRejectedValueOnce(
      new AniListError("rate-limit", "rate limit exceeded"),
    );

    renderPage();

    expect(await screen.findByText(ui.discover.cachedNotice)).toBeInTheDocument();
    expect(screen.getByText("Frieren: Beyond Journey's End")).toBeInTheDocument();
    errorSpy.mockRestore();
  });

  it("shows an alert and retry button when loading dismissed titles fails", async () => {
    const user = userEvent.setup();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    listDismissedMock.mockRejectedValueOnce(new Error("db error")).mockResolvedValueOnce([]);

    renderPage();

    expect(await screen.findByText(ui.settings.dismissed.loadError)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: ui.common.retry }));

    await waitFor(() => {
      expect(screen.queryByText(ui.settings.dismissed.loadError)).not.toBeInTheDocument();
    });
    errorSpy.mockRestore();
  });

  it("renders 'For you' and 'This season' tabs and loads seasonal anime lazily", async () => {
    const user = userEvent.setup();
    renderPage({ following: [] });

    expect(screen.getByRole("tab", { name: ui.discover.tabs.forYou })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(fetchSeasonMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("tab", { name: ui.discover.tabs.thisSeason }));

    expect(await screen.findByText("Frieren: Beyond Journey's End")).toBeInTheDocument();
    expect(fetchSeasonMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText(ui.anime.score(91))).toBeInTheDocument();
    expect(screen.getByText("Adventure")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.discover.season.refresh })).toBeEnabled();
  });

  it("keeps titles marked 'Not interested' visible in 'This season' and shows 'Following' state", async () => {
    const user = userEvent.setup();
    const followedMeta = makeAnimeMetadata({
      id: 21,
      titleRomaji: "ONE PIECE",
      titleEnglish: "One Piece",
      genres: ["Action"],
      averageScore: 88,
      nextEpisodeNumber: 1182,
      nextEpisodeAiringAt: Math.floor(Date.now() / 1000) + 3 * 3600,
    });
    listDismissedMock.mockResolvedValue([
      {
        animeId: 154587,
        titleRomaji: "Sousou no Frieren",
        titleEnglish: "Frieren: Beyond Journey's End",
        dismissedAt: 1_700_000_000,
      },
    ]);
    fetchSeasonMock.mockResolvedValueOnce({
      results: [frierenMeta, followedMeta],
      hasNextPage: false,
      page: 1,
    });

    const onOpenDetails = vi.fn();
    renderPage({ onOpenDetails });

    await user.click(screen.getByRole("tab", { name: ui.discover.tabs.thisSeason }));

    expect(await screen.findByText("Frieren: Beyond Journey's End")).toBeInTheDocument();
    expect(screen.getByText("One Piece")).toBeInTheDocument();

    const followingButton = screen.getByRole("button", {
      name: ui.search.unfollowAction("One Piece"),
    });
    expect(followingButton).toHaveAttribute("aria-pressed", "true");
    expect(followingButton).toHaveTextContent(ui.common.following);

    const followButton = screen.getByRole("button", {
      name: ui.search.followAction("Frieren: Beyond Journey's End"),
    });
    expect(followButton).toHaveAttribute("aria-pressed", "false");
    expect(followButton).toHaveTextContent(ui.common.follow);

    await user.click(
      screen.getByRole("button", {
        name: ui.details.openFor("Frieren: Beyond Journey's End"),
      }),
    );
    expect(onOpenDetails).toHaveBeenCalledWith(expect.objectContaining({ id: 154587 }));
  });

  it("switches between previous, current, and next season", async () => {
    const user = userEvent.setup();
    const current = getCurrentSeason();
    const prev = getPreviousSeason(current);
    const next = getNextSeason(current);
    renderPage({ following: [] });

    await user.click(screen.getByRole("tab", { name: ui.discover.tabs.thisSeason }));
    await screen.findByText("Frieren: Beyond Journey's End");

    await user.click(
      screen.getByRole("button", { name: ui.discover.season.seasonLabel(prev.season, prev.year) }),
    );
    await waitFor(() => {
      expect(fetchSeasonMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ season: prev.season, year: prev.year }),
        1,
      );
    });

    await user.click(
      screen.getByRole("button", { name: ui.discover.season.seasonLabel(next.season, next.year) }),
    );
    await waitFor(() => {
      expect(fetchSeasonMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ season: next.season, year: next.year }),
        1,
      );
    });
  });

  it("supports load more pagination and offline cached results banner", async () => {
    const user = userEvent.setup();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const current = getCurrentSeason();
    const key = seasonCacheKey({
      season: current.season,
      year: current.year,
      sort: "POPULARITY_DESC",
      genre: null,
      format: null,
    });
    writeSeasonCacheEntry(key, {
      items: [frierenMeta],
      hasNextPage: true,
      page: 1,
      updatedAt: Date.now() - SEASON_CACHE_TTL_MS - 1_000,
    });
    fetchSeasonMock.mockRejectedValueOnce(new AniListError("network", "offline"));

    renderPage({ following: [] });
    await user.click(screen.getByRole("tab", { name: ui.discover.tabs.thisSeason }));

    expect(await screen.findByText(ui.discover.season.cachedNotice)).toBeInTheDocument();
    expect(screen.getByText("Frieren: Beyond Journey's End")).toBeInTheDocument();

    const secondShow = makeAnimeMetadata({
      id: 999,
      titleRomaji: "Second Show",
      titleEnglish: "Second Show",
    });
    fetchSeasonMock.mockResolvedValueOnce({
      results: [secondShow],
      hasNextPage: false,
      page: 2,
    });

    await user.click(screen.getByRole("button", { name: ui.discover.season.loadMore }));
    expect(await screen.findByText("Second Show")).toBeInTheDocument();
    expect(fetchSeasonMock).toHaveBeenLastCalledWith(expect.anything(), 2);
    errorSpy.mockRestore();
  });

  it("filters by genre and format and clears filters from the empty state", async () => {
    const user = userEvent.setup();
    renderPage({ following: [] });

    await user.click(screen.getByRole("tab", { name: ui.discover.tabs.thisSeason }));
    await screen.findByText("Frieren: Beyond Journey's End");

    fetchSeasonMock.mockResolvedValueOnce({ results: [], hasNextPage: false, page: 1 });
    await user.click(screen.getByLabelText(ui.discover.season.genreLabel));
    await user.click(await screen.findByRole("option", { name: "Mecha" }));

    await waitFor(() => {
      expect(fetchSeasonMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ genre: "Mecha" }),
        1,
      );
    });
    expect(await screen.findByText(ui.discover.season.emptyTitle)).toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: ui.discover.season.clearFilters })[0]!);
    expect(await screen.findByText("Frieren: Beyond Journey's End")).toBeInTheDocument();
    expect(fetchSeasonMock).toHaveBeenCalledTimes(2);
  });

  it("follows and unfollows from 'This season'", async () => {
    const user = userEvent.setup();
    const onFollow = vi.fn().mockResolvedValue(undefined);
    renderPage({ following: [], onFollow });

    await user.click(screen.getByRole("tab", { name: ui.discover.tabs.thisSeason }));
    await user.click(
      await screen.findByRole("button", {
        name: ui.search.followAction("Frieren: Beyond Journey's End"),
      }),
    );

    await waitFor(() => {
      expect(onFollow).toHaveBeenCalledWith(frierenMeta);
      expect(toastMocks.success).toHaveBeenCalledWith(
        ui.discover.followedToast("Frieren: Beyond Journey's End"),
        expect.anything(),
      );
    });
  });

  it("treats completed anime as recommendation sources and keeps them excluded from suggestions", async () => {
    const completedSource = makeAnime({
      id: 21,
      titleRomaji: "ONE PIECE",
      titleEnglish: "One Piece",
      genres: ["Action", "Adventure"],
      completedAt: 1_700_000_000,
      completionSource: "auto",
    });
    const completedMeta = makeAnimeMetadata({
      id: 21,
      titleRomaji: "ONE PIECE",
      titleEnglish: "One Piece",
      genres: ["Action"],
    });
    fetchRecommendationsMock.mockResolvedValueOnce([
      {
        sourceId: 21,
        recommendations: [
          { rating: 50, candidate: { anime: completedMeta, isAdult: false, relations: [] } },
          { rating: 50, candidate: { anime: frierenMeta, isAdult: false, relations: [] } },
        ],
      },
    ]);
    const onOpenDetails = vi.fn();
    renderPage({ following: [], completed: [completedSource], onOpenDetails });

    expect(await screen.findByText("Frieren: Beyond Journey's End")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ui.details.openFor("One Piece") })).not.toBeInTheDocument();
    expect(fetchRecommendationsMock).toHaveBeenCalledWith([21]);
    expect(screen.queryByText(ui.discover.noFollowingTitle)).not.toBeInTheDocument();

    const user = userEvent.setup();
    fetchSeasonMock.mockResolvedValueOnce({ results: [completedMeta], hasNextPage: false, page: 1 });
    await user.click(screen.getByRole("tab", { name: ui.discover.tabs.thisSeason }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: ui.search.unfollowAction("One Piece") }),
      ).toBeInTheDocument();
    });
  });
});
