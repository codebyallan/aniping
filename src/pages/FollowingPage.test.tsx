import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";

import { AnimeDetailsSheet } from "@/components/details/AnimeDetailsSheet";
import { FollowingPage } from "@/pages/FollowingPage";
import { ui } from "@/i18n";
import { makeAnime } from "@/test/fixtures";
import type { Anime } from "@/types/domain";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const GROUPED_VIEW_STORAGE_KEY = "aniping.following.grouped";

describe("FollowingPage", () => {
  beforeEach(() => {
    window.localStorage.removeItem(GROUPED_VIEW_STORAGE_KEY);
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.error).mockClear();
  });

  it("opens all seasons in story order, including completed entries, without expanding the grid card", async () => {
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
        onSaveGroups={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    const groupButton = screen.getByRole("button", { name: /One Piece.*3 seasons/ });
    expect(groupButton).toHaveAttribute("aria-expanded", "false");
    expect(groupButton).toHaveAccessibleName(/1 of 3 completed/);
    const groupCard = groupButton.closest("article");
    if (groupCard === null) {
      throw new Error("Expected a series group card");
    }
    expect(groupCard).toHaveClass("w-full", "h-full");
    expect(groupCard).not.toHaveClass("h-auto");
    expect(groupCard).not.toHaveClass("h-[320px]", "w-[176px]");
    expect(groupCard?.querySelector(".anime-card__cover")).toHaveClass("aspect-square");
    expect(groupCard?.parentElement).toHaveClass("relative");
    expect(groupCard?.parentElement?.parentElement).toHaveStyle({
      gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
      gridAutoRows: "1fr",
    });
    expect(within(groupCard).getByText(ui.following.pendingCount(2352))).toBeInTheDocument();

    await user.click(groupButton);

    expect(groupButton).toHaveAttribute("aria-expanded", "true");
    const dialog = screen.getByRole("dialog", { name: "One Piece" });
    expect(within(dialog).getByText(ui.following.pendingCount(2352))).toBeInTheDocument();
    expect(
      within(dialog).getByText(ui.following.completedCount(1, 3)),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(ui.details.completedLabel)).toBeInTheDocument();
    expect(
      within(dialog)
        .getAllByRole("button")
        .filter((button) => button.getAttribute("aria-label")?.startsWith("View details for "))
        .map((button) => button.getAttribute("aria-label")),
    ).toEqual([
      ui.details.openFor("One Piece"),
      ui.details.openFor("One Piece Season 2"),
      ui.details.openFor("One Piece Season 3"),
    ]);
    const seasonCards = within(dialog).getAllByRole("article");
    expect(seasonCards).toHaveLength(3);
    for (const seasonCard of seasonCards) {
      expect(seasonCard).toHaveClass("h-[420px]");
    }
    const completedCard = seasonCards[2];
    if (completedCard === undefined) {
      throw new Error("Expected a completed season card");
    }
    await user.click(
      within(completedCard).getByRole("button", {
        name: ui.following.cardActions,
      }),
    );
    expect(
      within(dialog).getByRole("button", {
        name: ui.following.moveOutOfGroup("One Piece Season 3"),
      }),
    ).toBeInTheDocument();
    expect(within(groupCard).queryByRole("button", { name: ui.details.openFor("One Piece") })).toBeNull();
  });

  it("layers the anime details sheet above the series dialog and restores focus after Escape", async () => {
    const user = userEvent.setup();
    const first = makeAnime({ id: 21, titleEnglish: "One Piece" });
    const second = makeAnime({ id: 22, titleEnglish: "One Piece Season 2" });
    const following = [first, second];
    const completed = [
      makeAnime({
        id: 23,
        titleEnglish: "One Piece Season 3",
        completedAt: 1_700_000_000,
        completionSource: "manual",
      }),
    ];

    function FollowingWithDetails() {
      const [selectedAnime, setSelectedAnime] = useState<Anime | null>(null);
      return (
        <>
          <FollowingPage
            following={following}
            completed={completed}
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
            onOpenDetails={setSelectedAnime}
            onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
            onSaveGroups={vi.fn().mockResolvedValue(undefined)}
          />
          {selectedAnime === null ? null : (
            <AnimeDetailsSheet
              anime={selectedAnime}
              isFollowed={true}
              preferredPlatforms={[]}
              platformSettingsAvailable={true}
              onClose={() => {
                setSelectedAnime(null);
              }}
              onFollow={vi.fn().mockResolvedValue(undefined)}
              onUnfollow={vi.fn().mockResolvedValue(undefined)}
              onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
              onToggleMuted={vi.fn().mockResolvedValue(undefined)}
              onSetNotificationDelay={vi.fn().mockResolvedValue(undefined)}
              onSetLastWatchedEpisode={vi.fn().mockResolvedValue(undefined)}
              onSaveManualLink={vi.fn().mockResolvedValue(undefined)}
              onMoveToCompleted={vi.fn().mockResolvedValue(undefined)}
              onRemoveFromCompleted={vi.fn().mockResolvedValue(undefined)}
            />
          )}
        </>
      );
    }

    render(<FollowingWithDetails />);
    const groupButton = screen.getByRole("button", { name: /One Piece.*3 seasons/ });
    await user.click(groupButton);
    const groupDialog = screen.getByRole("dialog", { name: "One Piece" });
    await user.click(
      within(groupDialog).getByRole("button", { name: ui.details.openFor("One Piece") }),
    );

    await waitFor(() => {
      expect(screen.getAllByRole("dialog", { hidden: true })).toHaveLength(2);
    });
    expect(
      screen
        .getAllByRole("dialog", { hidden: true })
        .some((dialog) => dialog.classList.contains("z-[81]")),
    ).toBe(true);

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.getAllByRole("dialog")).toHaveLength(1);
    });
    expect(groupDialog).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(groupButton).toHaveFocus();
  });

  it("keeps pending progress outside the details button and puts move actions in the focusable card menu", async () => {
    const user = userEvent.setup();
    const first = makeAnime({ id: 31, totalEpisodes: 12, lastWatchedEpisode: 3 });
    const second = makeAnime({ id: 32, titleEnglish: "Frieren" });
    render(
      <FollowingPage
        following={[first, second]}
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
        onSaveGroups={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    const detailsButton = screen.getByRole("button", { name: ui.details.openFor("One Piece") });
    const card = detailsButton.closest("article");
    if (card === null) {
      throw new Error("Expected an anime card");
    }
    expect(detailsButton).not.toContainElement(
      within(card).getByRole("progressbar", { name: ui.anime.watchProgressLabel }),
    );
    expect(within(card).getByText(ui.anime.toWatch(1178))).toBeInTheDocument();
    expect(card).toHaveClass("w-full", "h-full");
    expect(card).not.toHaveClass("h-auto");
    expect(card).not.toHaveClass("w-[176px]", "h-[320px]");
    expect(card?.querySelector(".anime-card__cover")).toHaveClass("aspect-square");

    const actionsButton = within(card).getByRole("button", {
      name: ui.following.cardActions,
    });
    actionsButton.focus();
    expect(actionsButton).toHaveClass("focus-visible:opacity-100", "group-focus-within:opacity-100");
    await user.click(actionsButton);
    await user.click(
      screen.getByRole("button", { name: ui.following.moveIntoGroup("One Piece") }),
    );

    expect(
      await screen.findByRole("heading", { name: ui.following.groupEditor.newGroupTitle }),
    ).toBeInTheDocument();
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
        onSaveGroups={vi.fn().mockResolvedValue(undefined)}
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
        onSaveGroups={vi.fn().mockResolvedValue(undefined)}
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
        onSaveGroups={vi.fn().mockResolvedValue(undefined)}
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
        onSaveGroups={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByText(ui.following.offlineNotice)).toBeInTheDocument();
  });

  it("filters and searches followed entries without changing their saved data", async () => {
    const user = userEvent.setup();
    const favorite = makeAnime({
      id: 31,
      titleEnglish: "Pokémon",
      isFavorite: true,
      status: "RELEASING",
    });
    const other = makeAnime({
      id: 32,
      titleEnglish: "Frieren",
      isFavorite: false,
      status: "FINISHED",
    });

    render(
      <FollowingPage
        following={[favorite, other]}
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
        onSaveGroups={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    await user.click(screen.getByRole("button", { name: ui.following.filters.favorites }));
    expect(screen.getByRole("button", { name: ui.details.openFor("Pokémon") })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ui.details.openFor("Frieren") })).toBeNull();

    await user.click(screen.getByRole("button", { name: ui.following.filters.favorites }));
    await user.type(screen.getByRole("searchbox", { name: ui.following.searchLabel }), "pokemon");
    expect(screen.getByRole("button", { name: ui.details.openFor("Pokémon") })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ui.details.openFor("Frieren") })).toBeNull();
  });

  it("toggles grouped view and restores its persisted setting", async () => {
    const user = userEvent.setup();
    const following = [
      makeAnime({ id: 41, titleEnglish: "Series season one" }),
      makeAnime({ id: 42, titleEnglish: "Series season two" }),
    ];
    const props = {
      following,
      completed: [],
      groups: [
        {
          id: "series:41",
          name: "Series",
          groupingMode: "automatic" as const,
          animeIds: [41, 42],
        },
      ],
      loading: false,
      error: false,
      groupsError: false,
      onRetry: vi.fn(),
      onRetryGroups: vi.fn(),
      onBrowse: vi.fn(),
      onOpenDetails: vi.fn(),
      onToggleFavorite: vi.fn().mockResolvedValue(undefined),
      onSaveGroups: vi.fn().mockResolvedValue(undefined),
    };

    const { unmount } = render(<FollowingPage {...props} />);
    await user.click(screen.getByRole("button", { name: ui.following.groupedView }));
    expect(screen.getByRole("button", { name: ui.following.ungroupedView })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(window.localStorage.getItem(GROUPED_VIEW_STORAGE_KEY)).toBe("false");
    unmount();

    render(<FollowingPage {...props} />);
    expect(screen.getByRole("button", { name: ui.following.ungroupedView })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.queryByRole("button", { name: /Series.*2 seasons/ })).toBeNull();
  });

  it("renames a group manually and offers undo for the saved change", async () => {
    const user = userEvent.setup();
    const originalGroup = {
      id: "auto:51",
      name: "Original series",
      groupingMode: "automatic" as const,
      animeIds: [51, 52],
    };
    const onSaveGroups = vi.fn().mockResolvedValue(undefined);
    render(
      <FollowingPage
        following={[
          makeAnime({ id: 51, titleEnglish: "Series one" }),
          makeAnime({ id: 52, titleEnglish: "Series two" }),
        ]}
        completed={[]}
        groups={[originalGroup]}
        loading={false}
        error={false}
        groupsError={false}
        onRetry={vi.fn()}
        onRetryGroups={vi.fn()}
        onBrowse={vi.fn()}
        onOpenDetails={vi.fn()}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
        onSaveGroups={onSaveGroups}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /Original series.*2 seasons/ }),
    );
    await user.click(screen.getByRole("button", { name: ui.following.groupActions }));
    await user.click(
      screen.getByRole("button", { name: ui.following.editGroup(originalGroup.name) }),
    );
    const nameInput = screen.getByRole("textbox", { name: ui.following.groupEditor.nameLabel });
    await user.clear(nameInput);
    await user.type(nameInput, "My series");
    await user.click(screen.getByRole("button", { name: ui.following.groupEditor.rename }));

    await waitFor(() => {
      expect(onSaveGroups).toHaveBeenCalledWith(
        [
          {
            id: "manual:51",
            name: "My series",
            groupingMode: "manual",
            animeIds: [51, 52],
          },
        ],
      );
    });

    const action = vi.mocked(toast.success).mock.calls[0]?.[1]?.action;
    if (
      typeof action !== "object" ||
      action === null ||
      !("onClick" in action) ||
      typeof action.onClick !== "function"
    ) {
      throw new Error("Expected an undo action for the saved series change");
    }
    Reflect.apply(action.onClick, null, [undefined]);
    await waitFor(() => {
      expect(onSaveGroups).toHaveBeenLastCalledWith([originalGroup]);
    });
  });
});
