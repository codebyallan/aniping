import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

import { setLanguage } from "@/i18n";

beforeEach(() => {
  setLanguage("en-US");
});

afterEach(() => {
  cleanup();
});

// jsdom does not implement Element.prototype.scrollBy; the carousels call it.
Object.defineProperty(Element.prototype, "scrollBy", {
  writable: true,
  configurable: true,
  value: () => undefined,
});

Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
  writable: true,
  configurable: true,
  value: () => undefined,
});

// Radix ScrollArea relies on ResizeObserver and pointer capture, which jsdom lacks.
class ResizeObserverMock implements ResizeObserver {
  observe(): void {
    // Resize notifications are not simulated in jsdom.
  }
  unobserve(): void {
    // No-op for the jsdom observer mock.
  }
  disconnect(): void {
    // No-op for the jsdom observer mock.
  }
}

Object.defineProperty(globalThis, "ResizeObserver", {
  writable: true,
  configurable: true,
  value: ResizeObserverMock,
});

Object.defineProperty(Element.prototype, "setPointerCapture", {
  writable: true,
  configurable: true,
  value: () => undefined,
});

Object.defineProperty(Element.prototype, "releasePointerCapture", {
  writable: true,
  configurable: true,
  value: () => undefined,
});

Object.defineProperty(Element.prototype, "hasPointerCapture", {
  writable: true,
  configurable: true,
  value: () => false,
});

// jsdom does not implement matchMedia; components use it for reduced motion.
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  })),
});
