import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OverlayScrollbar } from "@/components/ui/overlay-scrollbar";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function getScrollbar(container: HTMLElement): HTMLElement {
  const scrollbar = container.querySelector<HTMLElement>('[data-slot="scroll-area-scrollbar"]');
  if (scrollbar === null) {
    throw new Error("Expected a scroll-area scrollbar");
  }
  return scrollbar;
}

function getViewport(container: HTMLElement): HTMLElement {
  const viewport = container.querySelector<HTMLElement>('[data-radix-scroll-area-viewport]');
  if (viewport === null) {
    throw new Error("Expected a scroll-area viewport");
  }
  return viewport;
}

function setOverflowMetrics(
  element: HTMLElement,
  metrics: { clientHeight: number; scrollHeight: number; scrollTop?: number },
): void {
  Object.defineProperty(element, "clientHeight", {
    configurable: true,
    value: metrics.clientHeight,
  });
  Object.defineProperty(element, "scrollHeight", {
    configurable: true,
    value: metrics.scrollHeight,
  });
  Object.defineProperty(element, "scrollTop", {
    configurable: true,
    writable: true,
    value: metrics.scrollTop ?? 0,
  });
}

function OverlayScrollbarHarness() {
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  return (
    <div className="relative">
      <div ref={setViewport} data-testid="native-viewport" style={{ height: 100, overflowY: "auto" }}>
        <div style={{ height: 400 }} />
      </div>
      <OverlayScrollbar viewport={viewport} />
    </div>
  );
}

function TestSelect() {
  const [value, setValue] = useState("0");
  return (
    <Select value={value} onValueChange={setValue}>
      <SelectTrigger aria-label="Test select">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Array.from({ length: 8 }, (_, index) => (
          <SelectItem key={String(index)} value={String(index)}>
            Option {index}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

describe("ScrollArea", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows on scroll and fades out one second after scrolling stops", () => {
    const { container } = render(
      <ScrollArea className="h-40">
        <p>Scrollable content</p>
      </ScrollArea>,
    );
    const viewport = getViewport(container);
    const scrollbar = getScrollbar(container);
    setOverflowMetrics(viewport, { clientHeight: 100, scrollHeight: 400 });

    expect(scrollbar).toHaveAttribute("data-visible", "false");
    vi.useFakeTimers();

    fireEvent.scroll(viewport);
    expect(scrollbar).toHaveAttribute("data-visible", "true");

    act(() => {
      vi.advanceTimersByTime(999);
    });
    expect(scrollbar).toHaveAttribute("data-visible", "true");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(scrollbar).toHaveAttribute("data-visible", "false");
  });

  it("does not show or capture the pointer when the viewport does not overflow", () => {
    const { container } = render(
      <ScrollArea className="h-40">
        <p>Short content</p>
      </ScrollArea>,
    );
    const viewport = getViewport(container);
    const scrollbar = getScrollbar(container);
    setOverflowMetrics(viewport, { clientHeight: 100, scrollHeight: 100 });
    vi.spyOn(container.firstElementChild as HTMLElement, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 200, 100),
    );

    fireEvent.scroll(viewport);
    fireEvent.pointerMove(container.firstElementChild as HTMLElement, {
      clientX: 195,
      clientY: 50,
    });
    expect(scrollbar).toHaveAttribute("data-visible", "false");
  });

  it("stays visible while the scrollbar area is hovered and hides after leaving", () => {
    const { container } = render(
      <ScrollArea className="h-40">
        <p>Scrollable content</p>
      </ScrollArea>,
    );
    const root = container.firstElementChild as HTMLElement;
    const viewport = getViewport(container);
    const scrollbar = getScrollbar(container);
    setOverflowMetrics(viewport, { clientHeight: 100, scrollHeight: 400 });
    vi.spyOn(root, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 100));
    vi.useFakeTimers();

    fireEvent.pointerMove(root, { clientX: 195, clientY: 50 });
    expect(scrollbar).toHaveAttribute("data-visible", "true");
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(scrollbar).toHaveAttribute("data-visible", "true");

    fireEvent.pointerMove(root, { clientX: 100, clientY: 50 });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(scrollbar).toHaveAttribute("data-visible", "false");

    fireEvent.pointerEnter(scrollbar);
    expect(scrollbar).toHaveAttribute("data-visible", "true");
    fireEvent.pointerLeave(scrollbar);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(scrollbar).toHaveAttribute("data-visible", "false");
  });

  it("marks dragging and keeps the scrollbar visible until dragging ends", () => {
    const { container } = render(
      <ScrollArea className="h-40">
        <p>Scrollable content</p>
      </ScrollArea>,
    );
    const viewport = getViewport(container);
    const scrollbar = getScrollbar(container);
    setOverflowMetrics(viewport, { clientHeight: 100, scrollHeight: 400 });
    vi.useFakeTimers();

    fireEvent.pointerDown(scrollbar, { button: 0, pointerId: 1 });
    expect(scrollbar).toHaveAttribute("data-dragging", "true");
    expect(scrollbar).toHaveAttribute("data-visible", "true");

    fireEvent.pointerLeave(scrollbar);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(scrollbar).toHaveAttribute("data-visible", "true");

    fireEvent.pointerUp(scrollbar, { pointerId: 1 });
    expect(scrollbar).toHaveAttribute("data-dragging", "false");
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(scrollbar).toHaveAttribute("data-visible", "false");
  });

  it("can render a custom element as the native scrolling viewport", () => {
    const { container } = render(
      <ScrollArea
        renderViewport={(content) => (
          <main data-testid="custom-viewport" className="size-full">
            {content}
          </main>
        )}
      >
        <p>Body</p>
      </ScrollArea>,
    );
    const viewport = screen.getByTestId("custom-viewport");
    expect(viewport.tagName).toBe("MAIN");
    expect(viewport).toHaveAttribute("data-radix-scroll-area-viewport", "");
    expect(viewport).toHaveTextContent("Body");
    expect(getViewport(container)).toBe(viewport);
    setOverflowMetrics(viewport, { clientHeight: 100, scrollHeight: 400 });

    fireEvent.scroll(viewport);
    expect(getScrollbar(container)).toHaveAttribute("data-visible", "true");
  });
});

describe("OverlayScrollbar", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("tracks native scrolling and shows only while active", () => {
    render(<OverlayScrollbarHarness />);
    const viewport = screen.getByTestId("native-viewport");
    setOverflowMetrics(viewport, { clientHeight: 100, scrollHeight: 400 });
    vi.useFakeTimers();

    fireEvent.scroll(viewport);
    const scrollbar = document.querySelector<HTMLElement>('[data-slot="overlay-scrollbar"]');
    expect(scrollbar).not.toBeNull();
    expect(scrollbar).toHaveAttribute("data-visible", "true");

    const thumb = document.querySelector<HTMLElement>('[data-slot="overlay-scrollbar-thumb"]');
    expect(thumb).not.toBeNull();
    expect(thumb?.style.height).toBe("24px");
    expect(thumb?.style.transform).toBe("translate3d(0px, 0px, 0px)");

    viewport.scrollTop = 150;
    fireEvent.scroll(viewport);
    expect(thumb?.style.transform).toBe("translate3d(0px, 36px, 0px)");

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(scrollbar).toHaveAttribute("data-visible", "false");

    vi.spyOn(viewport, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 200, 100),
    );
    fireEvent.pointerMove(viewport, { clientX: 195, clientY: 50 });
    expect(scrollbar).toHaveAttribute("data-visible", "true");
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(scrollbar).toHaveAttribute("data-visible", "true");

    fireEvent.pointerMove(viewport, { clientX: 100, clientY: 50 });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(scrollbar).toHaveAttribute("data-visible", "false");
  });

  it("stays hidden when the viewport does not overflow", () => {
    render(<OverlayScrollbarHarness />);
    const viewport = screen.getByTestId("native-viewport");
    setOverflowMetrics(viewport, { clientHeight: 100, scrollHeight: 100 });

    fireEvent.scroll(viewport);
    expect(document.querySelector('[data-slot="overlay-scrollbar"]')).toBeNull();
  });

  it("drags the thumb to scroll the native viewport", () => {
    render(<OverlayScrollbarHarness />);
    const viewport = screen.getByTestId("native-viewport");
    setOverflowMetrics(viewport, { clientHeight: 100, scrollHeight: 400 });
    vi.useFakeTimers();

    fireEvent.scroll(viewport);
    const scrollbar = document.querySelector<HTMLElement>('[data-slot="overlay-scrollbar"]');
    expect(scrollbar).not.toBeNull();
    if (scrollbar === null) {
      return;
    }
    vi.spyOn(scrollbar, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 10, 100),
    );

    fireEvent.pointerDown(scrollbar, { button: 0, clientY: 20 });
    expect(scrollbar).toHaveAttribute("data-dragging", "true");
    expect(viewport.scrollTop).toBe(0);

    fireEvent.pointerMove(window, { clientY: 50 });
    expect(viewport.scrollTop).toBe(125);

    fireEvent.pointerMove(window, { clientY: 100 });
    expect(viewport.scrollTop).toBe(300);

    fireEvent.pointerUp(window);
    expect(scrollbar).toHaveAttribute("data-dragging", "false");
  });
});

describe("Select menus", () => {
  it("keeps the Radix select viewport and adds the overlay scrollbar", async () => {
    const user = userEvent.setup();
    render(<TestSelect />);

    await user.click(screen.getByRole("combobox", { name: "Test select" }));
    const listbox = await screen.findByRole("listbox");
    const viewport = listbox.querySelector<HTMLElement>("[data-radix-select-viewport]");
    expect(viewport).not.toBeNull();
    if (viewport === null) {
      return;
    }
    expect(viewport.style.overflowY).toBe("auto");

    setOverflowMetrics(viewport, { clientHeight: 100, scrollHeight: 400 });
    fireEvent.scroll(viewport);

    const scrollbar = document.querySelector<HTMLElement>('[data-slot="overlay-scrollbar"]');
    expect(scrollbar).not.toBeNull();
    expect(scrollbar?.parentElement).toBe(listbox);

    await user.click(screen.getByRole("option", { name: "Option 6" }));
    expect(screen.getByRole("combobox", { name: "Test select" })).toHaveTextContent("Option 6");
  });
});
