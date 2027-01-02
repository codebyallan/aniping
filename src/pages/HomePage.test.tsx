import { fireEvent, act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ui } from "@/i18n";
import { HomePage } from "@/pages/HomePage";
import { makeAnime } from "@/test/fixtures";

describe("HomePage", () => {
  it("shows skeleton sections while loading", () => {
    render(
      <HomePage
        following={[]}
        loading
        error={false}
        onRetry={vi.fn()}
        onBrowse={vi.fn()}
        onViewAll={vi.fn()}
        onOpenDetails={vi.fn()}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByRole("status", { name: ui.home.loadingUpcoming })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: ui.home.loadingToWatch })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    expect(document.querySelector("[class*=\"animate-empty-state-\"]")).not.toBeInTheDocument();
    expect(document.querySelectorAll('[class*="h-[214px]"]')).toHaveLength(3);
    expect(document.querySelector('[class*="h-[200px]"]')).not.toBeNull();
  });

  it("shows card skeletons while reloading existing followed anime", () => {
    render(
      <HomePage
        following={[makeAnime({ nextEpisodeAiringAt: Math.floor(Date.now() / 1000) + 3600 })]}
        loading
        error={false}
        onRetry={vi.fn()}
        onBrowse={vi.fn()}
        onViewAll={vi.fn()}
        onOpenDetails={vi.fn()}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByRole("status", { name: ui.home.loadingUpcoming })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: ui.home.loadingToWatch })).toBeInTheDocument();
    expect(document.querySelectorAll('[class*="h-[214px]"]')).toHaveLength(3);
    expect(document.querySelector('[class*="h-[200px]"]')).not.toBeNull();
  });

  it("shows an error state with retry when loading failed and nothing is stored", async () => {
    const onRetry = vi.fn();
    const user = userEvent.setup();
    render(
      <HomePage
        following={[]}
        loading={false}
        error
        onRetry={onRetry}
        onBrowse={vi.fn()}
        onViewAll={vi.fn()}
        onOpenDetails={vi.fn()}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
      />,
    );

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
      <HomePage
        following={[]}
        loading={false}
        error={false}
        onRetry={vi.fn()}
        onBrowse={onBrowse}
        onViewAll={vi.fn()}
        onOpenDetails={vi.fn()}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.queryByRole("region", { name: ui.home.nextEpisodeHeroLabel })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: ui.home.upNextTitle })).not.toBeInTheDocument();
    expect(screen.getByText(ui.home.toWatchEmptyTitle)).toBeInTheDocument();
    expect(screen.getByText(ui.home.toWatchCount(0))).toBeInTheDocument();
    expect(screen.getByText(ui.home.toWatchEmptyTitle).parentElement?.querySelector("svg")).toHaveClass(
      "animate-empty-state-tv",
    );

    await user.click(screen.getByRole("button", { name: ui.following.browseAction }));
    expect(onBrowse).toHaveBeenCalledTimes(1);
  });

  it("navigates to the full Following page from the To watch row", async () => {
    const onViewAll = vi.fn();
    const user = userEvent.setup();
    render(
      <HomePage
        following={[makeAnime()]}
        loading={false}
        error={false}
        onRetry={vi.fn()}
        onBrowse={vi.fn()}
        onViewAll={onViewAll}
        onOpenDetails={vi.fn()}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    await user.click(screen.getByRole("button", { name: ui.home.seeAll }));
    expect(onViewAll).toHaveBeenCalledOnce();
  });

  it("opens the schedule from the Up next row, which starts after the hero episode", async () => {
    const now = Math.floor(Date.now() / 1000);
    const onViewSchedule = vi.fn();
    const user = userEvent.setup();
    render(
      <HomePage
        following={[
          makeAnime({ id: 21, titleEnglish: "One Piece", nextEpisodeAiringAt: now + 3600 }),
          makeAnime({ id: 154587, titleEnglish: "Frieren", nextEpisodeAiringAt: now + 7200 }),
        ]}
        loading={false}
        error={false}
        onRetry={vi.fn()}
        onBrowse={vi.fn()}
        onViewAll={vi.fn()}
        onViewSchedule={onViewSchedule}
        onOpenDetails={vi.fn()}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByRole("heading", { level: 2, name: "One Piece" })).toBeInTheDocument();
    const upNext = screen.getByRole("list", { name: ui.home.carouselLabelUpNext });
    expect(within(upNext).getByRole("heading", { level: 3, name: "Frieren" })).toBeInTheDocument();
    expect(within(upNext).queryByRole("heading", { level: 3, name: "One Piece" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.home.schedule }));
    expect(onViewSchedule).toHaveBeenCalledOnce();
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
        onViewAll={vi.fn()}
        onOpenDetails={onOpenDetails}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    await user.click(screen.getByRole("button", { name: ui.home.viewDetails }));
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
        onViewAll={vi.fn()}
        onOpenDetails={vi.fn()}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(ui.home.loadErrorDescription);
    await user.click(screen.getByRole("button", { name: ui.common.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("keeps Upcoming by airing time and previews only anime with pending episodes", () => {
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
        lastWatchedEpisode: 26,
      });

      render(
        <HomePage
          following={[finished, later, soon, past]}
          loading={false}
          error={false}
          onRetry={vi.fn()}
          onBrowse={vi.fn()}
          onViewAll={vi.fn()}
          onOpenDetails={vi.fn()}
          onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
        />,
      );
      act(() => {
        vi.advanceTimersByTime(1);
      });

      expect(screen.getByText(ui.home.upcomingCount(2))).toBeInTheDocument();
      expect(screen.getByText(ui.home.toWatchCount(1187))).toBeInTheDocument();

      expect(screen.getByRole("heading", { level: 2, name: "Past Show" })).toBeInTheDocument();
      const upNextList = screen.getByRole("list", { name: ui.home.carouselLabelUpNext });
      const upcomingTitles = within(upNextList)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent);
      expect(upcomingTitles).toEqual(["Frieren", "One Piece"]);

      expect(screen.getAllByText(ui.anime.countdown.availableNow)).toHaveLength(2);
      expect(within(upNextList).getByText(ui.anime.countdown.lessThanMinute)).toBeInTheDocument();
      expect(within(upNextList).getByText(ui.anime.countdown.hoursMinutes(2, 30))).toBeInTheDocument();
      expect(within(upNextList).getByText(ui.anime.nextEpisode(1182))).toBeInTheDocument();

      const toWatchList = screen.getByRole("list", { name: ui.home.carouselLabelToWatch });
      const toWatchTitles = within(toWatchList)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent);
      expect(toWatchTitles).toEqual(["One Piece", "Frieren", "Past Show"]);
      expect(within(toWatchList).queryByText(ui.anime.status.FINISHED)).toBeNull();
      expect(within(toWatchList).getByText(ui.anime.nextEpisode(5))).toBeInTheDocument();
      expect(within(upNextList).getByRole("heading", { name: "Frieren" })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("prioritizes favorites in To watch and keeps Upcoming sorted by air date", () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const alpha = makeAnime({
      id: 1,
      titleRomaji: "Alpha",
      titleEnglish: "Alpha",
      isFavorite: false,
      nextEpisodeAiringAt: nowSeconds + 100,
    });
    const betaFav = makeAnime({
      id: 2,
      titleRomaji: "Beta",
      titleEnglish: "Beta",
      isFavorite: true,
      nextEpisodeAiringAt: nowSeconds + 300,
    });
    const gamma = makeAnime({
      id: 3,
      titleRomaji: "Gamma",
      titleEnglish: "Gamma",
      isFavorite: false,
      nextEpisodeAiringAt: null,
      nextEpisodeNumber: null,
    });
    const deltaFav = makeAnime({
      id: 4,
      titleRomaji: "Delta",
      titleEnglish: "Delta",
      isFavorite: true,
      nextEpisodeAiringAt: nowSeconds + 200,
    });

    render(
      <HomePage
        following={[alpha, betaFav, gamma, deltaFav]}
        loading={false}
        error={false}
        onRetry={vi.fn()}
        onBrowse={vi.fn()}
        onViewAll={vi.fn()}
        onOpenDetails={vi.fn()}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    const toWatchList = screen.getByRole("list", { name: ui.home.carouselLabelToWatch });
    const toWatchTitles = within(toWatchList)
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent);
    expect(toWatchTitles).toEqual(["Delta", "Beta", "Alpha"]);

    const upcomingList = screen.getByRole("list", { name: ui.home.carouselLabelUpNext });
    const upcomingTitles = within(upcomingList)
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent);
    expect(upcomingTitles).toEqual(["Delta", "Beta"]);
    expect(screen.getByRole("heading", { level: 2, name: "Alpha" })).toBeInTheDocument();
  });

  it("shows a muted indicator on cards without changing Home ordering", () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const muted = makeAnime({
      id: 1,
      titleRomaji: "Muted Show",
      titleEnglish: "Muted Show",
      notificationsMuted: true,
      nextEpisodeAiringAt: nowSeconds + 3600,
    });
    const loud = makeAnime({
      id: 2,
      titleRomaji: "Loud Show",
      titleEnglish: "Loud Show",
      notificationsMuted: false,
      nextEpisodeAiringAt: nowSeconds + 1800,
    });

    render(
      <HomePage
        following={[muted, loud]}
        loading={false}
        error={false}
        onRetry={vi.fn()}
        onBrowse={vi.fn()}
        onViewAll={vi.fn()}
        onOpenDetails={vi.fn()}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getAllByRole("img", { name: ui.anime.notificationsMuted })).toHaveLength(2);
    const toWatchList = screen.getByRole("list", { name: ui.home.carouselLabelToWatch });
    expect(
      within(toWatchList)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(["Loud Show", "Muted Show"]);
    const upcomingList = screen.getByRole("list", { name: ui.home.carouselLabelUpNext });
    expect(
      within(upcomingList)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(["Muted Show"]);
  });

  it("shows pending counts and progress bars on cards without changing Home ordering", () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const alpha = makeAnime({
      id: 1,
      titleRomaji: "Alpha",
      titleEnglish: "Alpha",
      nextEpisodeNumber: 5,
      nextEpisodeAiringAt: nowSeconds + 3600,
      totalEpisodes: null,
      lastWatchedEpisode: 2,
    });
    const beta = makeAnime({
      id: 2,
      titleRomaji: "Beta",
      titleEnglish: "Beta",
      status: "FINISHED",
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      totalEpisodes: 12,
      lastWatchedEpisode: 12,
    });
    const gamma = makeAnime({
      id: 3,
      titleRomaji: "Gamma",
      titleEnglish: "Gamma",
      status: "FINISHED",
      nextEpisodeNumber: null,
      nextEpisodeAiringAt: null,
      totalEpisodes: 12,
      lastWatchedEpisode: 0,
    });

    render(
      <HomePage
        following={[beta, gamma, alpha]}
        loading={false}
        error={false}
        onRetry={vi.fn()}
        onBrowse={vi.fn()}
        onViewAll={vi.fn()}
        onOpenDetails={vi.fn()}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    const toWatchList = screen.getByRole("list", { name: ui.home.carouselLabelToWatch });
    expect(
      within(toWatchList)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(["Gamma", "Alpha"]);
    expect(within(toWatchList).getByText(ui.anime.toWatch(2))).toBeInTheDocument();
    expect(within(toWatchList).getByText(ui.anime.toWatch(12))).toBeInTheDocument();
    expect(within(toWatchList).queryByText(ui.anime.toWatch(0))).not.toBeInTheDocument();

    const followingBars = within(toWatchList).getAllByRole("progressbar", {
      name: ui.anime.watchProgressLabel,
    });
    expect(followingBars).toHaveLength(2);
    expect(followingBars[0]).toHaveAttribute("aria-valuemax", "12");
    expect(followingBars[0]).toHaveAttribute("aria-valuenow", "0");
    expect(followingBars[1]).toHaveAttribute("aria-valuemax", "4");
    expect(followingBars[1]).toHaveAttribute("aria-valuenow", "2");

    expect(screen.getByRole("heading", { level: 2, name: "Alpha" })).toBeInTheDocument();
  });

  it("toggles favorite from cards without opening details or starting a carousel drag", async () => {
    const anime = makeAnime({ nextEpisodeAiringAt: Math.floor(Date.now() / 1000) + 3600, isFavorite: false });
    const favAnime = makeAnime({
      id: 22,
      titleRomaji: "Bleach",
      titleEnglish: "Bleach",
      nextEpisodeAiringAt: null,
      nextEpisodeNumber: null,
      status: "FINISHED",
      totalEpisodes: 12,
      lastWatchedEpisode: 0,
      isFavorite: true,
    });
    const onOpenDetails = vi.fn();
    const onToggleFavorite = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <HomePage
        following={[anime, favAnime]}
        loading={false}
        error={false}
        onRetry={vi.fn()}
        onBrowse={vi.fn()}
        onViewAll={vi.fn()}
        onOpenDetails={onOpenDetails}
        onToggleFavorite={onToggleFavorite}
      />,
    );

    const addButtons = screen.getAllByRole("button", { name: ui.favorites.addFor("One Piece") });
    expect(addButtons).toHaveLength(2);
    const addButton = addButtons[0];
    if (addButton === undefined) {
      throw new Error("Expected favorite button");
    }
    expect(addButton).toHaveAttribute("aria-pressed", "false");
    expect(addButton).toHaveClass("opacity-0", "group-hover:opacity-100", "group-focus-within:opacity-100");

    const removeButton = screen.getByRole("button", { name: ui.favorites.removeFor("Bleach") });
    expect(removeButton).toHaveAttribute("aria-pressed", "true");
    expect(removeButton).toHaveClass("opacity-100");
    expect(removeButton).not.toHaveClass("opacity-0");

    const toWatchList = screen.getByRole("list", { name: ui.home.carouselLabelToWatch });
    Object.defineProperty(toWatchList, "scrollWidth", { value: 1200, configurable: true });
    Object.defineProperty(toWatchList, "clientWidth", { value: 400, configurable: true });
    Object.defineProperty(toWatchList, "scrollLeft", { value: 0, writable: true, configurable: true });

    fireEvent.mouseDown(removeButton, { button: 0, clientX: 100 });
    fireEvent.mouseMove(window, { clientX: 50 });
    fireEvent.mouseUp(window);
    expect(toWatchList.scrollLeft).toBe(0);
    expect(toWatchList).not.toHaveClass("cursor-grabbing");

    await user.hover(addButton);
    expect(screen.getByRole("tooltip")).toHaveTextContent(ui.favorites.add);

    await user.click(addButton);
    expect(onToggleFavorite).toHaveBeenCalledWith(anime.id, true);
    expect(onOpenDetails).not.toHaveBeenCalled();

    fireEvent.focus(removeButton);
    expect(screen.getByRole("tooltip")).toHaveTextContent(ui.favorites.remove);
    await user.click(removeButton);
    expect(onToggleFavorite).toHaveBeenLastCalledWith(favAnime.id, false);
    expect(onOpenDetails).not.toHaveBeenCalled();
  });
});
