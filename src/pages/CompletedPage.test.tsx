import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ui } from "@/i18n";
import { formatCalendarDate } from "@/lib/datetime";
import { CompletedPage } from "@/pages/CompletedPage";
import { makeAnime } from "@/test/fixtures";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const older = makeAnime({
  id: 21,
  titleRomaji: "ONE PIECE",
  titleEnglish: "One Piece",
  completedAt: 1_690_000_100,
  completionSource: "auto",
  lastWatchedEpisode: 12,
  isFavorite: true,
});

const newer = makeAnime({
  id: 154587,
  titleRomaji: "Sousou no Frieren",
  titleEnglish: "Frieren: Beyond Journey's End",
  completedAt: 1_700_000_400,
  completionSource: "manual",
  genres: ["Adventure", "Drama"],
});

function renderPage(overrides: Partial<Parameters<typeof CompletedPage>[0]> = {}) {
  const props = {
    completed: [older, newer],
    loading: false,
    error: false,
    onRetry: vi.fn(),
    onBrowse: vi.fn(),
    onOpenDetails: vi.fn(),
    onToggleFavorite: vi.fn().mockResolvedValue(undefined),
    onRemove: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  return { ...props, ...render(<CompletedPage {...props} />) };
}

describe("CompletedPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows the loading skeleton while completed anime load", () => {
    renderPage({ completed: [], loading: true });

    expect(screen.getByRole("heading", { level: 1, name: ui.pages.completed.title })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: ui.completed.loading })).toBeInTheDocument();
  });

  it("shows the empty state with a browse action", async () => {
    const onBrowse = vi.fn();
    renderPage({ completed: [], onBrowse });
    const user = userEvent.setup();

    expect(screen.getByText(ui.completed.emptyTitle)).toBeInTheDocument();
    expect(screen.getByText(ui.completed.emptyDescription)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: ui.completed.browseAction }));
    expect(onBrowse).toHaveBeenCalledTimes(1);
  });

  it("shows an error state with retry when loading fails without data", async () => {
    const onRetry = vi.fn();
    renderPage({ completed: [], error: true, onRetry });
    const user = userEvent.setup();

    expect(screen.getByText(ui.completed.loadErrorTitle)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: ui.common.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows an inline error banner with retry while keeping existing completed anime visible", async () => {
    const onRetry = vi.fn();
    renderPage({ error: true, onRetry });
    const user = userEvent.setup();

    expect(screen.getByRole("alert")).toHaveTextContent(ui.completed.loadErrorDescription);
    expect(screen.getByText("One Piece")).toBeInTheDocument();
    await user.click(within(screen.getByRole("alert")).getByRole("button", { name: ui.common.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("sorts completed anime by completion date, newest first", () => {
    renderPage();

    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual(["Frieren: Beyond Journey's End", "One Piece"]);
    expect(screen.getByText(ui.completed.completedOn(formatCalendarDate(1_700_000_400)))).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: ui.completed.listLabel })).getAllByText(
        ui.completed.completedBadge,
      ),
    ).toHaveLength(2);
    expect(screen.getByText(ui.completed.count(2))).toBeInTheDocument();
  });

  it("opens details, toggles favorite, and removes cards with accessible controls", async () => {
    const onOpenDetails = vi.fn();
    const onToggleFavorite = vi.fn().mockResolvedValue(undefined);
    const onRemove = vi.fn().mockResolvedValue(undefined);
    renderPage({ onOpenDetails, onToggleFavorite, onRemove });
    const user = userEvent.setup();

    const section = screen.getByRole("region", { name: ui.completed.listLabel });
    expect(section).toBeInTheDocument();
    const openButton = screen.getByRole("button", { name: ui.details.openFor("One Piece") });
    expect(openButton).toHaveClass("focus-visible:ring-2");
    await user.click(openButton);
    expect(onOpenDetails).toHaveBeenCalledWith(older);

    await user.click(screen.getByRole("button", { name: ui.favorites.removeFor("One Piece") }));
    expect(onToggleFavorite).toHaveBeenCalledWith(21, false);

    await user.click(screen.getByRole("button", { name: ui.completed.removeAction("Frieren: Beyond Journey's End") }));
    expect(onRemove).toHaveBeenCalledWith(154587);
  });

  it("filters by title in either language, shows no results, and clears the search", async () => {
    renderPage();
    const user = userEvent.setup();
    const search = screen.getByLabelText(ui.completed.searchLabel);

    await user.type(search, "one piece");
    expect(screen.getByText("One Piece")).toBeInTheDocument();
    expect(screen.queryByText("Frieren: Beyond Journey's End")).not.toBeInTheDocument();
    expect(screen.getByText(ui.completed.count(1))).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "frieren");
    expect(screen.getByText("Frieren: Beyond Journey's End")).toBeInTheDocument();
    expect(screen.queryByText("One Piece")).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "sousou");
    expect(screen.getByText("Frieren: Beyond Journey's End")).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "missing");
    expect(screen.getByText(ui.completed.noResultsTitle)).toBeInTheDocument();
    const empty = screen.getByText(ui.completed.noResultsTitle).closest("div");
    expect(empty).not.toBeNull();
    await user.click(within(empty as HTMLElement).getByRole("button", { name: ui.completed.clearFilters }));
    expect(screen.getByText("One Piece")).toBeInTheDocument();
    expect(screen.getByText("Frieren: Beyond Journey's End")).toBeInTheDocument();
  });

  it("shows a toast when removing fails and clears the busy state", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let rejectRemove: ((reason: unknown) => void) | undefined;
    const onRemove = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectRemove = reject;
        }),
    );
    renderPage({ onRemove });
    const user = userEvent.setup();

    const removeButton = screen.getByRole("button", { name: ui.completed.removeAction("One Piece") });
    await user.click(removeButton);
    expect(removeButton).toBeDisabled();
    expect(removeButton).toHaveAttribute("aria-busy", "true");
    rejectRemove?.(new Error("db error"));
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(ui.completed.removeError);
      expect(removeButton).not.toBeDisabled();
    });
  });

  it("favorite toggle failure is handled by the favorite control", async () => {
    const onToggleFavorite = vi.fn().mockRejectedValue(new Error("db error"));
    renderPage({ onToggleFavorite });
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: ui.favorites.removeFor("One Piece") }));
    expect(onToggleFavorite).toHaveBeenCalledWith(21, false);
  });
});
