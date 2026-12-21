import { describe, expect, it } from "vitest";

import { ui } from "@/i18n";
import { countdownValue } from "@/lib/countdown";

describe("countdownValue", () => {
  it("formats every countdown kind in pt-BR", () => {
    expect(countdownValue({ kind: "available" })).toBe(ui.anime.countdown.availableNow);
    expect(countdownValue({ kind: "less-than-minute" })).toBe(ui.anime.countdown.lessThanMinute);
    expect(countdownValue({ kind: "remaining", days: 2, hours: 3, minutes: 40 })).toBe(
      ui.anime.countdown.daysHours(2, 3),
    );
    expect(countdownValue({ kind: "remaining", days: 0, hours: 4, minutes: 5 })).toBe(
      ui.anime.countdown.hoursMinutes(4, 5),
    );
    expect(countdownValue({ kind: "remaining", days: 0, hours: 0, minutes: 7 })).toBe(
      ui.anime.countdown.minutes(7),
    );
  });
});
