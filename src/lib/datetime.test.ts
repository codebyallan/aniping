import { describe, expect, it } from "vitest";

import { formatAiringDate } from "@/lib/datetime";

describe("formatAiringDate", () => {
  it("formats a Unix timestamp in seconds as a local date and time", () => {
    // 1_900_000_000 seconds is 2030-03-17 in UTC; the exact local rendering depends on ICU data.
    const formatted = formatAiringDate(1_900_000_000);
    expect(formatted).not.toContain("Invalid");
    expect(formatted.length).toBeGreaterThan(4);
    expect(formatted).toMatch(/\d{1,2}:\d{2}/);
    expect(formatted).toMatch(/17/);
  });
});
