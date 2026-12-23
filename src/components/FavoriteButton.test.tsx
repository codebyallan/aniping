import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { FavoriteButton } from "@/components/FavoriteButton";

describe("FavoriteButton", () => {
  it("pops the star when favorite state changes without restarting on rerenders", () => {
    const onToggle = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <FavoriteButton title="One Piece" isFavorite={false} onToggle={onToggle} />,
    );

    const initialStar = screen.getByRole("button", { name: "Add One Piece to favorites" }).querySelector("svg");
    expect(initialStar).not.toBeNull();
    expect(initialStar).not.toHaveClass("animate-star-pop");

    rerender(<FavoriteButton title="One Piece" isFavorite onToggle={onToggle} />);

    const favoriteButton = screen.getByRole("button", { name: "Remove One Piece from favorites" });
    const poppedStar = favoriteButton.querySelector("svg");
    expect(poppedStar).not.toBeNull();
    expect(poppedStar).toHaveClass("animate-star-pop");

    rerender(<FavoriteButton title="One Piece" isFavorite onToggle={onToggle} />);
    expect(screen.getByRole("button", { name: "Remove One Piece from favorites" }).querySelector("svg")).toBe(
      poppedStar,
    );
  });
});
