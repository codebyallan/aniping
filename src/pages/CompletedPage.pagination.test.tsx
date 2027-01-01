import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { CompletedPage } from "@/pages/CompletedPage";
import { ui } from "@/i18n";
import { makeAnime } from "@/test/fixtures";

describe("CompletedPage pagination and date filter", () => {
  it("paginates completed cards and filters by completion date", async () => {
    const user = userEvent.setup();
    const completionDay = Math.floor(new Date(2024, 0, 15, 12).getTime() / 1000);
    const completed = Array.from({ length: 13 }, (_, index) =>
      makeAnime({
        id: 200 + index,
        titleRomaji: `Completed ${String(index + 1).padStart(2, "0")}`,
        titleEnglish: `Completed ${String(index + 1).padStart(2, "0")}`,
        completedAt: index === 12 ? completionDay : completionDay - 86_400 * 30,
      }),
    );
    render(
      <CompletedPage
        completed={completed}
        loading={false}
        error={false}
        onRetry={vi.fn()}
        onBrowse={vi.fn()}
        onOpenDetails={vi.fn()}
        onToggleFavorite={vi.fn().mockResolvedValue(undefined)}
        onRemove={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getAllByRole("article")).toHaveLength(12);
    await user.click(screen.getByRole("button", { name: ui.pagination.next }));
    expect(screen.getAllByRole("article")).toHaveLength(1);

    fireEvent.change(screen.getByLabelText(ui.dateRange.from), { target: { value: "2024-01-15" } });
    fireEvent.change(screen.getByLabelText(ui.dateRange.to), { target: { value: "2024-01-15" } });
    expect(screen.getByRole("article")).toHaveTextContent("Completed 13");
    expect(screen.getByText(ui.completed.count(1))).toBeInTheDocument();
  });
});
