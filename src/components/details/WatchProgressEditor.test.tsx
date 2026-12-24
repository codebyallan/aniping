import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { WatchProgressEditor } from "@/components/details/WatchProgressEditor";
import { ui } from "@/i18n";
import { makeAnime } from "@/test/fixtures";
import type { Anime } from "@/types/domain";

function renderEditor(initial: Anime, onSetWatched = vi.fn().mockResolvedValue(undefined)) {
  function Harness() {
    const [anime, setAnime] = useState(initial);
    return (
      <WatchProgressEditor
        anime={anime}
        onSetWatched={async (episode) => {
          await onSetWatched(episode);
          setAnime((current) => ({ ...current, lastWatchedEpisode: episode }));
        }}
      />
    );
  }

  return { onSetWatched, ...render(<Harness />) };
}

const finishedAnime = (lastWatchedEpisode: number) =>
  makeAnime({
    status: "FINISHED",
    nextEpisodeNumber: null,
    nextEpisodeAiringAt: null,
    totalEpisodes: 12,
    lastWatchedEpisode,
  });

describe("WatchProgressEditor", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows watched progress, pending count, and steps through episodes", async () => {
    const { onSetWatched } = renderEditor(finishedAnime(5));
    const user = userEvent.setup();

    expect(screen.getByText(ui.details.watchedOf(5, 12))).toBeInTheDocument();
    expect(screen.getByText(ui.anime.toWatch(7))).toBeInTheDocument();
    const bar = screen.getByRole("progressbar", { name: ui.anime.watchProgressLabel });
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "12");
    expect(bar).toHaveAttribute("aria-valuenow", "5");

    await user.click(screen.getByRole("button", { name: ui.details.decreaseWatched }));
    await waitFor(() => {
      expect(onSetWatched).toHaveBeenCalledWith(4);
    });
    expect(await screen.findByText(ui.details.watchedOf(4, 12))).toBeInTheDocument();
    expect(screen.getByText(ui.anime.toWatch(8))).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.details.increaseWatched }));
    await waitFor(() => {
      expect(onSetWatched).toHaveBeenLastCalledWith(5);
    });
  });

  it("clamps a typed value to aired episodes and ignores empty input on blur", async () => {
    const { onSetWatched } = renderEditor(finishedAnime(2));
    const input = screen.getByLabelText(ui.details.watchedInputLabel);
    const user = userEvent.setup();

    await user.clear(input);
    await user.tab();
    expect(input).toHaveValue(2);
    expect(onSetWatched).not.toHaveBeenCalled();

    await user.clear(input);
    await user.type(input, "99");
    expect(onSetWatched).not.toHaveBeenCalled();
    await user.keyboard("{Enter}");
    await waitFor(() => {
      expect(onSetWatched).toHaveBeenCalledWith(12);
    });
    expect(input).toHaveValue(12);
    expect(screen.getByRole("button", { name: ui.details.increaseWatched })).toBeDisabled();
    expect(screen.getByText(ui.details.watchedOf(12, 12))).toBeInTheDocument();
  });

  it("marks all aired episodes as watched and lets the user undo", async () => {
    const { onSetWatched } = renderEditor(finishedAnime(5));
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: ui.details.markAllWatched }));
    await waitFor(() => {
      expect(onSetWatched).toHaveBeenCalledWith(12);
    });
    expect(await screen.findByText(ui.details.watchedOf(12, 12))).toBeInTheDocument();

    const undo = await screen.findByRole("button", { name: ui.details.undoMarkAllWatched });
    await user.click(undo);
    await waitFor(() => {
      expect(onSetWatched).toHaveBeenLastCalledWith(5);
    });
    expect(await screen.findByText(ui.details.watchedOf(5, 12))).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: ui.details.undoMarkAllWatched }),
    ).not.toBeInTheDocument();
  });

  it("does not show invented totals or pending counts when aired data is unknown", () => {
    renderEditor(
      makeAnime({
        status: "RELEASING",
        nextEpisodeNumber: null,
        nextEpisodeAiringAt: null,
        totalEpisodes: null,
        lastWatchedEpisode: 3,
      }),
    );

    expect(screen.getByText(ui.details.watchedUnknownTotal(3))).toBeInTheDocument();
    expect(screen.queryByText(/ of /)).not.toBeInTheDocument();
    expect(screen.queryByText(ui.anime.toWatch(3))).not.toBeInTheDocument();
    const bar = screen.getByRole("progressbar", { name: ui.anime.watchProgressLabel });
    expect(bar).not.toHaveAttribute("aria-valuemax");
    expect(bar).not.toHaveAttribute("aria-valuenow");
    expect(bar).toHaveAttribute("aria-valuetext", ui.details.watchedUnknownTotal(3));
    expect(screen.getByRole("button", { name: ui.details.markAllWatched })).toBeDisabled();
  });

  it("disables stepping below zero", async () => {
    const { onSetWatched } = renderEditor(finishedAnime(0));
    const user = userEvent.setup();

    expect(screen.getByRole("button", { name: ui.details.decreaseWatched })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: ui.details.increaseWatched }));
    await waitFor(() => {
      expect(onSetWatched).toHaveBeenCalledWith(1);
    });
  });

  it("restores the saved value and reports an error when saving fails", async () => {
    const onSetWatched = vi.fn().mockRejectedValueOnce(new Error("db error"));
    renderEditor(finishedAnime(5), onSetWatched);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: ui.details.increaseWatched }));

    await waitFor(() => {
      expect(onSetWatched).toHaveBeenCalledWith(6);
    });
    expect(await screen.findByLabelText(ui.details.watchedInputLabel)).toHaveValue(5);
    expect(console.error).toHaveBeenCalled();
  });
});
