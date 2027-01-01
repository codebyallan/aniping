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
    expect(ui.nav.following).toBe("Following");
    expect(ui.following.seasonCount(3)).toBe("3 seasons");
    expect(document.documentElement.lang).toBe("en-US");
  });

  it("switches UI strings and date locale to Brazilian Portuguese", () => {
    setLanguage("pt-BR");

    expect(getLocale()).toBe("pt-BR");
    expect(ui.nav.home).toBe("Início");
    expect(ui.nav.following).toBe("Acompanhando");
    expect(ui.following.completedCount(2, 3)).toBe("2 de 3 concluídos");
    expect(ui.favorites.add).toBe("Adicionar aos favoritos");
    expect(ui.favorites.remove).toBe("Remover dos favoritos");
    expect(document.documentElement.lang).toBe("pt-BR");
  });

  it("exposes updater labels and formats the runtime sidebar version", () => {
    setLanguage("en-US");
    expect(ui.nav.updates).toBe("Updates");
    expect(ui.sidebar.footer("0.2.1")).toBe("Desktop • v0.2.1");
    expect(ui.sidebar.footer(null)).toBe("Desktop");
    expect(ui.updates.availableTitle("0.2.2")).toBe("AniPing 0.2.2 is available");
    expect(ui.updates.errors.permissionDenied).toContain("not writable");

    setLanguage("pt-BR");
    expect(ui.nav.updates).toBe("Atualizações");
    expect(ui.sidebar.footer("0.2.1")).toBe("Desktop • v0.2.1");
    expect(ui.updates.availableTitle("0.2.2")).toBe("O AniPing 0.2.2 está disponível");
    expect(ui.updates.errors.permissionDenied).toContain("não permite escrita");
  });

  it("exposes favorite and notification labels in English", () => {
    setLanguage("en-US");

    expect(ui.favorites.add).toBe("Add to favorites");
    expect(ui.favorites.remove).toBe("Remove from favorites");
    expect(ui.details.muteNotificationsLabel).toBe("Mute notifications");
    expect(ui.settings.notifications.notifyOnlyFavoritesLabel).toBe("Notify only favorites");
  });

  it("pluralizes watched-progress and pending labels in both languages", () => {
    setLanguage("en-US");
    expect(ui.anime.toWatch(1)).toBe("1 to watch");
    expect(ui.anime.toWatch(3)).toBe("3 to watch");
    expect(ui.details.watchedOf(1, 12)).toBe("Watched 1 of 12");
    expect(ui.details.watchedOf(3, 12)).toBe("Watched 3 of 12");
    expect(ui.details.watchedUnknownTotal(1)).toBe("Watched 1 episode");
    expect(ui.details.watchedUnknownTotal(3)).toBe("Watched 3 episodes");
    expect(ui.details.markEpisodeWatched(4)).toBe("Mark episode 4 as watched");
    expect(ui.details.openManualLinkNamed("Animesonline")).toBe("Open in Animesonline");

    setLanguage("pt-BR");
    expect(ui.anime.toWatch(1)).toBe("1 para assistir");
    expect(ui.anime.toWatch(3)).toBe("3 para assistir");
    expect(ui.details.watchedOf(1, 12)).toBe("Assistido 1 de 12");
    expect(ui.details.watchedOf(3, 12)).toBe("Assistidos 3 de 12");
    expect(ui.details.watchedUnknownTotal(1)).toBe("1 episódio assistido");
    expect(ui.details.watchedUnknownTotal(3)).toBe("3 episódios assistidos");
    expect(ui.details.markEpisodeWatched(4)).toBe("Marcar episódio 4 como assistido");
    expect(ui.details.openManualLinkNamed("Animesonline")).toBe("Abrir em Animesonline");
  });

  it("exposes discover and dismissed recommendation strings in both languages", () => {
    setLanguage("en-US");
    expect(ui.nav.discover).toBe("Discover");
    expect(ui.discover.reason("One Piece", 0)).toBe("Because you follow One Piece");
    expect(ui.discover.reason("One Piece", 2)).toBe("Because you follow One Piece and 2 more");
    expect(ui.discover.followedToast("Frieren")).toBe("Following Frieren.");
    expect(ui.settings.dismissed.title).toBe("Dismissed recommendations");

    setLanguage("pt-BR");
    expect(ui.nav.discover).toBe("Descobrir");
    expect(ui.discover.reason("One Piece", 0)).toBe("Porque você acompanha One Piece");
    expect(ui.discover.reason("One Piece", 2)).toBe("Porque você acompanha One Piece e mais 2");
    expect(ui.discover.followedToast("Frieren")).toBe("Acompanhando Frieren.");
    expect(ui.settings.dismissed.title).toBe("Recomendações dispensadas");
  });

  it("exposes discover tabs and seasonal strings in both languages", () => {
    setLanguage("en-US");
    expect(ui.discover.tabs.forYou).toBe("For you");
    expect(ui.discover.tabs.thisSeason).toBe("This season");
    expect(ui.discover.season.seasonLabel("WINTER", 2027)).toBe("Winter 2027");
    expect(ui.discover.season.seasonLabel("FALL", 2026)).toBe("Fall 2026");
    expect(ui.discover.season.sort.POPULARITY_DESC).toBe("Popularity");
    expect(ui.discover.season.sort.SCORE_DESC).toBe("Score");
    expect(ui.discover.season.sort.NEXT_EPISODE).toBe("Next episode");
    expect(ui.discover.season.resultsCount(1)).toBe("1 title loaded");
    expect(ui.discover.season.resultsCount(3)).toBe("3 titles loaded");

    setLanguage("pt-BR");
    expect(ui.discover.tabs.forYou).toBe("Para você");
    expect(ui.discover.tabs.thisSeason).toBe("Esta temporada");
    expect(ui.discover.season.seasonLabel("WINTER", 2027)).toBe("Inverno 2027");
    expect(ui.discover.season.seasonLabel("FALL", 2026)).toBe("Outono 2026");
    expect(ui.discover.season.sort.POPULARITY_DESC).toBe("Popularidade");
    expect(ui.discover.season.sort.SCORE_DESC).toBe("Nota");
    expect(ui.discover.season.sort.NEXT_EPISODE).toBe("Próximo episódio");
    expect(ui.discover.season.resultsCount(1)).toBe("1 título carregado");
    expect(ui.discover.season.resultsCount(3)).toBe("3 títulos carregados");
  });

  it("exposes quick search strings in both languages", () => {
    setLanguage("en-US");
    expect(ui.sidebar.quickSearch).toBe("Quick search");
    expect(ui.quickSearch.groups.followed).toBe("Following");
    expect(ui.quickSearch.groups.anilist).toBe("AniList");
    expect(ui.quickSearch.groups.actions).toBe("Actions");
    expect(ui.quickSearch.actions.checkNow).toBe("Check now");
    expect(ui.quickSearch.states.minChars(3)).toContain("3");

    setLanguage("pt-BR");
    expect(ui.sidebar.quickSearch).toBe("Busca rápida");
    expect(ui.quickSearch.groups.followed).toBe("Acompanhando");
    expect(ui.quickSearch.groups.anilist).toBe("AniList");
    expect(ui.quickSearch.groups.actions).toBe("Ações");
    expect(ui.quickSearch.actions.checkNow).toBe("Verificar agora");
    expect(ui.quickSearch.states.minChars(3)).toContain("3");
  });

  it("exposes schedule strings and delay notes in both languages", () => {
    setLanguage("en-US");
    expect(ui.nav.schedule).toBe("Schedule");
    expect(ui.pages.schedule.title).toBe("Schedule");
    expect(ui.schedule.todayButton).toBe("Today");
    expect(ui.schedule.delayBadge(60)).toBe("+1h alert");
    expect(ui.schedule.delayBadge(1440)).toBe("+1d alert");

    setLanguage("pt-BR");
    expect(ui.nav.schedule).toBe("Agenda");
    expect(ui.pages.schedule.title).toBe("Agenda");
    expect(ui.schedule.todayButton).toBe("Hoje");
    expect(ui.schedule.delayBadge(60)).toBe("+1h aviso");
    expect(ui.schedule.delayBadge(1440)).toBe("+1d aviso");
  });
});
