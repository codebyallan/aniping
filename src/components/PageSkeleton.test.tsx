import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DelayedPageSkeleton, PAGE_SKELETON_DELAY_MS } from "@/components/PageSkeleton";
import { ui } from "@/i18n";

describe("DelayedPageSkeleton", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("waits before showing the matching page skeleton", () => {
    vi.useFakeTimers();
    render(<DelayedPageSkeleton page="home" />);

    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(PAGE_SKELETON_DELAY_MS - 1);
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByRole("status", { name: ui.home.loadingUpcoming })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: ui.home.loadingFollowing })).toBeInTheDocument();
  });

  it("uses empty-state skeletons when there is no data to show", () => {
    vi.useFakeTimers();
    const { container } = render(<DelayedPageSkeleton page="home" />);

    act(() => {
      vi.advanceTimersByTime(PAGE_SKELETON_DELAY_MS);
    });

    expect(container.querySelectorAll(".border-dashed")).toHaveLength(2);
    expect(container.querySelector('[class*="h-[332px]"]')).toBeNull();
    expect(container.querySelector('[class*="h-[320px]"]')).toBeNull();
  });

  it("uses data skeletons when the page already has data", () => {
    vi.useFakeTimers();
    const { container } = render(
      <DelayedPageSkeleton page="home" hasUpcoming hasFollowing />,
    );

    act(() => {
      vi.advanceTimersByTime(PAGE_SKELETON_DELAY_MS);
    });

    expect(container.querySelectorAll(".border-dashed")).toHaveLength(0);
    expect(container.querySelector('[class*="h-[332px]"]')).not.toBeNull();
    expect(container.querySelector('[class*="h-[320px]"]')).not.toBeNull();
  });

  it("uses the search empty-state skeleton instead of result cards", () => {
    vi.useFakeTimers();
    const { container } = render(<DelayedPageSkeleton page="search" />);

    act(() => {
      vi.advanceTimersByTime(PAGE_SKELETON_DELAY_MS);
    });

    expect(container.querySelectorAll(".border-dashed")).toHaveLength(1);
    expect(container.querySelector('[class*="h-[164px]"]')).toBeNull();
  });

  it("switches notifications between empty-state and list skeletons", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<DelayedPageSkeleton page="notifications" />);

    act(() => {
      vi.advanceTimersByTime(PAGE_SKELETON_DELAY_MS);
    });
    expect(container.querySelectorAll(".border-dashed")).toHaveLength(1);

    rerender(<DelayedPageSkeleton page="notifications" hasNotifications />);
    expect(container.querySelectorAll(".border-dashed")).toHaveLength(0);
    expect(container.querySelectorAll('[class*="h-20"]')).toHaveLength(2);
  });

  it("switches updates between empty-state and update-card skeletons", () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<DelayedPageSkeleton page="updates" />);

    act(() => {
      vi.advanceTimersByTime(PAGE_SKELETON_DELAY_MS);
    });
    expect(container.querySelectorAll(".border-dashed")).toHaveLength(1);
    expect(container.querySelector('[class*="h-36"]')).toBeNull();

    rerender(<DelayedPageSkeleton page="updates" hasUpdate />);
    expect(container.querySelectorAll(".border-dashed")).toHaveLength(0);
    expect(container.querySelector('[class*="h-36"]')).not.toBeNull();
  });

  it("does not render after unmounting before the delay", () => {
    vi.useFakeTimers();
    const { unmount } = render(<DelayedPageSkeleton page="settings" />);

    unmount();
    act(() => {
      vi.advanceTimersByTime(PAGE_SKELETON_DELAY_MS);
    });

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows the updates skeleton with its loading label", () => {
    vi.useFakeTimers();
    render(<DelayedPageSkeleton page="updates" />);

    act(() => {
      vi.advanceTimersByTime(PAGE_SKELETON_DELAY_MS);
    });

    expect(
      screen.getByRole("status", { name: ui.updates.loadingContext }),
    ).toBeInTheDocument();
  });

  it("shows the discover skeleton with its loading label", () => {
    vi.useFakeTimers();
    const { container } = render(<DelayedPageSkeleton page="discover" />);

    act(() => {
      vi.advanceTimersByTime(PAGE_SKELETON_DELAY_MS);
    });

    expect(screen.getByRole("status", { name: ui.discover.loading })).toBeInTheDocument();
    expect(container.querySelectorAll('[class*="h-[236px]"]')).toHaveLength(6);
  });

  it("shows the completed skeleton with card placeholders", () => {
    vi.useFakeTimers();
    const { container } = render(<DelayedPageSkeleton page="completed" />);

    act(() => {
      vi.advanceTimersByTime(PAGE_SKELETON_DELAY_MS);
    });

    expect(screen.getByRole("status", { name: ui.completed.loading })).toBeInTheDocument();
    expect(container.querySelectorAll('[class*="h-[206px]"]')).toHaveLength(6);
  });

  it.each([
    ["schedule", ui.schedule.loading],
    ["search", ui.search.loading],
    ["discover", ui.discover.loading],
    ["notifications", ui.notifications.loading],
    ["updates", ui.updates.loadingContext],
    ["settings", ui.common.loading],
  ] as const)("shows the %s skeleton with a translated status label", (page, label) => {
    vi.useFakeTimers();
    render(<DelayedPageSkeleton page={page} />);

    act(() => {
      vi.advanceTimersByTime(PAGE_SKELETON_DELAY_MS);
    });

    expect(screen.getByRole("status", { name: label })).toBeInTheDocument();
  });
});
