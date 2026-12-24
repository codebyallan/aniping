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
    expect(ui.favorites.add).toBe("Adicionar aos favoritos");
    expect(ui.favorites.remove).toBe("Remover dos favoritos");
    expect(document.documentElement.lang).toBe("pt-BR");
  });

  it("exposes favorite and notification labels in English", () => {
    setLanguage("en-US");

    expect(ui.favorites.add).toBe("Add to favorites");
    expect(ui.favorites.remove).toBe("Remove from favorites");
    expect(ui.details.muteNotificationsLabel).toBe("Mute notifications");
    expect(ui.settings.notifications.notifyOnlyFavoritesLabel).toBe("Notify only favorites");
  });
});
