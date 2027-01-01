import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { SearchPage } from "@/pages/SearchPage";
import { getAniListClient, type AniListClient } from "@/services/anilist";
import { ui } from "@/i18n";
import { makeAnimeMetadata } from "@/test/fixtures";

vi.mock("@/services/anilist", () => ({
  getAniListClient: vi.fn(),
}));

describe("SearchPage release-year filter", () => {
  it("filters loaded AniList results by season year while preserving pagination", async () => {
    const user = userEvent.setup();
    const search = vi.fn<AniListClient["search"]>().mockResolvedValue({
      results: [
        makeAnimeMetadata({
          id: 401,
          titleRomaji: "Older Anime",
          titleEnglish: "Older Anime",
          seasonYear: 2021,
        }),
        makeAnimeMetadata({
          id: 402,
          titleRomaji: "Newer Anime",
          titleEnglish: "Newer Anime",
          seasonYear: 2023,
        }),
      ],
      hasNextPage: true,
    });
    vi.mocked(getAniListClient).mockReturnValue({
      search,
      fetchByIds: vi.fn(),
      fetchRelationsByIds: vi.fn(),
      fetchRecommendations: vi.fn(),
      fetchSeason: vi.fn(),
      fetchAiringSchedules: vi.fn(),
    });

    render(
      <SearchPage
        followedIds={new Set()}
        watchedProgressById={new Map()}
        onFollow={vi.fn().mockResolvedValue(undefined)}
        onUnfollow={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    await user.type(screen.getByLabelText(ui.search.inputLabel), "anime");
    expect(await screen.findByText("Older Anime")).toBeInTheDocument();

    await user.click(screen.getByRole("combobox", { name: ui.search.yearFilterLabel }));
    await user.click(screen.getByRole("option", { name: "2023" }));
    expect(screen.getByText("Newer Anime")).toBeInTheDocument();
    expect(screen.queryByText("Older Anime")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.search.loadMore })).toBeInTheDocument();

    await user.type(screen.getByLabelText(ui.search.inputLabel), " next");
    expect(await screen.findByText("Older Anime", {}, { timeout: 2_000 })).toBeInTheDocument();
    expect(screen.getByText("Newer Anime")).toBeInTheDocument();
  });
});
