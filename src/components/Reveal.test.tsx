import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EnterReveal, ScrollReveal, ScrollRevealItem, ScrollRevealScope } from "@/components/Reveal";

class FakeIntersectionObserver implements IntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];

  readonly root: Element | Document | null;
  readonly rootMargin = "";
  readonly scrollMargin = "";
  readonly thresholds: readonly number[];
  private readonly callback: IntersectionObserverCallback;
  private readonly observed: Element[] = [];
  disconnected = false;

  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.callback = callback;
    this.root = options?.root ?? null;
    const threshold = options?.threshold;
    this.thresholds =
      threshold === undefined ? [0] : Array.isArray(threshold) ? threshold : [threshold];
    FakeIntersectionObserver.instances.push(this);
  }

  observe(target: Element): void {
    this.observed.push(target);
  }

  unobserve(): void {
    // Not needed by these tests.
  }

  disconnect(): void {
    this.disconnected = true;
  }

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  trigger(isIntersecting: boolean): void {
    const target = this.observed[0] ?? document.body;
    this.callback(
      [{ isIntersecting, target } as IntersectionObserverEntry],
      this,
    );
  }
}

function installFakeObserver(): void {
  FakeIntersectionObserver.instances = [];
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
}

function stubReducedMotion(matches: boolean): void {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string): MediaQueryList => ({
      matches: matches && query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    }),
  );
}

describe("Reveal components", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reveals a section once when it enters the app scroll container", async () => {
    installFakeObserver();
    render(
      <ScrollRevealScope>
        <ScrollReveal index={0}>
          <p>Scroll section</p>
        </ScrollReveal>
      </ScrollRevealScope>,
    );

    const wrapper = document.querySelector("[data-scroll-reveal]");
    expect(wrapper).toHaveAttribute("data-scroll-reveal", "hidden");
    expect(FakeIntersectionObserver.instances).toHaveLength(1);
    const observer = FakeIntersectionObserver.instances[0];
    expect(observer?.root).toBe(screen.getByRole("main"));

    act(() => {
      observer?.trigger(true);
    });

    await waitFor(() => {
      expect(wrapper).toHaveAttribute("data-scroll-reveal", "visible");
    });
    expect(observer?.disconnected).toBe(true);
    expect(screen.getByText("Scroll section")).toBeInTheDocument();
  });

  it("reveals list items while keeping list semantics", async () => {
    installFakeObserver();
    render(
      <ul aria-label="Settings list">
        <ScrollRevealItem index={2}>
          <span>Item content</span>
        </ScrollRevealItem>
      </ul>,
    );

    const item = document.querySelector("[data-scroll-reveal]");
    expect(item?.tagName).toBe("LI");
    act(() => {
      FakeIntersectionObserver.instances[0]?.trigger(true);
    });
    await waitFor(() => {
      expect(item).toHaveAttribute("data-scroll-reveal", "visible");
    });
    expect(screen.getByText("Item content")).toBeInTheDocument();
  });

  it("shows content immediately when IntersectionObserver is unavailable", () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    render(
      <ScrollReveal>
        <p>Fallback content</p>
      </ScrollReveal>,
    );

    expect(screen.getByText("Fallback content")).toBeVisible();
    expect(document.querySelector("[data-scroll-reveal]")).toHaveAttribute("data-scroll-reveal", "visible");
  });

  it("shows content if IntersectionObserver fails to initialize", async () => {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor() {
          throw new Error("observer failed");
        }
      },
    );
    render(
      <ScrollReveal>
        <p>Recovered content</p>
      </ScrollReveal>,
    );

    await waitFor(() => {
      expect(document.querySelector("[data-scroll-reveal]")).toHaveAttribute("data-scroll-reveal", "visible");
    });
    expect(screen.getByText("Recovered content")).toBeInTheDocument();
  });

  it("removes movement and stagger when reduced motion is enabled", () => {
    installFakeObserver();
    stubReducedMotion(true);
    render(
      <ScrollReveal index={5}>
        <p>Reduced motion content</p>
      </ScrollReveal>,
    );

    const wrapper = document.querySelector("[data-scroll-reveal]");
    expect(wrapper).toHaveAttribute("data-scroll-reveal", "visible");
    expect(FakeIntersectionObserver.instances).toHaveLength(0);
    expect(screen.getByText("Reduced motion content")).toBeVisible();
    expect(wrapper).not.toHaveStyle({ transform: "translateY(12px)" });
  });

  it("shows staggered enter content immediately with reduced motion", () => {
    stubReducedMotion(true);
    render(
      <EnterReveal index={4}>
        <p>Search result</p>
      </EnterReveal>,
    );

    expect(screen.getByText("Search result")).toBeVisible();
    expect(document.querySelector("[data-enter-reveal]")).not.toHaveStyle({
      transform: "translateY(12px)",
    });
  });
});
