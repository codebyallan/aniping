import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DismissedRecommendationsPage } from "@/pages/DismissedRecommendationsPage";
import {
  listDismissedRecommendations,
  restoreDismissedRecommendation,
} from "@/services/repositories/recommendationRepository";
import type { DismissedRecommendation } from "@/types/recommendations";
import { ui } from "@/i18n";

vi.mock("@/services/repositories/recommendationRepository", () => ({
  listDismissedRecommendations: vi.fn(),
  restoreDismissedRecommendation: vi.fn(),
  dismissRecommendation: vi.fn(),
}));

function makeDismissed(index: number, dismissedAt: number): DismissedRecommendation {
  return {
    animeId: index + 1,
    titleRomaji: `Anime ${String(index + 1)}`,
    titleEnglish: null,
    dismissedAt,
  };
}

describe("DismissedRecommendationsPage", () => {
  let dismissed: DismissedRecommendation[];

  beforeEach(() => {
    vi.clearAllMocks();
    dismissed = Array.from({ length: 13 }, (_, index) =>
      makeDismissed(index, Math.floor(new Date(2024, 0, index + 1, 12).getTime() / 1000)),
    );
    vi.mocked(listDismissedRecommendations).mockImplementation(() =>
      Promise.resolve([...dismissed].sort((first, second) => second.dismissedAt - first.dismissedAt)),
    );
    vi.mocked(restoreDismissedRecommendation).mockImplementation((animeId) => {
      dismissed = dismissed.filter((item) => item.animeId !== animeId);
      return Promise.resolve();
    });
  });

  it("paginates history, filters by dismissal date, restores entries, and returns to Settings", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    render(<DismissedRecommendationsPage onBack={onBack} />);

    expect(await screen.findByText("Anime 13")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(12);
    await user.click(screen.getByRole("button", { name: ui.pagination.next }));
    expect(screen.getByText("Anime 1")).toBeInTheDocument();
    expect(screen.queryByText("Anime 2")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.settings.dismissed.restore("Anime 1") }));
    await waitFor(() => {
      expect(restoreDismissedRecommendation).toHaveBeenCalledWith(1);
    });
    expect(screen.queryByText("Anime 1")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.settings.dismissed.backToSettings }));
    expect(onBack).toHaveBeenCalledOnce();

    const from = screen.getByLabelText(ui.dateRange.from);
    const to = screen.getByLabelText(ui.dateRange.to);
    fireEvent.change(from, { target: { value: "2024-01-05" } });
    fireEvent.change(to, { target: { value: "2024-01-05" } });
    expect(screen.getByText("Anime 5")).toBeInTheDocument();
    expect(screen.queryByText("Anime 4")).not.toBeInTheDocument();
  });
});
