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
  const listDismissedMock = vi.mocked(listDismissedRecommendations);
  const dismissMock = vi.mocked(dismissRecommendation);
  const restoreMock = vi.mocked(restoreDismissedRecommendation);
  const readCacheMock = vi.mocked(readRecommendationCache);
  const writeCacheMock = vi.mocked(writeRecommendationCache);

  beforeEach(() => {
    vi.clearAllMocks();
    listDismissedMock.mockResolvedValue([]);
    dismissMock.mockResolvedValue(undefined);
    restoreMock.mockResolvedValue(undefined);
    readCacheMock.mockResolvedValue(null);
    writeCacheMock.mockResolvedValue(undefined);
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
      fetchRecommendations: fetchRecommendationsMock,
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
});
