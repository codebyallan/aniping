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

function setOverflow(track: HTMLElement, scrollLeft = 0, scrollWidth = 1000, clientWidth = 400) {
  Object.defineProperty(track, "scrollWidth", { value: scrollWidth, configurable: true });
  Object.defineProperty(track, "clientWidth", { value: clientWidth, configurable: true });
  Object.defineProperty(track, "scrollLeft", { value: scrollLeft, writable: true, configurable: true });
  fireEvent.scroll(track);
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

  it("updates arrow state on scroll and scrolls by a page with buttons", () => {
    const scrollBySpy = vi.spyOn(Element.prototype, "scrollBy");
    renderCarousel();
    act(() => {
      vi.advanceTimersByTime(1);
    });

    const list = screen.getByRole("list", { name: "Lista de episódios" });
    const prev = screen.getByRole("button", { name: "Anterior" });
    const next = screen.getByRole("button", { name: "Próximo" });

    // jsdom has no layout: report overflow and dispatch the scroll event the browser would send.
    setOverflow(list, 0);
    expect(prev).toBeDisabled();
    expect(next).toBeEnabled();

    fireEvent.click(next);
    expect(scrollBySpy).toHaveBeenLastCalledWith({ left: 340, behavior: "smooth" });

    setOverflow(list, 600);
    expect(prev).toBeEnabled();
    expect(next).toBeDisabled();

    fireEvent.click(prev);
    expect(scrollBySpy).toHaveBeenLastCalledWith({ left: -340, behavior: "smooth" });
  });

  it("supports arrow keys on the focused track", () => {
    const scrollBySpy = vi.spyOn(Element.prototype, "scrollBy");
    renderCarousel();
    act(() => {
      vi.advanceTimersByTime(1);
    });

    const list = screen.getByRole("list", { name: "Lista de episódios" });
    setOverflow(list, 0);

    fireEvent.keyDown(list, { key: "ArrowRight" });
    expect(scrollBySpy).toHaveBeenLastCalledWith({ left: 340, behavior: "smooth" });

    fireEvent.keyDown(list, { key: "ArrowLeft" });
    expect(scrollBySpy).toHaveBeenLastCalledWith({ left: -340, behavior: "smooth" });

    fireEvent.keyDown(list, { key: "Enter" });
    expect(scrollBySpy).toHaveBeenCalledTimes(2);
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
    const scrollBySpy = vi.spyOn(Element.prototype, "scrollBy");
    renderCarousel();
    act(() => {
      vi.advanceTimersByTime(1);
    });

    const list = screen.getByRole("list", { name: "Lista de episódios" });
    setOverflow(list, 0);
    fireEvent.click(screen.getByRole("button", { name: "Próximo" }));
    expect(scrollBySpy).toHaveBeenLastCalledWith({ left: 340, behavior: "auto" });
  });

  it("uses vertical wheel movement only while the row can scroll", () => {
    renderCarousel();
    act(() => {
      vi.advanceTimersByTime(1);
    });

    const list = screen.getByRole("list", { name: "Lista de episódios" });
    setOverflow(list, 0);

    const scrollRight = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 120 });
    act(() => {
      list.dispatchEvent(scrollRight);
    });
    expect(list.scrollLeft).toBe(120);
    expect(scrollRight.defaultPrevented).toBe(true);

    setOverflow(list, 600);
    const beyondRightEdge = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 120 });
    act(() => {
      list.dispatchEvent(beyondRightEdge);
    });
    expect(list.scrollLeft).toBe(600);
    expect(beyondRightEdge.defaultPrevented).toBe(false);

    setOverflow(list, 0);
    const beyondLeftEdge = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -120 });
    act(() => {
      list.dispatchEvent(beyondLeftEdge);
    });
    expect(list.scrollLeft).toBe(0);
    expect(beyondLeftEdge.defaultPrevented).toBe(false);

    setOverflow(list, 0, 400, 400);
    const noOverflow = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 120 });
    act(() => {
      list.dispatchEvent(noOverflow);
    });
    expect(list.scrollLeft).toBe(0);
    expect(noOverflow.defaultPrevented).toBe(false);
  });

  it("does not intercept horizontal, modified, or trackpad gestures", () => {
    renderCarousel();
    act(() => {
      vi.advanceTimersByTime(1);
    });

    const list = screen.getByRole("list", { name: "Lista de episódios" });
    setOverflow(list, 0);
    const gestures = [
      new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX: 20, deltaY: 100 }),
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
