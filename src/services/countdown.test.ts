import { describe, expect, it } from "vitest";

import { getCountdown } from "@/services/countdown";

const NOW_MS = 1_000_000_000_000;
const NOW_SECONDS = NOW_MS / 1000;

describe("getCountdown", () => {
  it("reports availability for past and exact airing times", () => {
    expect(getCountdown(NOW_SECONDS - 60, NOW_MS)).toEqual({ kind: "available" });
    expect(getCountdown(NOW_SECONDS, NOW_MS)).toEqual({ kind: "available" });
  });

  it("reports less than a minute when under 60 seconds remain", () => {
    expect(getCountdown(NOW_SECONDS + 59, NOW_MS)).toEqual({ kind: "less-than-minute" });
  });

  it("splits remaining time into days, hours and minutes", () => {
    expect(getCountdown(NOW_SECONDS + 61, NOW_MS)).toEqual({
      kind: "remaining",
      days: 0,
      hours: 0,
      minutes: 1,
    });
    expect(getCountdown(NOW_SECONDS + 2 * 3600 + 59 * 60 + 10, NOW_MS)).toEqual({
      kind: "remaining",
      days: 0,
      hours: 2,
      minutes: 59,
    });
    expect(getCountdown(NOW_SECONDS + 3 * 86_400 + 5 * 3600 + 10, NOW_MS)).toEqual({
      kind: "remaining",
      days: 3,
      hours: 5,
      minutes: 0,
    });
  });
});
