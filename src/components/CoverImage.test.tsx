import { fireEvent, render, screen } from "@testing-library/react";
import { Search } from "lucide-react";
import { describe, expect, it } from "vitest";

import { CoverImage } from "@/components/CoverImage";

describe("CoverImage", () => {
  it("shows a skeleton until the cover loads, then fades the image in without changing layout", () => {
    const { container } = render(
      <div className="relative h-40 w-24 overflow-hidden">
        <CoverImage src="https://example.com/cover.jpg" fallbackIcon={Search} />
      </div>,
    );

    const image = container.querySelector("img");
    expect(image).not.toBeNull();
    if (image === null) {
      throw new Error("Expected cover image");
    }
    expect(image).toHaveAttribute("data-loaded", "false");
    expect(image).toHaveClass("opacity-0", "transition-opacity");
    expect(container.querySelector(".animate-pulse")).not.toBeNull();

    fireEvent.load(image);

    expect(image).toHaveAttribute("data-loaded", "true");
    expect(image).toHaveClass("opacity-100");
    expect(container.querySelector(".animate-pulse")).toBeNull();
    expect(image.parentElement).toHaveClass("absolute", "inset-0");
  });

  it("renders the fallback icon when there is no cover URL", () => {
    render(
      <div className="relative size-16">
        <CoverImage src={null} fallbackIcon={Search} />
      </div>,
    );

    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(document.querySelector("[data-cover-fallback]")).not.toBeNull();
    expect(document.querySelector("[data-cover-fallback] svg")).not.toBeNull();
  });
});
