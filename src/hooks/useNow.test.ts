import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useNow } from "@/hooks/useNow";

describe("useNow", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-21T18:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the current time and refreshes on the interval", () => {
    const start = Date.parse("2026-12-21T18:00:00.000Z");
    const { result } = renderHook(() => useNow(1000));
    expect(result.current).toBe(start);

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(result.current).toBe(start + 3000);
  });
});
