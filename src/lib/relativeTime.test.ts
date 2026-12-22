import { afterEach, describe, expect, it } from "vitest";

import { setLanguage } from "@/i18n";
import { formatRelativeTime } from "@/lib/relativeTime";

describe("formatRelativeTime", () => {
  afterEach(() => {
    setLanguage("en-US");
  });

  it("formats recent times in the active language", () => {
    setLanguage("en-US");
    expect(formatRelativeTime(1_000, 1_060_000)).toBe("1 minute ago");

    setLanguage("pt-BR");
    expect(formatRelativeTime(1_000, 1_060_000)).toBe("há 1 minuto");
  });

  it("switches from days to months at a calendar-scale interval", () => {
    expect(formatRelativeTime(0, 30 * 86_400_000)).toBe("last month");
  });
});
