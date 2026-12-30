import { describe, expect, it } from "vitest";

import { formatAiringDate, formatDayMonth, formatLocalTime, formatWeekRange } from "@/lib/datetime";

describe("formatAiringDate", () => {
  it("formats a Unix timestamp in seconds as a local date and time", () => {
    // 1_900_000_000 seconds is 2030-03-17 in UTC; the exact local rendering depends on ICU data.
    const formatted = formatAiringDate(1_900_000_000);
    expect(formatted).not.toContain("Invalid");
    expect(formatted.length).toBeGreaterThan(4);
    expect(formatted).toMatch(/\d{1,2}:\d{2}/);
    expect(formatted).toMatch(/17/);
  });

  it("formats local time, day/month, and cross-year week ranges", () => {
    const start = new Date(2026, 11, 28, 0, 0, 0, 0);
    const end = new Date(2027, 0, 3, 0, 0, 0, 0);
    const time = formatLocalTime(Math.floor(new Date(2026, 11, 30, 18, 30, 0, 0).getTime() / 1000));
    expect(time).toMatch(/\d{1,2}:\d{2}/);
    expect(formatDayMonth(start)).toMatch(/28/);
    const range = formatWeekRange(start, end);
    expect(range).toContain("2026");
    expect(range).toContain("2027");
  });
});
