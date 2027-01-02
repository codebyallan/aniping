import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MotionProvider } from "@/components/MotionProvider";
import { QuickSearchPalette } from "@/components/quick-search/QuickSearchPalette";
import { QUICK_SEARCH_DEBOUNCE_MS } from "@/hooks/useQuickSearch";
import { useQuickSearchShortcut } from "@/hooks/useQuickSearchShortcut";
import { setLanguage, ui } from "@/i18n";
import { AniListError, getAniListClient, type AniListClient } from "@/services/anilist";
import { makeAnime, makeAnimeMetadata } from "@/test/fixtures";
import type { Anime, AnimeMetadata } from "@/types/domain";
import type { PageId } from "@/types/navigation";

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

interface HarnessProps {
  following?: readonly Anime[];
  followedIds?: ReadonlySet<number>;
  onOpenDetails?: (anime: Anime) => void;
  onNavigate?: (page: PageId) => void;
  onNavigateToUpdates?: () => void;
  onSeeAllResults?: (query: string) => void;
  onFollow?: (anime: AnimeMetadata) => Promise<void>;
  onCheckNow?: () => Promise<void>;
  initialOpen?: boolean;
}

function Harness({
  following = [],
  followedIds = new Set(following.map((a) => a.id)),
  onOpenDetails = vi.fn(),
  onNavigate = vi.fn(),
  onNavigateToUpdates = vi.fn(),
  onSeeAllResults = vi.fn(),
  onFollow = vi.fn().mockResolvedValue(undefined),
  onCheckNow = vi.fn().mockResolvedValue(undefined),
  initialOpen = false,
}: HarnessProps) {
  const shortcut = useQuickSearchShortcut();
  return (
    <MotionProvider>
      <button
        type="button"
        onClick={shortcut.openPalette}
        data-testid="outside-trigger"
      >
        Open palette
      </button>
      <QuickSearchPalette
        open={initialOpen || shortcut.open}
        onOpenChange={shortcut.setOpen}
        onCloseAutoFocus={shortcut.handleCloseAutoFocus}
        onSuppressFocusRestore={shortcut.suppressNextFocusRestore}
        following={following}
        followedIds={followedIds}
        checkingEpisodes={false}
        onOpenDetails={onOpenDetails}
        onNavigate={onNavigate}
        onNavigateToUpdates={onNavigateToUpdates}
        onSeeAllResults={onSeeAllResults}
        onFollow={onFollow}
        onCheckNow={onCheckNow}
      />
    </MotionProvider>
  );
}

describe("QuickSearchPalette", () => {
  const searchMock = vi.fn<AniListClient["search"]>();

  beforeEach(() => {
    setLanguage("en-US");
    setOnline(true);
    searchMock.mockReset();
    searchMock.mockResolvedValue({ results: [], hasNextPage: false });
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
    setLanguage("en-US");
    setOnline(true);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("opens via Ctrl+K, closes with Esc, and returns focus to the previous element", async () => {
    const user = userEvent.setup();
    render(<Harness following={[makeAnime({ id: 21, titleEnglish: "One Piece" })]} />);

    const trigger = screen.getByTestId("outside-trigger");
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByText(ui.quickSearch.groups.followed)).toBeInTheDocument();
    expect(within(dialog).getByText(ui.quickSearch.groups.actions)).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });

  it("matches followed anime instantly ignoring case, accents, and alternative titles", async () => {
    const user = userEvent.setup();
    const followed = [
      makeAnime({
        id: 10,
        titleEnglish: "Pokémon",
        titleRomaji: "Pocket Monsters",
        titleNative: "ポケットモンスター",
      }),
      makeAnime({
        id: 20,
        titleEnglish: "Frieren",
        titleRomaji: "Sousou no Frieren",
      }),
    ];

    render(<Harness following={followed} />);
    await user.click(screen.getByTestId("outside-trigger"));

    const input = await screen.findByPlaceholderText(ui.quickSearch.placeholder);
    await user.type(input, "po");
    expect(screen.getByText("Pokémon")).toBeInTheDocument();
    expect(screen.queryByText("Frieren")).not.toBeInTheDocument();
    expect(screen.getByText(ui.quickSearch.states.minChars(3))).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, "sousou");
    expect(screen.getByText("Frieren")).toBeInTheDocument();
    expect(screen.queryByText("Pokémon")).not.toBeInTheDocument();
  });

  it("selects an anime with keyboard navigation (ArrowDown + Enter) and opens details", async () => {
    const user = userEvent.setup();
    const first = makeAnime({ id: 1, titleEnglish: "Alpha Show" });
    const second = makeAnime({ id: 2, titleEnglish: "Beta Show" });
    const onOpenDetails = vi.fn();

    render(<Harness following={[first, second]} onOpenDetails={onOpenDetails} />);
    await user.click(screen.getByTestId("outside-trigger"));

    const input = await screen.findByPlaceholderText(ui.quickSearch.placeholder);
    await user.click(input);
    await user.keyboard("{ArrowDown}{Enter}");

    expect(onOpenDetails).toHaveBeenCalledTimes(1);
    expect(onOpenDetails).toHaveBeenCalledWith(second);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows AniList results, allows direct follow, and renders a clear Following state", async () => {
    const user = userEvent.setup();
    const onFollow = vi.fn().mockResolvedValue(undefined);
    const frieren = makeAnimeMetadata({ id: 154587, titleEnglish: "Frieren" });
    const onePiece = makeAnimeMetadata({ id: 21, titleEnglish: "One Piece" });
    searchMock.mockResolvedValue({
      results: [onePiece, frieren],
      hasNextPage: false,
    });

    const { rerender } = render(
      <Harness
        following={[makeAnime({ id: 21, titleEnglish: "One Piece" })]}
        followedIds={new Set([21])}
        onFollow={onFollow}
      />,
    );
    await user.click(screen.getByTestId("outside-trigger"));
    const input = await screen.findByPlaceholderText(ui.quickSearch.placeholder);
    await user.type(input, "frieren");

    const followButton = await screen.findByRole("button", {
      name: ui.quickSearch.followAction("Frieren"),
    });
    const anilistGroup = screen.getByText(ui.quickSearch.groups.anilist).closest("[cmdk-group]");
    expect(anilistGroup).not.toBeNull();
    expect(within(anilistGroup as HTMLElement).getByText(ui.common.following)).toBeInTheDocument();

    await user.click(followButton);
    expect(onFollow).toHaveBeenCalledWith(frieren);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    rerender(
      <Harness
        following={[
          makeAnime({ id: 21, titleEnglish: "One Piece" }),
          makeAnime({ id: 154587, titleEnglish: "Frieren" }),
        ]}
        followedIds={new Set([21, 154587])}
        onFollow={onFollow}
      />,
    );
    expect(
      screen.queryByRole("button", { name: ui.quickSearch.followAction("Frieren") }),
    ).not.toBeInTheDocument();
  });

  it("shows followed anime before AniList results and opens all results with the current query", async () => {
    const user = userEvent.setup();
    const followed = makeAnime({ id: 21, titleEnglish: "Search" });
    searchMock.mockResolvedValue({
      results: [makeAnimeMetadata({ id: 154587, titleEnglish: "Frieren" })],
      hasNextPage: false,
    });
    const onSeeAllResults = vi.fn();

    render(<Harness following={[followed]} onSeeAllResults={onSeeAllResults} />);
    await user.click(screen.getByTestId("outside-trigger"));
    const input = await screen.findByPlaceholderText(ui.quickSearch.placeholder);
    await user.type(input, "search");
    await screen.findByText("Frieren");

    const followedGroup = screen.getByText(ui.quickSearch.groups.followed).closest("[cmdk-group]");
    const aniListGroup = screen.getByText(ui.quickSearch.groups.anilist).closest("[cmdk-group]");
    const actionsGroup = screen.getByText(ui.quickSearch.groups.actions).closest("[cmdk-group]");
    if (followedGroup === null || aniListGroup === null || actionsGroup === null) {
      throw new Error("Expected followed, AniList, and actions groups");
    }
    expect(followedGroup.compareDocumentPosition(aniListGroup)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(aniListGroup.compareDocumentPosition(actionsGroup)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    await user.click(await screen.findByRole("option", { name: ui.quickSearch.seeAllResults }));
    expect(onSeeAllResults).toHaveBeenCalledWith("search");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows loading, offline, empty, and rate-limit error states", async () => {
    vi.useFakeTimers();
    setOnline(false);

    const { rerender } = render(<Harness initialOpen />);
    const input = screen.getByPlaceholderText(ui.quickSearch.placeholder);
    fireEvent.change(input, { target: { value: "bleach" } });

    expect(screen.getByText(ui.quickSearch.states.offlineTitle)).toBeInTheDocument();
    expect(searchMock).not.toHaveBeenCalled();

    // Go back online -> loading -> empty
    act(() => {
      setOnline(true);
    });
    expect(screen.getByText(ui.quickSearch.states.loading)).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(QUICK_SEARCH_DEBOUNCE_MS);
      await Promise.resolve();
    });
    expect(screen.getByText(ui.quickSearch.states.emptyAniList("bleach"))).toBeInTheDocument();

    // Rate-limit state with retry
    searchMock.mockRejectedValueOnce(new AniListError("rate-limit", "Rate limited"));
    fireEvent.change(input, { target: { value: "naruto" } });
    await act(async () => {
      vi.advanceTimersByTime(QUICK_SEARCH_DEBOUNCE_MS);
      await Promise.resolve();
    });
    expect(screen.getByText(ui.quickSearch.states.rateLimit)).toBeInTheDocument();

    searchMock.mockResolvedValueOnce({
      results: [makeAnimeMetadata({ id: 20, titleEnglish: "Naruto" })],
      hasNextPage: false,
    });
    fireEvent.click(screen.getByRole("button", { name: ui.common.retry }));
    await act(async () => {
      await Promise.resolve();
    });
    rerender(<Harness initialOpen />);
    expect(screen.getByText("Naruto")).toBeInTheDocument();
  });

  it("runs navigation and Check now actions and supports pt-BR localization", async () => {
    setLanguage("pt-BR");
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    const onCheckNow = vi.fn().mockResolvedValue(undefined);

    render(<Harness onNavigate={onNavigate} onCheckNow={onCheckNow} />);
    await user.click(screen.getByTestId("outside-trigger"));

    expect(await screen.findByPlaceholderText(ui.quickSearch.placeholder)).toBeInTheDocument();
    expect(screen.getByText("Ações")).toBeInTheDocument();

    await user.click(screen.getByText("Ir para Configurações"));
    expect(onNavigate).toHaveBeenCalledWith("settings");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(screen.getByTestId("outside-trigger"));
    await user.click(await screen.findByText("Verificar agora"));
    expect(onCheckNow).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("navigates to Completed from quick search actions", async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(<Harness onNavigate={onNavigate} />);
    await user.click(screen.getByTestId("outside-trigger"));

    const input = await screen.findByPlaceholderText(ui.quickSearch.placeholder);
    await user.type(input, "completed");
    await user.click(screen.getByText(ui.quickSearch.actions.goTo(ui.nav.completed)));

    expect(onNavigate).toHaveBeenCalledWith("completed");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("navigates to Schedule from quick search actions", async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(<Harness onNavigate={onNavigate} />);
    await user.click(screen.getByTestId("outside-trigger"));

    const input = await screen.findByPlaceholderText(ui.quickSearch.placeholder);
    await user.type(input, "schedule");
    await user.click(screen.getByText(ui.quickSearch.actions.goTo(ui.nav.schedule)));

    expect(onNavigate).toHaveBeenCalledWith("schedule");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens the Updates section in Settings from quick search", async () => {
    const user = userEvent.setup();
    const onNavigateToUpdates = vi.fn();
    render(<Harness onNavigateToUpdates={onNavigateToUpdates} />);
    await user.click(screen.getByTestId("outside-trigger"));

    const input = await screen.findByPlaceholderText(ui.quickSearch.placeholder);
    await user.type(input, "updates");
    await user.click(screen.getByText(ui.quickSearch.actions.goTo(ui.pages.updates.title)));

    expect(onNavigateToUpdates).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
