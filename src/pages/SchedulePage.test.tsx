import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setLanguage, ui } from "@/i18n";
import { SchedulePage } from "@/pages/SchedulePage";
import { getAniListClient, type AniListClient } from "@/services/anilist";
import { makeAnime } from "@/test/fixtures";

vi.mock("@/services/anilist", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("@/services/anilist");
  return {
    ...actual,
    getAniListClient: vi.fn(),
  };
});

function setOnline(online: boolean): void {
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    value: online,
  });
  window.dispatchEvent(new Event(online ? "online" : "offline"));
}

const DEFAULT_NOTIFICATION_SETTINGS = {
  notificationsEnabled: true,
  notifyOnlyFavorites: false,
  notificationDelayMinutes: 60,
};

describe("SchedulePage", () => {
  const fetchAiringSchedulesMock = vi.fn<AniListClient["fetchAiringSchedules"]>();
  const fixedNow = new Date(2026, 11, 30, 14, 0, 0, 0).getTime(); // Wed Dec 30 2026 14:00

  beforeEach(() => {
    window.localStorage.clear();
    setLanguage("en-US");
    setOnline(true);
    fetchAiringSchedulesMock.mockReset();
    fetchAiringSchedulesMock.mockResolvedValue({ schedules: [], hasNextPage: false });
    vi.mocked(getAniListClient).mockReturnValue({
      search: vi.fn(),
      fetchByIds: vi.fn(),
      fetchRelationsByIds: vi.fn(),
      fetchRecommendations: vi.fn(),
      fetchSeason: vi.fn(),
      fetchAiringSchedules: fetchAiringSchedulesMock,
    });
  });

  afterEach(() => {
    window.localStorage.clear();
    setLanguage("en-US");
    setOnline(true);
    vi.restoreAllMocks();
  });

  it("shows a loading skeleton while followed anime are loading", () => {
    render(
      <SchedulePage
        following={[]}
        followingLoading
        followingError={false}
        notificationSettings={DEFAULT_NOTIFICATION_SETTINGS}
        onRetryFollowing={vi.fn()}
        onBrowse={vi.fn()}
        onOpenDetails={vi.fn()}
        now={() => fixedNow}
      />,
    );

    expect(screen.getByRole("status", { name: ui.schedule.loading })).toBeInTheDocument();
  });

  it("shows an empty state when no anime are followed", async () => {
    const user = userEvent.setup();
    const onBrowse = vi.fn();

    render(
      <SchedulePage
        following={[]}
        followingLoading={false}
        followingError={false}
        notificationSettings={DEFAULT_NOTIFICATION_SETTINGS}
        onRetryFollowing={vi.fn()}
        onBrowse={onBrowse}
        onOpenDetails={vi.fn()}
        now={() => fixedNow}
      />,
    );

    expect(screen.getByText(ui.schedule.noFollowingTitle)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: ui.schedule.browseAction }));
    expect(onBrowse).toHaveBeenCalledTimes(1);
  });

  it("renders seven days with today highlighted, past episodes dimmed, indicators, delay notes, and unscheduled titles", async () => {
    const user = userEvent.setup();
    const onOpenDetails = vi.fn();

    const pastAiring = Math.floor(new Date(2026, 11, 28, 18, 0, 0, 0).getTime() / 1000);
    const futureAiring1 = Math.floor(new Date(2026, 11, 30, 18, 0, 0, 0).getTime() / 1000);
    const futureAiring2 = Math.floor(new Date(2026, 11, 30, 18, 30, 0, 0).getTime() / 1000);

    const favAnime = makeAnime({
      id: 1,
      titleEnglish: "Frieren",
      isFavorite: true,
      notificationsMuted: false,
      lastWatchedEpisode: 1,
      nextEpisodeNumber: 2,
      nextEpisodeAiringAt: futureAiring1,
      completedAt: null,
    });
    const mutedAnime = makeAnime({
      id: 2,
      titleEnglish: "Muted Show",
      isFavorite: false,
      notificationsMuted: true,
      lastWatchedEpisode: 0,
      nextEpisodeNumber: 4,
      nextEpisodeAiringAt: futureAiring2,
      completedAt: null,
    });
    const unscheduledAnime = makeAnime({
      id: 3,
      titleEnglish: "TBA Series",
      status: "NOT_YET_RELEASED",
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      completedAt: null,
    });
    const completedAnime = makeAnime({
      id: 4,
      titleEnglish: "Finished Series",
      status: "FINISHED",
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      completedAt: 1_700_000_000,
    });

    fetchAiringSchedulesMock.mockResolvedValueOnce({
      schedules: [
        { animeId: 1, episodeNumber: 1, airingAt: pastAiring },
        { animeId: 1, episodeNumber: 2, airingAt: futureAiring1 },
        { animeId: 2, episodeNumber: 4, airingAt: futureAiring2 },
      ],
      hasNextPage: false,
    });

    render(
      <SchedulePage
        following={[favAnime, mutedAnime, unscheduledAnime, completedAnime]}
        followingLoading={false}
        followingError={false}
        notificationSettings={DEFAULT_NOTIFICATION_SETTINGS}
        onRetryFollowing={vi.fn()}
        onBrowse={vi.fn()}
        onOpenDetails={onOpenDetails}
        now={() => fixedNow}
      />,
    );

    const grid = await screen.findByRole("region", { name: ui.schedule.gridLabel });
    const dayColumns = within(grid).getAllByRole("region");
    expect(dayColumns).toHaveLength(7);
    expect(dayColumns[2]).toHaveAttribute("aria-current", "date");
    expect(dayColumns[2]).toHaveAttribute("data-today", "true");

    // Past episode is dimmed and marked watched
    const ep1Button = screen.getByRole("button", { name: /Frieren, episode 1/i });
    expect(ep1Button).toHaveAttribute("data-past", "true");
    expect(within(ep1Button).getByRole("img", { name: ui.schedule.favorite })).toBeInTheDocument();
    expect(within(ep1Button).getByRole("img", { name: ui.schedule.watched })).toBeInTheDocument();
    expect(within(ep1Button).getByText(ui.schedule.delayBadge(60))).toBeInTheDocument();

    // Multiple episodes on Wednesday: future episode + muted show without delay note
    const ep2Button = screen.getByRole("button", { name: /Frieren, episode 2/i });
    expect(ep2Button).toHaveAttribute("data-past", "false");

    const mutedButton = screen.getByRole("button", { name: /Muted Show, episode 4/i });
    expect(within(mutedButton).getByRole("img", { name: ui.schedule.muted })).toBeInTheDocument();
    expect(within(mutedButton).queryByText(ui.schedule.delayBadge(60))).not.toBeInTheDocument();

    // Delay notice explains real air times
    expect(screen.getByText(ui.schedule.delayNotice)).toBeInTheDocument();

    // Clicking opens details sheet
    await user.click(ep2Button);
    expect(onOpenDetails).toHaveBeenCalledWith(favAnime);

    // Unscheduled section shows TBA series and excludes completed series
    expect(screen.getByText(ui.schedule.unscheduledTitle)).toBeInTheDocument();
    const unscheduledButton = screen.getByRole("button", {
      name: ui.schedule.openUnscheduledItem("TBA Series"),
    });
    await user.click(unscheduledButton);
    expect(onOpenDetails).toHaveBeenCalledWith(unscheduledAnime);
    expect(screen.queryByText("Finished Series")).not.toBeInTheDocument();
  });

  it("shows localized pt-BR labels and handles week navigation and offline state", async () => {
    setLanguage("pt-BR");
    setOnline(false);
    const anime = makeAnime({ id: 1, completedAt: null, nextEpisodeAiringAt: null });

    render(
      <SchedulePage
        following={[anime]}
        followingLoading={false}
        followingError={false}
        notificationSettings={DEFAULT_NOTIFICATION_SETTINGS}
        onRetryFollowing={vi.fn()}
        onBrowse={vi.fn()}
        onOpenDetails={vi.fn()}
        now={() => fixedNow}
      />,
    );

    expect(await screen.findByText(ui.schedule.offlineTitle)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.schedule.previousWeek })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.schedule.nextWeek })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.schedule.todayButton })).toBeDisabled();
    expect(screen.getByText("Agenda")).toBeInTheDocument();
  });

  it("shows error state with retry when AniList fails and no cache exists", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const anime = makeAnime({ id: 1, completedAt: null, nextEpisodeAiringAt: null });
    fetchAiringSchedulesMock.mockRejectedValueOnce(new Error("boom"));

    render(
      <SchedulePage
        following={[anime]}
        followingLoading={false}
        followingError={false}
        notificationSettings={DEFAULT_NOTIFICATION_SETTINGS}
        onRetryFollowing={vi.fn()}
        onBrowse={vi.fn()}
        onOpenDetails={vi.fn()}
        now={() => fixedNow}
      />,
    );

    expect(await screen.findByText(ui.schedule.errorTitle)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: ui.common.retry })).toBeInTheDocument();
    });
    errorSpy.mockRestore();
  });
});
