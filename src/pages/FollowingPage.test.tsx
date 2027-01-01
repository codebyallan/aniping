import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { FollowingPage } from "@/pages/FollowingPage";
import { ui } from "@/i18n";
import { makeAnime } from "@/test/fixtures";

describe("FollowingPage", () => {
  it("shows grouped seasons, completion progress, and each active entry on expansion", async () => {
    const user = userEvent.setup();
    const first = makeAnime({ id: 21, totalEpisodes: 12, lastWatchedEpisode: 4 });
    const second = makeAnime({
      id: 22,
      titleRomaji: "ONE PIECE SEASON 2",
      titleEnglish: "One Piece Season 2",
      seasonYear: 2020,
      totalEpisodes: 12,
      lastWatchedEpisode: 6,
    });
    const finished = makeAnime({
      id: 23,
      titleRomaji: "ONE PIECE SEASON 3",
      titleEnglish: "One Piece Season 3",
      completedAt: 1_700_000_000,
      completionSource: "manual",
    });

    render(
      <FollowingPage
        following={[first, second]}
        completed={[finished]}
        groups={[
          {
            id: "auto:21",
            name: "One Piece",
            groupingMode: "automatic",
            animeIds: [21, 22, 23],
          },
        ]}
        loading={false}
        error={false}
        groupsError={false}
        onRetry={vi.fn()}
        onRetryGroups={vi.fn()}
        onBrowse={vi.fn()}
        onOpenDetails={vi.fn()}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    const groupButton = screen.getByRole("button", { name: /One Piece.*3 seasons/ });
    expect(groupButton).toHaveAttribute("aria-expanded", "false");
    expect(within(groupButton).getByText(ui.following.completedCount(1, 3))).toBeInTheDocument();

    await user.click(groupButton);

    expect(groupButton).toHaveAttribute("aria-expanded", "true");
    expect(screen.getAllByRole("button", { name: ui.details.openFor("One Piece") })).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: ui.details.openFor("One Piece Season 2") }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ui.details.openFor("One Piece Season 3") })).toBeNull();
  });

  it("keeps a single tracked anime as a regular card and navigates to search from the empty state", async () => {
    const onBrowse = vi.fn();
    const user = userEvent.setup();
    const anime = makeAnime();

    const { rerender } = render(
      <FollowingPage
        following={[anime]}
        completed={[]}
        groups={[]}
        loading={false}
        error={false}
        groupsError={false}
        onRetry={vi.fn()}
        onRetryGroups={vi.fn()}
        onBrowse={onBrowse}
        onOpenDetails={vi.fn()}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    expect(screen.getByRole("button", { name: ui.details.openFor("One Piece") })).toBeInTheDocument();

    rerender(
      <FollowingPage
        following={[]}
        completed={[]}
        groups={[]}
        loading={false}
        error={false}
        groupsError={false}
        onRetry={vi.fn()}
        onRetryGroups={vi.fn()}
        onBrowse={onBrowse}
        onOpenDetails={vi.fn()}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    await user.click(screen.getByRole("button", { name: ui.following.browseAction }));
    expect(onBrowse).toHaveBeenCalledOnce();
  });

  it("offers a retry when AniList group refresh fails", async () => {
    const onRetryGroups = vi.fn();
    const user = userEvent.setup();
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });

    render(
      <FollowingPage
        following={[makeAnime()]}
        completed={[]}
        groups={[]}
        loading={false}
        error={false}
        groupsError
        onRetry={vi.fn()}
        onRetryGroups={onRetryGroups}
        onBrowse={vi.fn()}
        onOpenDetails={vi.fn()}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    await user.click(screen.getByRole("button", { name: ui.common.retry }));
    expect(onRetryGroups).toHaveBeenCalledOnce();
  });

  it("shows the offline banner for locally saved entries", () => {
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: false });

    render(
      <FollowingPage
        following={[makeAnime()]}
        completed={[]}
        groups={[]}
        loading={false}
        error={false}
        groupsError={false}
        onRetry={vi.fn()}
        onRetryGroups={vi.fn()}
        onBrowse={vi.fn()}
        onOpenDetails={vi.fn()}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent(ui.following.offlineNotice);
  });
});
