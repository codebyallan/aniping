import { fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Search } from "lucide-react";

import { EmptyState, ErrorState, type EmptyStateAnimation } from "@/components/StateMessage";

const animationCases: { animation: EmptyStateAnimation; className: string }[] = [
  { animation: "bell", className: "animate-empty-state-bell" },
  { animation: "search", className: "animate-empty-state-search" },
  { animation: "tv", className: "animate-empty-state-tv" },
  { animation: "calendar", className: "animate-empty-state-calendar" },
];

describe("EmptyState", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(animationCases)("uses the $animation animation", ({ animation, className }) => {
    const { container } = render(
      <EmptyState icon={Search} animation={animation} title="Empty" description="Nothing here" />,
    );

    expect(container.querySelector("svg")).toHaveClass(className);
  });

  it("stops animating while the document is hidden and resumes when visible", () => {
    const visibilityState = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const { container } = render(
      <EmptyState icon={Search} animation="search" title="Empty" description="Nothing here" />,
    );
    const icon = container.querySelector("svg");

    expect(icon).toHaveClass("animate-empty-state-search");

    visibilityState.mockReturnValue("hidden");
    fireEvent(document, new Event("visibilitychange"));

    expect(icon).not.toHaveClass("animate-empty-state-search");

    visibilityState.mockReturnValue("visible");
    fireEvent(document, new Event("visibilitychange"));

    expect(icon).toHaveClass("animate-empty-state-search");
  });

  it("does not apply empty state animations to ErrorState", () => {
    const { container } = render(<ErrorState title="Error" description="Something failed" />);

    expect(container.querySelector("[class*=\"animate-empty-state-\"]")).not.toBeInTheDocument();
  });
});
