import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { FollowingPage } from "@/pages/FollowingPage";
import { ui } from "@/i18n";
import { makeAnime } from "@/test/fixtures";

function makeFollowing(index: number, followedAt: number) {
  return makeAnime({
    id: 100 + index,
    titleRomaji: `Anime ${String(index + 1).padStart(2, "0")}`,
    titleEnglish: `Anime ${String(index + 1).padStart(2, "0")}`,
    followedAt,
  });
}

function renderFollowing(following: ReturnType<typeof makeFollowing>[], onOpenDetails = vi.fn()) {
  render(
    <FollowingPage
      following={following}
      completed={[]}
      groups={[]}
      loading={false}
      error={false}
      groupsError={false}
      onRetry={vi.fn()}
      onRetryGroups={vi.fn()}
      onBrowse={vi.fn()}
      onOpenDetails={onOpenDetails}
      onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
      onSaveGroups={vi.fn().mockResolvedValue(undefined)}
    />,
  );
  return { onOpenDetails };
}

describe("FollowingPage pagination and card interaction", () => {
  it("opens details from the full card and keeps card actions independently usable", async () => {
    const user = userEvent.setup();
    const anime = makeFollowing(0, Math.floor(new Date(2024, 0, 15, 12).getTime() / 1000));
    const onOpenDetails = vi.fn();
    const onToggleFavorite = vi.fn().mockResolvedValue(undefined);
    render(
      <FollowingPage
        following={[anime]}
        completed={[]}
        groups={[]}
        loading={false}
        error={false}
        groupsError={false}
        onRetry={vi.fn()}
        onRetryGroups={vi.fn()}
        onBrowse={vi.fn()}
        onOpenDetails={onOpenDetails}
        onToggleFavorite={onToggleFavorite}
        onSaveGroups={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    await user.click(screen.getByRole("button", { name: ui.details.openFor("Anime 01") }));
    expect(onOpenDetails).toHaveBeenCalledWith(anime);

    await user.click(screen.getByRole("button", { name: ui.favorites.addFor("Anime 01") }));
    expect(onToggleFavorite).toHaveBeenCalledWith(anime.id, true);
    expect(onOpenDetails).toHaveBeenCalledOnce();
  });

  it("paginates visible cards and filters by the local follow date", async () => {
    const user = userEvent.setup();
    const targetDate = Math.floor(new Date(2024, 0, 15, 12).getTime() / 1000);
    const following = Array.from({ length: 13 }, (_, index) =>
      makeFollowing(index, index === 12 ? targetDate : targetDate - 86_400 * 30),
    );
    renderFollowing(following);

    expect(screen.getByText(ui.following.resultsCount(13))).toBeInTheDocument();
    expect(screen.getAllByRole("article")).toHaveLength(12);
    await user.click(screen.getByRole("button", { name: ui.pagination.next }));
    expect(screen.getAllByRole("article")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: ui.following.filtersButton }));
    expect(screen.getByRole("dialog", { name: ui.following.filtersButton })).toBeInTheDocument();

    const from = screen.getByLabelText(ui.dateRange.from);
    const to = screen.getByLabelText(ui.dateRange.to);
    fireEvent.change(from, { target: { value: "2024-01-15" } });
    fireEvent.change(to, { target: { value: "2024-01-15" } });

    expect(
      screen.getByRole("button", { name: ui.following.filtersButtonActive }),
    ).toBeInTheDocument();
    expect(screen.getByText(ui.following.resultsCount(1))).toBeInTheDocument();
    expect(screen.getByRole("article")).toHaveTextContent("Anime 13");
    expect(screen.queryByRole("button", { name: ui.pagination.next })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.dateRange.clear }));
    expect(
      screen.getByRole("button", { name: ui.following.filtersButton }),
    ).toBeInTheDocument();
    expect(screen.getByText(ui.following.resultsCount(13))).toBeInTheDocument();
  });
});
