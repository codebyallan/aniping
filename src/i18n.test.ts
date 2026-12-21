import { afterEach, describe, expect, it } from "vitest";

import { getLocale, setLanguage, ui } from "@/i18n";

describe("localization", () => {
  afterEach(() => {
    setLanguage("en-US");
  });

  it("defaults to English and updates the document language", () => {
    setLanguage("en-US");

    expect(getLocale()).toBe("en-US");
    expect(ui.nav.home).toBe("Home");
    expect(document.documentElement.lang).toBe("en-US");
  });

  it("switches UI strings and date locale to Brazilian Portuguese", () => {
    setLanguage("pt-BR");

    expect(getLocale()).toBe("pt-BR");
    expect(ui.nav.home).toBe("Início");
    expect(document.documentElement.lang).toBe("pt-BR");
  });
});
