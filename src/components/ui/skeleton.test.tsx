import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Skeleton } from "@/components/ui/skeleton";

describe("Skeleton", () => {
  it("pulses by default", () => {
    const { container } = render(<Skeleton className="h-4 w-8" />);

    expect(container.firstElementChild).toHaveClass("animate-pulse");
  });

  it("does not pulse when reduced motion is preferred", () => {
    vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    }));

    const { container } = render(<Skeleton className="h-4 w-8" />);

    expect(container.firstElementChild).not.toHaveClass("animate-pulse");
  });
});
