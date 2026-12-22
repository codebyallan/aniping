import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ui } from "@/i18n";
import { HomePage } from "@/pages/HomePage";
import { makeAnime } from "@/test/fixtures";

describe("HomePage", () => {
  it("shows skeleton sections while loading", () => {
    render(<HomePage following={[]} loading error={false} onRetry={vi.fn()} onBrowse={vi.fn()} onOpenDetails={vi.fn()} />);

    expect(screen.getByRole("status", { name: ui.home.loadingUpcoming })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: ui.home.loadingFollowing })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    expect(document.querySelector("[class*=\"animate-empty-state-\"]")).not.toBeInTheDocument();
  });

  it("shows an error state with retry when loading failed and nothing is stored", async () => {
    const onRetry = vi.fn();
    const user = userEvent.setup();
    render(<HomePage following={[]} loading={false} error onRetry={onRetry} onBrowse={vi.fn()} onOpenDetails={vi.fn()} />);

    expect(screen.getByRole("alert")).toHaveTextContent(ui.home.loadErrorTitle);
    expect(screen.getByText(ui.home.loadErrorDescription)).toBeInTheDocument();
    expect(document.querySelector("[class*=\"animate-empty-state-\"]")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.common.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows both empty states and browses to search from the action button", async () => {
    const onBrowse = vi.fn();
    const user = userEvent.setup();
    render(
      <HomePage following={[]} loading={false} error={false} onRetry={vi.fn()} onBrowse={onBrowse} onOpenDetails={vi.fn()} />,
    );

    expect(screen.getByText(ui.home.upcomingEmptyTitle)).toBeInTheDocument();
    expect(screen.getByText(ui.home.upcomingEmptyDescription)).toBeInTheDocument();
    expect(screen.getByText(ui.home.followingEmptyTitle)).toBeInTheDocument();
    expect(screen.getByText(ui.home.followingCount(0))).toBeInTheDocument();
    expect(screen.getByText(ui.home.upcomingCount(0))).toBeInTheDocument();
    expect(screen.getByText(ui.home.upcomingEmptyTitle).parentElement?.querySelector("svg")).toHaveClass(
      "animate-empty-state-calendar",
    );
    expect(screen.getByText(ui.home.followingEmptyTitle).parentElement?.querySelector("svg")).toHaveClass(
      "animate-empty-state-tv",
    );

    await user.click(screen.getByRole("button", { name: ui.home.followingEmptyAction }));
    expect(onBrowse).toHaveBeenCalledTimes(1);
  });

  it("opens the details callback when a card is activated", async () => {
    const anime = makeAnime({ nextEpisodeAiringAt: Math.floor(Date.now() / 1000) + 3600 });
    const onOpenDetails = vi.fn();
    const user = userEvent.setup();
    render(
      <HomePage
        following={[anime]}
        loading={false}
        error={false}
        onRetry={vi.fn()}
        onBrowse={vi.fn()}
        onOpenDetails={onOpenDetails}
      />,
    );

    const buttons = screen.getAllByRole("button", { name: ui.details.openFor("One Piece") });
    expect(buttons).toHaveLength(2);
    const firstButton = buttons[0];
    if (firstButton === undefined) {
      throw new Error("Expected a card button");
    }
    await user.click(firstButton);
    expect(onOpenDetails).toHaveBeenCalledWith(anime);
  });

  it("shows the inline retry alert when a refresh fails but data is still available", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(
      <HomePage
        following={[makeAnime({ nextEpisodeAiringAt: null, nextEpisodeNumber: null, status: "FINISHED", totalEpisodes: 26 })]}
        loading={false}
        error
        onRetry={onRetry}
        onBrowse={vi.fn()}
        onOpenDetails={vi.fn()}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(ui.home.loadErrorDescription);
    await user.click(screen.getByRole("button", { name: ui.common.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("sorts upcoming episodes by airing time, renders live countdowns and lists all followed anime", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-21T18:00:00.000Z"));
    try {
      const nowSeconds = Math.floor(Date.now() / 1000);
      const past = makeAnime({
        id: 101,
        titleRomaji: "Past Show",
        titleEnglish: "Past Show",
        nextEpisodeNumber: 3,
        nextEpisodeAiringAt: nowSeconds - 60,
      });
      const soon = makeAnime({
        id: 154587,
        titleRomaji: "Sousou no Frieren",
        titleEnglish: "Frieren",
        nextEpisodeNumber: 5,
        nextEpisodeAiringAt: nowSeconds + 30,
      });
      const later = makeAnime({
        id: 21,
        titleRomaji: "ONE PIECE",
        titleEnglish: "One Piece",
        nextEpisodeNumber: 1182,
        nextEpisodeAiringAt: nowSeconds + 2 * 3600 + 30 * 60 + 20,
      });
      const finished = makeAnime({
        id: 1,
        titleRomaji: "Cowboy Bebop",
        titleEnglish: "Cowboy Bebop",
        titleNative: null,
        status: "FINISHED",
        nextEpisodeNumber: null,
        nextEpisodeAiringAt: null,
        totalEpisodes: 26,
      });

      render(
        <HomePage
          following={[finished, later, soon, past]}
          loading={false}
          error={false}
          onRetry={vi.fn()}
          onBrowse={vi.fn()}
          onOpenDetails={vi.fn()}
        />,
      );
      act(() => {
        vi.advanceTimersByTime(1);
      });

      expect(screen.getByText(ui.home.upcomingCount(3))).toBeInTheDocument();
      expect(screen.getByText(ui.home.followingCount(4))).toBeInTheDocument();

      const upcomingList = screen.getByRole("list", { name: ui.home.carouselLabelUpcoming });
      const upcomingTitles = within(upcomingList)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent);
      expect(upcomingTitles).toEqual(["Past Show", "Frieren", "One Piece"]);

      expect(within(upcomingList).getAllByText(ui.anime.countdown.availableNow)).toHaveLength(1);
      expect(within(upcomingList).getByText(ui.anime.countdown.lessThanMinute)).toBeInTheDocument();
      expect(within(upcomingList).getByText(ui.anime.countdown.hoursMinutes(2, 30))).toBeInTheDocument();
      expect(within(upcomingList).getByText(ui.anime.nextEpisode(1182))).toBeInTheDocument();

      const followingList = screen.getByRole("list", { name: ui.home.carouselLabelFollowing });
      const followingTitles = within(followingList)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent);
      expect(followingTitles).toEqual(["Cowboy Bebop", "One Piece", "Frieren", "Past Show"]);
      expect(within(followingList).getByText(ui.anime.status.FINISHED)).toBeInTheDocument();
      expect(within(followingList).getByText(ui.anime.latestEpisode(26))).toBeInTheDocument();
      expect(within(followingList).getByText(ui.anime.nextEpisode(5))).toBeInTheDocument();
      // Only the upcoming carousel shows the secondary romaji title for Frieren.
      expect(within(upcomingList).getByText("Sousou no Frieren")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
