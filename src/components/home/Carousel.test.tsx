import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Carousel } from "@/components/home/Carousel";

function renderCarousel(itemCount = 3, onCardClick = vi.fn()) {
  return render(
    <Carousel
      title="Próximos episódios"
      subtitle="Em ordem de exibição"
      countLabel="3 episódios agendados"
      ariaLabel="Lista de episódios"
      prevLabel="Anterior"
      nextLabel="Próximo"
      itemCount={itemCount}
      empty={<p>Nada por aqui</p>}
    >
      {Array.from({ length: itemCount }, (_value, index) => (
        <li key={index} className="snap-start">
          <button type="button" onClick={onCardClick}>
            Cartão {index + 1}
          </button>
        </li>
      ))}
    </Carousel>
  );
}

function renderWheelCarousel() {
  return render(
    <Carousel
      title="Up next"
      subtitle="More episodes"
      countLabel="3 episodes"
      ariaLabel="Up next list"
      prevLabel="Previous"
      nextLabel="Next"
      itemCount={3}
      wheelScroll
    >
      {[1, 2, 3].map((item) => (
        <li key={item} className="snap-start">{`Card ${String(item)}`}</li>
      ))}
    </Carousel>,
  );
}

function setOverflow(track: HTMLElement, scrollLeft = 0, scrollWidth = 1000, clientWidth = 400) {
  Object.defineProperty(track, "scrollWidth", { value: scrollWidth, configurable: true });
  Object.defineProperty(track, "clientWidth", { value: clientWidth, configurable: true });
  Object.defineProperty(track, "scrollLeft", { value: scrollLeft, writable: true, configurable: true });
  fireEvent.scroll(track);
}

function setCardGeometry(
  track: HTMLElement,
  cardStarts: number[],
  options: { scrollLeft?: number; scrollWidth?: number; clientWidth?: number; paddingLeft?: number } = {},
) {
  const { scrollLeft = 0, scrollWidth = 1200, clientWidth = 400, paddingLeft = 4 } = options;
  track.style.paddingLeft = `${paddingLeft}px`;
  Object.defineProperty(track, "scrollWidth", { value: scrollWidth, configurable: true });
  Object.defineProperty(track, "clientWidth", { value: clientWidth, configurable: true });
  Object.defineProperty(track, "scrollLeft", { value: scrollLeft, writable: true, configurable: true });
  vi.spyOn(track, "getBoundingClientRect").mockImplementation(() => new DOMRect(0, 0, clientWidth, 200));

  const items = Array.from(track.children) as HTMLElement[];
  items.forEach((item, index) => {
    const start = cardStarts[index] ?? 0;
    vi.spyOn(item, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(start + paddingLeft - track.scrollLeft, 0, 180, 200),
    );
  });

  fireEvent.scroll(track);
}

function mockRafQueue() {
  let nextId = 1;
  let now = 0;
  const callbacks = new Map<number, FrameRequestCallback>();

  const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
    const id = nextId++;
    callbacks.set(id, cb);
    return id;
  });
  const cancelSpy = vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
    callbacks.delete(id);
  });

  const flushFrame = (deltaMs: number) => {
    now += deltaMs;
    const pending = Array.from(callbacks.entries());
    callbacks.clear();
    act(() => {
      for (const [, cb] of pending) {
        cb(now);
      }
    });
  };

  return { rafSpy, cancelSpy, flushFrame, pendingCount: () => callbacks.size };
}

describe("Carousel", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    window.matchMedia = vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    }));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("renders the heading, count and slides", () => {
    renderCarousel();
    act(() => {
      vi.advanceTimersByTime(1);
    });

    expect(screen.getByRole("heading", { level: 2, name: "Próximos episódios" })).toBeInTheDocument();
    expect(screen.getByText("3 episódios agendados")).toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Lista de episódios" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual(["Cartão 1", "Cartão 2", "Cartão 3"]);
  });

  it("renders the empty node and disables the arrows when there are no items", () => {
    renderCarousel(0);
    act(() => {
      vi.advanceTimersByTime(1);
    });

    expect(screen.getByText("Nada por aqui")).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Anterior" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Próximo" })).toBeDisabled();
  });

  it("updates arrow state on scroll and smoothly scrolls to exact card boundaries", () => {
    const raf = mockRafQueue();
    renderCarousel(6);
    act(() => {
      vi.advanceTimersByTime(1);
    });

    const list = screen.getByRole("list", { name: "Lista de episódios" });
    const prev = screen.getByRole("button", { name: "Anterior" });
    const next = screen.getByRole("button", { name: "Próximo" });

    expect(list).toHaveClass("snap-x", "snap-mandatory", "scroll-px-1");

    // 400px track * 0.85 = 340px ideal step -> snaps forward to card 2 at 192px (not past 340px to 384px).
    setCardGeometry(list, [0, 192, 384, 576, 768, 960], {
      scrollLeft: 0,
      scrollWidth: 1140,
      clientWidth: 400,
    });
    expect(prev).toBeDisabled();
    expect(next).toBeEnabled();

    fireEvent.click(next);
    expect(list.style.scrollSnapType).toBe("none");
    raf.flushFrame(0);
    raf.flushFrame(110);
    expect(list.scrollLeft).toBeGreaterThan(0);
    expect(list.scrollLeft).toBeLessThan(192);
    expect(list.style.scrollSnapType).toBe("none");
    raf.flushFrame(120);
    expect(list.scrollLeft).toBe(192);
    expect(list.style.scrollSnapType).toBe("");
    expect(raf.pendingCount()).toBe(0);

    // At the end (maxScroll = 740), Prev steps back to the furthest card boundary >= 740 - 340 = 400 -> 576.
    setCardGeometry(list, [0, 192, 384, 576, 768, 960], {
      scrollLeft: 740,
      scrollWidth: 1140,
      clientWidth: 400,
    });
    expect(prev).toBeEnabled();
    expect(next).toBeDisabled();

    fireEvent.click(prev);
    expect(list.style.scrollSnapType).toBe("none");
    raf.flushFrame(0);
    raf.flushFrame(240);
    expect(list.scrollLeft).toBe(576);
    expect(list.style.scrollSnapType).toBe("");
  });

  it("supports arrow keys on the focused track and advances from pending target on rapid presses", () => {
    const raf = mockRafQueue();
    renderCarousel(6);
    act(() => {
      vi.advanceTimersByTime(1);
    });

    const list = screen.getByRole("list", { name: "Lista de episódios" });
    setCardGeometry(list, [0, 192, 384, 576, 768, 960], {
      scrollLeft: 0,
      scrollWidth: 1140,
      clientWidth: 400,
    });

    fireEvent.keyDown(list, { key: "ArrowRight" });
    raf.flushFrame(0);
    raf.flushFrame(50);
    // Second press mid-animation targets the next boundary from 192 -> 384.
    fireEvent.keyDown(list, { key: "ArrowRight" });
    expect(raf.cancelSpy).toHaveBeenCalled();
    raf.flushFrame(0);
    raf.flushFrame(300);
    expect(list.scrollLeft).toBe(384);
    expect(list.style.scrollSnapType).toBe("");

    fireEvent.keyDown(list, { key: "ArrowLeft" });
    raf.flushFrame(0);
    raf.flushFrame(300);
    expect(list.scrollLeft).toBe(192);

    const callsAfterArrows = raf.rafSpy.mock.calls.length;
    fireEvent.keyDown(list, { key: "Enter" });
    expect(raf.rafSpy).toHaveBeenCalledTimes(callsAfterArrows);
  });

  it("falls back to the 85% page step when layout geometry is unavailable", () => {
    const raf = mockRafQueue();
    renderCarousel();
    act(() => {
      vi.advanceTimersByTime(1);
    });

    const list = screen.getByRole("list", { name: "Lista de episódios" });
    setOverflow(list, 0);

    fireEvent.click(screen.getByRole("button", { name: "Próximo" }));
    raf.flushFrame(0);
    raf.flushFrame(300);
    expect(list.scrollLeft).toBe(340);
  });

  it("uses instant scrolling when reduced motion is requested", () => {
    window.matchMedia = vi.fn((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    }));
    const raf = mockRafQueue();
    renderCarousel(6);
    act(() => {
      vi.advanceTimersByTime(1);
    });

    const list = screen.getByRole("list", { name: "Lista de episódios" });
    setCardGeometry(list, [0, 192, 384, 576, 768, 960], {
      scrollLeft: 0,
      scrollWidth: 1140,
      clientWidth: 400,
    });
    fireEvent.click(screen.getByRole("button", { name: "Próximo" }));
    expect(raf.rafSpy).not.toHaveBeenCalled();
    expect(list.scrollLeft).toBe(192);
    expect(list.style.scrollSnapType).toBe("");
  });

  it("cancels an active scroll animation on wheel, mouse down and unmount", () => {
    const raf = mockRafQueue();
    const { unmount } = renderCarousel(6);
    act(() => {
      vi.advanceTimersByTime(1);
    });

    const list = screen.getByRole("list", { name: "Lista de episódios" });
    setCardGeometry(list, [0, 192, 384, 576, 768, 960], {
      scrollLeft: 0,
      scrollWidth: 1140,
      clientWidth: 400,
    });

    fireEvent.click(screen.getByRole("button", { name: "Próximo" }));
    expect(list.style.scrollSnapType).toBe("none");
    expect(raf.pendingCount()).toBe(1);

    const wheel = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 80 });
    act(() => {
      list.dispatchEvent(wheel);
    });
    expect(wheel.defaultPrevented).toBe(false);
    expect(list.style.scrollSnapType).toBe("");
    expect(raf.pendingCount()).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: "Próximo" }));
    expect(raf.pendingCount()).toBe(1);
    fireEvent.mouseDown(list, { button: 0, clientX: 100 });
    fireEvent.mouseUp(window);
    expect(list.style.scrollSnapType).toBe("");
    expect(raf.pendingCount()).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: "Próximo" }));
    expect(raf.pendingCount()).toBe(1);
    unmount();
    expect(raf.pendingCount()).toBe(0);
  });

  it("leaves vertical wheel and native horizontal gestures to the browser", () => {
    renderCarousel();
    act(() => {
      vi.advanceTimersByTime(1);
    });

    const list = screen.getByRole("list", { name: "Lista de episódios" });
    setOverflow(list, 0);
    const gestures = [
      new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 100 }),
      new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX: 100, deltaY: 20 }),
      new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true, deltaY: 100 }),
      new WheelEvent("wheel", { bubbles: true, cancelable: true, shiftKey: true, deltaY: 100 }),
    ];

    for (const gesture of gestures) {
      act(() => {
        list.dispatchEvent(gesture);
      });
      expect(gesture.defaultPrevented).toBe(false);
    }
    expect(list.scrollLeft).toBe(0);
  });

  it("maps vertical mouse-wheel movement to horizontal scrolling when enabled", () => {
    renderWheelCarousel();
    act(() => {
      vi.advanceTimersByTime(1);
    });

    const list = screen.getByRole("list", { name: "Up next list" });
    setOverflow(list, 0);

    const verticalWheel = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 100 });
    act(() => {
      list.dispatchEvent(verticalWheel);
    });

    expect(list.scrollLeft).toBe(100);
    expect(verticalWheel.defaultPrevented).toBe(true);

    const horizontalWheel = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX: 80 });
    act(() => {
      list.dispatchEvent(horizontalWheel);
    });
    expect(horizontalWheel.defaultPrevented).toBe(false);
    expect(list.scrollLeft).toBe(100);
  });

  it("suppresses card activation after a drag but preserves clicks below the threshold", () => {
    const onCardClick = vi.fn();
    renderCarousel(3, onCardClick);
    act(() => {
      vi.advanceTimersByTime(1);
    });

    const list = screen.getByRole("list", { name: "Lista de episódios" });
    const card = within(list).getByRole("button", { name: "Cartão 1" });
    setOverflow(list, 0);

    fireEvent.mouseDown(card, { button: 0, clientX: 100 });
    fireEvent.mouseMove(window, { clientX: 90 });
    fireEvent.mouseUp(window);
    fireEvent.click(card);
    expect(list.scrollLeft).toBe(10);
    expect(onCardClick).not.toHaveBeenCalled();

    fireEvent.mouseDown(card, { button: 0, clientX: 100 });
    fireEvent.mouseMove(window, { clientX: 98 });
    fireEvent.mouseUp(window);
    fireEvent.click(card);
    expect(onCardClick).toHaveBeenCalledOnce();
  });
});
