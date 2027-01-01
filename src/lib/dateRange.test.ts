import { describe, expect, it } from "vitest";

import { isValidDateRange, isWithinDateRange } from "@/lib/dateRange";

describe("date range filtering", () => {
  it("includes the full local calendar day at both endpoints", () => {
    const day = new Date(2024, 0, 15);
    const beforeMidnight = Math.floor(new Date(2024, 0, 14, 23, 59, 59).getTime() / 1000);
    const start = Math.floor(day.getTime() / 1000);
    const end = Math.floor(new Date(2024, 0, 16).getTime() / 1000) - 1;
    const range = { from: "2024-01-15", to: "2024-01-15" };

    expect(isWithinDateRange(start, range)).toBe(true);
    expect(isWithinDateRange(end, range)).toBe(true);
    expect(isWithinDateRange(beforeMidnight, range)).toBe(false);
  });

  it("rejects a reversed range and allows open-ended ranges", () => {
    expect(isValidDateRange({ from: "2024-02-01", to: "2024-01-01" })).toBe(false);
    expect(isWithinDateRange(1_700_000_000, { from: "", to: "2024-01-01" })).toBe(true);
  });
});
