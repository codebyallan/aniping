import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  BackupError,
  MAX_BACKUP_BYTES,
  backupSettings,
  exportBackup,
  importBackup,
  openBackupDirectory,
  parseBackupText,
  readBackupFile,
  type Backup,
} from "@/services/backup";
import { makeAnime } from "@/test/fixtures";
import { DEFAULT_SETTINGS, OTHER_PLATFORMS } from "@/types/settings";

const invokeMock = vi.hoisted(() =>
  vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>(),
);

vi.mock("@tauri-apps/api/core", () => ({
  invoke: invokeMock,
}));

function makeBackup(): Backup {
  return {
    app: "aniping",
    version: 14,
    exportedAt: "2026-12-21T18:00:00Z",
    anime: [
      {
        ...makeAnime(),
        platformLinks: [
          {
            site: "Crunchyroll",
            url: "https://www.crunchyroll.com/series/example",
            language: "English",
          },
        ],
        isFollowing: true,
        isFavorite: false,
        notificationsMuted: false,
      },
    ],
    notifications: [
      {
        animeId: 21,
        episodeNumber: 1181,
        notifiedAt: 1_700_000_000,
        delivered: 1,
        deliveryStatus: "delivered",
        isRead: false,
        isHidden: false,
      },
    ],
    seriesGroups: [],
    dismissedRecommendations: [
      {
        animeId: 154587,
        titleRomaji: "Sousou no Frieren",
        titleEnglish: "Frieren: Beyond Journey's End",
        dismissedAt: 1_700_000_200,
      },
    ],
    settings: {
      language: "en-US",
      notifications_enabled: true,
      notify_only_favorites: false,
      notification_delay_minutes: 0,
      check_interval_minutes: 60,
      preferred_platforms: ["Crunchyroll", "Netflix", OTHER_PLATFORMS],
      start_with_system: false,
      auto_update: false,
    },
  };
}

describe("backup validation", () => {
  it("parses a valid backup and maps its settings", () => {
    const backup = parseBackupText(JSON.stringify(makeBackup()));

    expect(backup.app).toBe("aniping");
    expect(backup.anime).toHaveLength(1);
    expect(backupSettings(backup)).toEqual(DEFAULT_SETTINGS);
  });

  it("rejects files above the size limit before parsing", async () => {
    const text = "x".repeat(MAX_BACKUP_BYTES + 1);
    let caught: unknown;
    try {
      parseBackupText(text);
    } catch (cause: unknown) {
      caught = cause;
    }
    expect(caught).toBeInstanceOf(BackupError);
    expect(caught).toMatchObject({ code: "tooLarge" });

    const hugeFile = new File(["{}"], "huge.json", { type: "application/json" });
    Object.defineProperty(hugeFile, "size", { value: MAX_BACKUP_BYTES + 1 });
    await expect(readBackupFile(hugeFile)).rejects.toMatchObject({ code: "tooLarge" });
  });

  it("rejects malformed JSON", () => {
    expect(() => parseBackupText("{not-json")).toThrow(BackupError);
    try {
      parseBackupText("{not-json");
    } catch (cause: unknown) {
      expect(cause).toMatchObject({ code: "invalidJson" });
    }
  });

  it("accepts legacy versions 1 through 13 and current version 14 backups", () => {
    expect(() => parseBackupText(JSON.stringify({ ...makeBackup(), app: "other" }))).toThrow(
      BackupError,
    );
    const legacy = { ...makeBackup(), app: "animetrack", version: 1 } as const;
    expect(parseBackupText(JSON.stringify(legacy)).version).toBe(1);
    expect(parseBackupText(JSON.stringify({ ...makeBackup(), app: "animetrack", version: 2 })).app).toBe(
      "animetrack",
    );
    expect(parseBackupText(JSON.stringify({ ...makeBackup(), version: 3 })).version).toBe(3);
    expect(parseBackupText(JSON.stringify({ ...makeBackup(), version: 4 })).version).toBe(4);
    expect(parseBackupText(JSON.stringify({ ...makeBackup(), version: 5 })).version).toBe(5);
    expect(parseBackupText(JSON.stringify({ ...makeBackup(), version: 6 })).version).toBe(6);
    expect(parseBackupText(JSON.stringify({ ...makeBackup(), version: 7 })).version).toBe(7);
    expect(parseBackupText(JSON.stringify({ ...makeBackup(), version: 8 })).version).toBe(8);
    expect(parseBackupText(JSON.stringify({ ...makeBackup(), version: 9 })).version).toBe(9);
    expect(parseBackupText(JSON.stringify({ ...makeBackup(), version: 10 })).version).toBe(10);
    expect(parseBackupText(JSON.stringify({ ...makeBackup(), version: 11 })).version).toBe(11);
    expect(parseBackupText(JSON.stringify({ ...makeBackup(), version: 12 })).version).toBe(12);
    expect(parseBackupText(JSON.stringify({ ...makeBackup(), version: 13 })).version).toBe(13);
    expect(parseBackupText(JSON.stringify({ ...makeBackup(), version: 14 })).version).toBe(14);
    expect(() => parseBackupText(JSON.stringify({ ...makeBackup(), version: 15 }))).toThrow(
      BackupError,
    );
  });

  it("preserves validated series groups and defaults them in legacy backups", () => {
    const current = makeBackup();
    current.seriesGroups = [
      {
        id: "manual:21",
        name: "One Piece",
        groupingMode: "manual",
        animeIds: [21],
      },
    ];
    expect(parseBackupText(JSON.stringify(current)).seriesGroups).toEqual(current.seriesGroups);

    const { seriesGroups: _seriesGroups, ...legacy } = {
      ...makeBackup(),
      version: 13 as const,
    };
    expect(parseBackupText(JSON.stringify(legacy)).seriesGroups).toEqual([]);

    const duplicateMember = makeBackup();
    duplicateMember.seriesGroups = [
      { id: "manual:21", name: "One Piece", groupingMode: "manual", animeIds: [21] },
      { id: "manual:other", name: "Another group", groupingMode: "manual", animeIds: [21] },
    ];
    expect(() => parseBackupText(JSON.stringify(duplicateMember))).toThrow(BackupError);

    const orphanMember = makeBackup();
    orphanMember.seriesGroups = [
      { id: "manual:999", name: "Unknown", groupingMode: "manual", animeIds: [999] },
    ];
    expect(() => parseBackupText(JSON.stringify(orphanMember))).toThrow(BackupError);

    const invalidAutomatic = makeBackup();
    invalidAutomatic.seriesGroups = [
      { id: "auto:21", name: "One Piece", groupingMode: "automatic", animeIds: [21] },
    ];
    expect(() => parseBackupText(JSON.stringify(invalidAutomatic))).toThrow(BackupError);
  });

  it("defaults dismissed recommendations in old backups, preserves them in current ones, and rejects the cache", () => {
    const current = parseBackupText(JSON.stringify(makeBackup()));
    expect(current.dismissedRecommendations).toEqual([
      {
        animeId: 154587,
        titleRomaji: "Sousou no Frieren",
        titleEnglish: "Frieren: Beyond Journey's End",
        dismissedAt: 1_700_000_200,
      },
    ]);

    const legacy = makeBackup();
    legacy.version = 11;
    const { dismissedRecommendations: _dismissed, ...legacyBackup } = legacy;
    expect(parseBackupText(JSON.stringify(legacyBackup)).dismissedRecommendations).toEqual([]);

    const duplicate = makeBackup();
    const firstDismissed = duplicate.dismissedRecommendations[0];
    if (firstDismissed === undefined) {
      throw new Error("Expected a dismissed recommendation");
    }
    duplicate.dismissedRecommendations.push({ ...firstDismissed });
    expect(() => parseBackupText(JSON.stringify(duplicate))).toThrow(BackupError);

    const invalid = makeBackup();
    const invalidDismissed = invalid.dismissedRecommendations[0];
    if (invalidDismissed === undefined) {
      throw new Error("Expected a dismissed recommendation");
    }
    invalidDismissed.titleRomaji = "   ";
    expect(() => parseBackupText(JSON.stringify(invalid))).toThrow(BackupError);

    const withCache = { ...makeBackup(), recommendationCache: { id: 1, payload: "{}" } };
    expect(() => parseBackupText(JSON.stringify(withCache))).toThrow(BackupError);
  });

  it("defaults completion state in version 12 backups, preserves it in version 13, and validates it", () => {
    const current = makeBackup();
    const currentAnime = current.anime[0];
    if (currentAnime === undefined) {
      throw new Error("Expected an anime");
    }
    currentAnime.completedAt = 1_700_000_300;
    currentAnime.completionSource = "manual";
    const parsedCurrent = parseBackupText(JSON.stringify(current));
    expect(parsedCurrent.anime[0]?.completedAt).toBe(1_700_000_300);
    expect(parsedCurrent.anime[0]?.completionSource).toBe("manual");
    expect(parsedCurrent.anime[0]?.completionManualOverride).toBe(false);

    const legacy = makeBackup();
    const legacyAnime = legacy.anime[0];
    if (legacyAnime === undefined) {
      throw new Error("Expected an anime");
    }
    const {
      completedAt: _completedAt,
      completionSource: _completionSource,
      completionManualOverride: _override,
      ...legacyAnimeFields
    } = legacyAnime;
    const parsedLegacy = parseBackupText(
      JSON.stringify({ ...legacy, version: 12, anime: [legacyAnimeFields] }),
    );
    expect(parsedLegacy.anime[0]?.completedAt).toBeNull();
    expect(parsedLegacy.anime[0]?.completionSource).toBeNull();
    expect(parsedLegacy.anime[0]?.completionManualOverride).toBe(false);

    const missingSource = makeBackup();
    const missingAnime = missingSource.anime[0];
    if (missingAnime === undefined) {
      throw new Error("Expected an anime");
    }
    missingAnime.completedAt = 10;
    expect(() => parseBackupText(JSON.stringify(missingSource))).toThrow(BackupError);

    const invalidSource = makeBackup();
    const invalidAnime = invalidSource.anime[0];
    if (invalidAnime === undefined) {
      throw new Error("Expected an anime");
    }
    invalidAnime.completedAt = 10;
    // @ts-expect-error exercise runtime validation with an invalid source
    invalidAnime.completionSource = "other";
    expect(() => parseBackupText(JSON.stringify(invalidSource))).toThrow(BackupError);

    const overrideWhileCompleted = makeBackup();
    const overrideAnime = overrideWhileCompleted.anime[0];
    if (overrideAnime === undefined) {
      throw new Error("Expected an anime");
    }
    overrideAnime.completedAt = 10;
    overrideAnime.completionSource = "auto";
    overrideAnime.completionManualOverride = true;
    expect(() => parseBackupText(JSON.stringify(overrideWhileCompleted))).toThrow(BackupError);
  });

  it("defaults automatic updates in version 10 backups and preserves them in version 11", () => {
    const current = makeBackup();
    current.settings.auto_update = true;
    expect(backupSettings(parseBackupText(JSON.stringify(current))).autoUpdate).toBe(true);

    const legacy = makeBackup();
    legacy.version = 10;
    const { auto_update: _autoUpdate, ...legacySettings } = legacy.settings;
    const parsedLegacy = parseBackupText(
      JSON.stringify({ ...legacy, settings: legacySettings }),
    );
    expect(backupSettings(parsedLegacy).autoUpdate).toBe(false);

    const invalid = makeBackup();
    // @ts-expect-error exercise runtime validation with a non-boolean value
    invalid.settings.auto_update = "yes";
    expect(() => parseBackupText(JSON.stringify(invalid))).toThrow(BackupError);
  });

  it("defaults manual link labels in old backups and preserves them in current ones", () => {
    const current = makeBackup();
    const currentAnime = current.anime[0];
    if (currentAnime === undefined) {
      throw new Error("Expected an anime");
    }
    currentAnime.manualWatchUrl = "https://example.com/watch";
    currentAnime.manualWatchLabel = "  Animesonline  ";
    expect(parseBackupText(JSON.stringify(current)).anime[0]?.manualWatchLabel).toBe(
      "Animesonline",
    );

    const legacy = makeBackup();
    const legacyAnime = legacy.anime[0];
    if (legacyAnime === undefined) {
      throw new Error("Expected an anime");
    }
    legacy.version = 9;
    const { manualWatchLabel: _label, ...legacyAnimeFields } = legacyAnime;
    expect(
      parseBackupText(JSON.stringify({ ...legacy, anime: [legacyAnimeFields] })).anime[0]
        ?.manualWatchLabel,
    ).toBeNull();

    const invalid = makeBackup();
    const invalidAnime = invalid.anime[0];
    if (invalidAnime === undefined) {
      throw new Error("Expected an anime");
    }
    invalidAnime.manualWatchLabel = "   ";
    expect(() => parseBackupText(JSON.stringify(invalid))).toThrow(BackupError);
  });

  it("defaults watched progress in old backups and preserves it in current ones", () => {
    const current = makeBackup();
    const currentAnime = current.anime[0];
    if (currentAnime === undefined) {
      throw new Error("Expected an anime");
    }
    currentAnime.lastWatchedEpisode = 11;
    expect(parseBackupText(JSON.stringify(current)).anime[0]?.lastWatchedEpisode).toBe(11);

    const legacy = makeBackup();
    const legacyAnime = legacy.anime[0];
    if (legacyAnime === undefined) {
      throw new Error("Expected an anime");
    }
    legacy.version = 8;
    const { lastWatchedEpisode: _watched, ...legacyAnimeFields } = legacyAnime;
    expect(
      parseBackupText(JSON.stringify({ ...legacy, anime: [legacyAnimeFields] })).anime[0]
        ?.lastWatchedEpisode,
    ).toBe(0);

    const invalid = makeBackup();
    const invalidAnime = invalid.anime[0];
    if (invalidAnime === undefined) {
      throw new Error("Expected an anime");
    }
    invalidAnime.lastWatchedEpisode = 20_001;
    expect(() => parseBackupText(JSON.stringify(invalid))).toThrow(BackupError);
  });

  it("defaults notification delays in old backups and preserves them in current ones", () => {
    const current = makeBackup();
    const anime = current.anime[0];
    if (anime === undefined) {
      throw new Error("Expected an anime");
    }
    anime.notificationDelayMinutes = 360;
    current.settings.notification_delay_minutes = 1440;
    const parsedCurrent = parseBackupText(JSON.stringify(current));
    expect(parsedCurrent.anime[0]?.notificationDelayMinutes).toBe(360);
    expect(backupSettings(parsedCurrent).notificationDelayMinutes).toBe(1440);

    const legacy = makeBackup();
    const legacyAnime = legacy.anime[0];
    if (legacyAnime === undefined) {
      throw new Error("Expected an anime");
    }
    const { notificationDelayMinutes: _animeDelay, ...legacyAnimeFields } = legacyAnime;
    const { notification_delay_minutes: _settingDelay, ...legacySettings } = legacy.settings;
    const parsedLegacy = parseBackupText(
      JSON.stringify({
        ...legacy,
        version: 7,
        anime: [legacyAnimeFields],
        settings: legacySettings,
      }),
    );
    expect(parsedLegacy.anime[0]?.notificationDelayMinutes).toBeNull();
    expect(backupSettings(parsedLegacy).notificationDelayMinutes).toBe(0);

    const invalidSettings = makeBackup();
    // @ts-expect-error exercise runtime validation with an unsupported delay
    invalidSettings.settings.notification_delay_minutes = 45;
    expect(() => parseBackupText(JSON.stringify(invalidSettings))).toThrow(BackupError);

    const invalidAnime = makeBackup();
    const invalidAnimeEntry = invalidAnime.anime[0];
    if (invalidAnimeEntry === undefined) {
      throw new Error("Expected an anime");
    }
    // @ts-expect-error exercise runtime validation with an unsupported delay
    invalidAnimeEntry.notificationDelayMinutes = 90;
    expect(() => parseBackupText(JSON.stringify(invalidAnime))).toThrow(BackupError);
  });

  it("defaults mute and favorites-only when importing old backups and preserves them in new ones", () => {
    const current = makeBackup();
    const anime = current.anime[0];
    if (anime === undefined) {
      throw new Error("Expected an anime");
    }
    anime.notificationsMuted = true;
    current.settings.notify_only_favorites = true;
    const parsedCurrent = parseBackupText(JSON.stringify(current));
    expect(parsedCurrent.anime[0]?.notificationsMuted).toBe(true);
    expect(backupSettings(parsedCurrent).notifyOnlyFavorites).toBe(true);

    const legacy = makeBackup();
    const legacyAnime = legacy.anime[0];
    if (legacyAnime === undefined) {
      throw new Error("Expected an anime");
    }
    const { notificationsMuted: _notificationsMuted, ...legacyAnimeFields } = legacyAnime;
    const { notify_only_favorites: _notifyOnlyFavorites, ...legacySettings } = legacy.settings;
    const parsedLegacy = parseBackupText(
      JSON.stringify({
        ...legacy,
        version: 6,
        anime: [legacyAnimeFields],
        settings: legacySettings,
      }),
    );
    expect(parsedLegacy.anime[0]?.notificationsMuted).toBe(false);
    expect(backupSettings(parsedLegacy).notifyOnlyFavorites).toBe(false);
  });

  it("defaults favorites when importing old backups, preserves them in new ones, and rejects unfollowed favorites", () => {
    const backup = makeBackup();
    const anime = backup.anime[0];
    if (anime === undefined) {
      throw new Error("Expected an anime");
    }
    const { isFavorite: _isFavorite, ...legacyAnime } = anime;
    const legacy = parseBackupText(
      JSON.stringify({ ...backup, version: 5, anime: [legacyAnime] }),
    );
    expect(legacy.anime[0]?.isFavorite).toBe(false);

    anime.isFavorite = true;
    const current = parseBackupText(JSON.stringify(backup));
    expect(current.anime[0]?.isFavorite).toBe(true);

    anime.isFollowing = false;
    expect(() => parseBackupText(JSON.stringify(backup))).toThrow(BackupError);
  });

  it("enables other platforms when importing an older backup without that option", () => {
    const legacy = makeBackup();
    legacy.version = 4;
    legacy.settings.preferred_platforms = ["Netflix"];

    expect(backupSettings(parseBackupText(JSON.stringify(legacy))).preferredPlatforms).toEqual([
      "Netflix",
      OTHER_PLATFORMS,
    ]);

    const versionFive = makeBackup();
    versionFive.version = 5;
    versionFive.settings.preferred_platforms = ["Netflix"];
    expect(backupSettings(parseBackupText(JSON.stringify(versionFive))).preferredPlatforms).toEqual([
      "Netflix",
    ]);
  });

  it("defaults links when importing an old backup and preserves links in a new one", () => {
    const backup = makeBackup();
    const anime = backup.anime[0];
    if (anime === undefined) {
      throw new Error("Expected an anime");
    }
    const { platformLinks: _platformLinks, ...legacyAnime } = anime;
    const legacy = parseBackupText(
      JSON.stringify({ ...backup, version: 2, anime: [legacyAnime] }),
    );
    expect(legacy.anime[0]?.platformLinks).toEqual([]);

    anime.platformLinks = [
      {
        site: "Crunchyroll",
        url: "https://www.crunchyroll.com/series/example",
        language: "English",
      },
    ];
    const current = parseBackupText(JSON.stringify(backup));
    expect(current.anime[0]?.platformLinks).toEqual(backup.anime[0]?.platformLinks);
  });

  it("rejects unsafe URLs, duplicate ids and orphan notifications", () => {
    const unsafe = makeBackup();
    const firstAnime = unsafe.anime[0];
    if (firstAnime === undefined) {
      throw new Error("Expected an anime");
    }
    firstAnime.siteUrl = "http://anilist.co/anime/21";
    expect(() => parseBackupText(JSON.stringify(unsafe))).toThrow(BackupError);

    const duplicateAnime = makeBackup();
    const anime = duplicateAnime.anime[0];
    if (anime === undefined) {
      throw new Error("Expected an anime");
    }
    duplicateAnime.anime.push({ ...anime });
    expect(() => parseBackupText(JSON.stringify(duplicateAnime))).toThrow(BackupError);

    const duplicateNotification = makeBackup();
    const notification = duplicateNotification.notifications[0];
    if (notification === undefined) {
      throw new Error("Expected a notification");
    }
    duplicateNotification.notifications.push({ ...notification });
    expect(() => parseBackupText(JSON.stringify(duplicateNotification))).toThrow(BackupError);

    const orphan = makeBackup();
    const orphanNotification = orphan.notifications[0];
    if (orphanNotification === undefined) {
      throw new Error("Expected a notification");
    }
    orphanNotification.animeId = 999;
    expect(() => parseBackupText(JSON.stringify(orphan))).toThrow(BackupError);
  });

  it("rejects unknown settings, invalid intervals and duplicate platforms", () => {
    const interval = makeBackup();
    interval.settings.check_interval_minutes = 45;
    expect(() => parseBackupText(JSON.stringify(interval))).toThrow(BackupError);

    const platforms = makeBackup();
    platforms.settings.preferred_platforms = ["Netflix", "Netflix"];
    expect(() => parseBackupText(JSON.stringify(platforms))).toThrow(BackupError);

    const extraKey = { ...makeBackup(), extra: true };
    expect(() => parseBackupText(JSON.stringify(extraKey))).toThrow(BackupError);
  });

  it("defaults old backups without a language to English", () => {
    const legacy = makeBackup();
    const { language: _language, ...legacySettings } = legacy.settings;
    const backup = parseBackupText(
      JSON.stringify({ ...legacy, settings: legacySettings }),
    );

    expect(backup.settings.language).toBe("en-US");
    expect(backupSettings(backup).language).toBe("en-US");
  });

  it("accepts old notification rows and validates delivery status in new backups", () => {
    const currentNotification = makeBackup().notifications[0];
    if (currentNotification === undefined) {
      throw new Error("Expected a notification");
    }
    const {
      deliveryStatus: _deliveryStatus,
      isRead: _isRead,
      isHidden: _isHidden,
      ...legacyRow
    } = currentNotification;
    const legacy = {
      ...makeBackup(),
      app: "animetrack",
      version: 1,
      notifications: [legacyRow],
    };
    const parsedLegacy = parseBackupText(JSON.stringify(legacy)).notifications[0];
    expect(parsedLegacy).not.toHaveProperty("deliveryStatus");
    expect(parsedLegacy).toMatchObject({ isRead: false, isHidden: false });

    const unknownDelivery = makeBackup();
    const legacyDelivery = unknownDelivery.notifications[0];
    if (legacyDelivery === undefined) {
      throw new Error("Expected a notification");
    }
    legacyDelivery.delivered = 0;
    legacyDelivery.deliveryStatus = "unknown";
    expect(parseBackupText(JSON.stringify(unknownDelivery)).notifications[0]?.deliveryStatus).toBe(
      "unknown",
    );

    const inconsistent = makeBackup();
    const notification = inconsistent.notifications[0];
    if (notification === undefined) {
      throw new Error("Expected a notification");
    }
    notification.deliveryStatus = "failed";
    expect(() => parseBackupText(JSON.stringify(inconsistent))).toThrow(BackupError);
  });

  it("preserves read and hidden state in current backups while defaulting it for older backups", () => {
    const current = makeBackup();
    const currentNotification = current.notifications[0];
    if (currentNotification === undefined) {
      throw new Error("Expected a notification");
    }
    currentNotification.isRead = true;
    currentNotification.isHidden = true;
    expect(parseBackupText(JSON.stringify(current)).notifications[0]).toMatchObject({
      isRead: true,
      isHidden: true,
    });

    const legacyBaseNotification = makeBackup().notifications[0];
    if (legacyBaseNotification === undefined) {
      throw new Error("Expected a notification");
    }
    const { isRead: _isRead, isHidden: _isHidden, ...legacyNotification } = legacyBaseNotification;
    const legacy = { ...makeBackup(), version: 3, notifications: [legacyNotification] };
    expect(parseBackupText(JSON.stringify(legacy)).notifications[0]).toMatchObject({
      isRead: false,
      isHidden: false,
    });
  });

  it("reads a valid backup file", async () => {
    const file = new File([JSON.stringify(makeBackup())], "backup.json", {
      type: "application/json",
    });
    const backup = await readBackupFile(file);
    expect(backup.notifications).toHaveLength(1);
  });
});

describe("backup native commands", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    invokeMock.mockResolvedValue(undefined);
  });

  it("sends a validated backup as JSON to the import command", async () => {
    const backup = makeBackup();
    await importBackup(backup);

    expect(invokeMock).toHaveBeenCalledTimes(1);
    const call = invokeMock.mock.calls[0];
    expect(call?.[0]).toBe("import_backup");
    const backupJson = call?.[1]?.backupJson;
    expect(typeof backupJson).toBe("string");
    if (typeof backupJson === "string") {
      expect(parseBackupText(backupJson)).toEqual(backup);
    }
  });

  it("does not invoke the import command for an invalid backup", async () => {
    // @ts-expect-error exercise runtime validation with an invalid app marker
    await expect(importBackup({ ...makeBackup(), app: "other" })).rejects.toThrow();
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("returns the exported path and validates the command result", async () => {
    invokeMock.mockResolvedValueOnce("/home/user/.config/com.aniping.desktop/backups/a.json");
    await expect(exportBackup()).resolves.toContain("aniping.desktop/backups/a.json");

    invokeMock.mockResolvedValueOnce(42);
    await expect(exportBackup()).rejects.toThrow();
  });

  it("invokes the backup directory command", async () => {
    await openBackupDirectory();
    expect(invokeMock).toHaveBeenCalledWith("open_backup_directory");
  });
});
