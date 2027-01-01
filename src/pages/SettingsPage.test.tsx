import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SettingsController, SettingsUpdate } from "@/hooks/useSettings";
import { ui } from "@/i18n";
import { SettingsPage } from "@/pages/SettingsPage";
import {
  BackupError,
  exportBackup,
  importBackup,
  openBackupDirectory,
  readBackupFile,
  type Backup,
} from "@/services/backup";
import { isAutostartEnabled, notifyEpisode, setAutostart } from "@/services/native";
import {
  listDismissedRecommendations,
  restoreDismissedRecommendation,
} from "@/services/repositories/recommendationRepository";
import { makeAnime } from "@/test/fixtures";
import { DEFAULT_SETTINGS, type Settings } from "@/types/settings";

const toastMocks = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: toastMocks,
}));

vi.mock("@/services/backup", () => {
  class BackupError extends Error {
    readonly code: string;

    constructor(code: string) {
      super(code);
      this.name = "BackupError";
      this.code = code;
    }
  }
  return {
    BackupError,
    exportBackup: vi.fn(),
    importBackup: vi.fn(),
    openBackupDirectory: vi.fn(),
    readBackupFile: vi.fn(),
  };
});

vi.mock("@/services/native", () => ({
  isAutostartEnabled: vi.fn(),
  notifyEpisode: vi.fn(),
  setAutostart: vi.fn(),
}));

vi.mock("@/services/repositories/recommendationRepository", () => ({
  listDismissedRecommendations: vi.fn(),
  dismissRecommendation: vi.fn(),
  restoreDismissedRecommendation: vi.fn(),
}));

function makeBackup(): Backup {
  return {
    app: "aniping",
    version: 2,
    exportedAt: "2026-12-21T18:00:00Z",
    anime: [{ ...makeAnime(), isFollowing: true }],
    notifications: [],
    seriesGroups: [],
    dismissedRecommendations: [],
    settings: {
      language: "en-US",
      notifications_enabled: false,
      notify_only_favorites: false,
      notification_delay_minutes: 0,
      check_interval_minutes: 30,
      preferred_platforms: ["Netflix"],
      start_with_system: true,
      auto_update: true,
    },
  };
}

function makeController(settings: Settings = { ...DEFAULT_SETTINGS }): {
  controller: SettingsController;
  update: ReturnType<typeof vi.fn<(change: SettingsUpdate) => Promise<void>>>;
} {
  const update = vi.fn<(change: SettingsUpdate) => Promise<void>>().mockResolvedValue(undefined);
  return {
    update,
    controller: {
      settings,
      loading: false,
      error: false,
      savingKey: null,
      refresh: vi.fn().mockResolvedValue(undefined),
      retry: vi.fn().mockResolvedValue(undefined),
      update,
    },
  };
}

describe("SettingsPage", () => {
  const exportMock = vi.mocked(exportBackup);
  const importMock = vi.mocked(importBackup);
  const openFolderMock = vi.mocked(openBackupDirectory);
  const readMock = vi.mocked(readBackupFile);
  const notifyMock = vi.mocked(notifyEpisode);
  const autostartStateMock = vi.mocked(isAutostartEnabled);
  const autostartMock = vi.mocked(setAutostart);
  const listDismissedMock = vi.mocked(listDismissedRecommendations);
  const restoreDismissedMock = vi.mocked(restoreDismissedRecommendation);

  beforeEach(() => {
    vi.clearAllMocks();
    listDismissedMock.mockResolvedValue([]);
    restoreDismissedMock.mockResolvedValue(undefined);
    exportMock.mockResolvedValue("/home/user/.config/com.aniping.desktop/backups/backup.json");
    importMock.mockResolvedValue(undefined);
    openFolderMock.mockResolvedValue(undefined);
    readMock.mockResolvedValue(makeBackup());
    autostartStateMock.mockResolvedValue(false);
    notifyMock.mockResolvedValue(undefined);
    autostartMock.mockResolvedValue(undefined);
  });

  it("autosaves the notification switch and sends a test notification", async () => {
    const user = userEvent.setup();
    const { controller, update } = makeController();
    render(<SettingsPage controller={controller} onImported={vi.fn().mockResolvedValue(undefined)} />);

    const toggle = screen.getByRole("switch", { name: ui.settings.notifications.enabledLabel });
    expect(toggle).toBeChecked();
    await user.click(toggle);
    expect(update).toHaveBeenCalledWith({ key: "notificationsEnabled", value: false });

    const favoritesOnly = screen.getByRole("switch", {
      name: ui.settings.notifications.notifyOnlyFavoritesLabel,
    });
    expect(favoritesOnly).not.toBeChecked();
    await user.click(favoritesOnly);
    expect(update).toHaveBeenCalledWith({ key: "notifyOnlyFavorites", value: true });

    const delay = screen.getByRole("combobox", { name: ui.settings.notifications.delayLabel });
    expect(delay).toHaveTextContent(ui.settings.notifications.delayOption(0));
    await user.click(delay);
    await user.click(screen.getByRole("option", { name: ui.settings.notifications.delayOption(360) }));
    expect(update).toHaveBeenCalledWith({ key: "notificationDelayMinutes", value: 360 });
    expect(screen.getByText(ui.settings.notifications.delayDescription)).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: ui.settings.notifications.testAction }),
    );
    await waitFor(() => {
      expect(notifyMock).toHaveBeenCalledWith(
        ui.notifications.testTitle,
        ui.notifications.testBody,
      );
      expect(toastMocks.success).toHaveBeenCalledWith(ui.settings.notifications.testSuccess);
    });
  });

  it("changes preferred platform inclusion and order", async () => {
    const user = userEvent.setup();
    const { controller, update } = makeController();
    render(<SettingsPage controller={controller} onImported={vi.fn().mockResolvedValue(undefined)} />);

    await user.click(screen.getByRole("switch", { name: ui.settings.platforms.toggle("Netflix") }));
    expect(update).toHaveBeenCalledWith({
      key: "preferredPlatforms",
      value: ["Crunchyroll", "Other platforms"],
    });

    await user.click(
      screen.getByRole("button", { name: ui.settings.platforms.moveDown("Crunchyroll") }),
    );
    expect(update).toHaveBeenLastCalledWith({
      key: "preferredPlatforms",
      value: ["Netflix", "Crunchyroll", "Other platforms"],
    });
  });

  it("autosaves the automatic updates switch", async () => {
    const user = userEvent.setup();
    const { controller, update } = makeController();
    render(<SettingsPage controller={controller} onImported={vi.fn().mockResolvedValue(undefined)} />);

    const toggle = screen.getByRole("switch", { name: ui.settings.updates.autoUpdateLabel });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    expect(update).toHaveBeenCalledWith({ key: "autoUpdate", value: true });
    expect(screen.getByText(ui.settings.updates.autoUpdateDescription)).toBeInTheDocument();
  });

  it("disables the automatic updates switch while saving", () => {
    const { controller } = makeController({
      ...DEFAULT_SETTINGS,
      autoUpdate: true,
    });
    controller.savingKey = "autoUpdate";
    render(<SettingsPage controller={controller} onImported={vi.fn().mockResolvedValue(undefined)} />);

    const toggle = screen.getByRole("switch", { name: ui.settings.updates.autoUpdateLabel });
    expect(toggle).toBeChecked();
    expect(toggle).toBeDisabled();
  });

  it("autosaves the selected app language", async () => {
    const user = userEvent.setup();
    const { controller, update } = makeController();
    render(<SettingsPage controller={controller} onImported={vi.fn().mockResolvedValue(undefined)} />);

    await user.click(screen.getByRole("combobox", { name: ui.settings.language.label }));
    await user.click(screen.getByRole("option", { name: ui.settings.language.portuguese }));

    expect(update).toHaveBeenCalledWith({ key: "language", value: "pt-BR" });
  });

  it("exports a backup and shows the returned path", async () => {
    const user = userEvent.setup();
    const exportedPath = "/home/user/.config/com.aniping.desktop/backups/backup.json";
    exportMock.mockResolvedValueOnce(exportedPath);
    const { controller } = makeController();
    render(<SettingsPage controller={controller} onImported={vi.fn().mockResolvedValue(undefined)} />);

    await user.click(screen.getByRole("button", { name: ui.settings.backup.exportAction }));
    await waitFor(() => {
      expect(screen.getByText(ui.settings.backup.exportedPath(exportedPath))).toBeInTheDocument();
    });
    expect(toastMocks.success).toHaveBeenCalledWith(ui.settings.backup.exportSuccess);
  });

  it("opens the backup folder and reports failures", async () => {
    const user = userEvent.setup();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { controller } = makeController();
    render(<SettingsPage controller={controller} onImported={vi.fn().mockResolvedValue(undefined)} />);

    await user.click(screen.getByRole("button", { name: ui.settings.backup.openFolderAction }));
    expect(openFolderMock).toHaveBeenCalledTimes(1);

    openFolderMock.mockRejectedValueOnce(new Error("no file manager"));
    await user.click(screen.getByRole("button", { name: ui.settings.backup.openFolderAction }));
    await waitFor(() => {
      expect(toastMocks.error).toHaveBeenCalledWith(ui.settings.backup.openFolderError);
    });
    expect(errorSpy).toHaveBeenCalled();
  });

  it("validates a chosen backup, asks for confirmation and imports it", async () => {
    const user = userEvent.setup();
    const onImported = vi.fn().mockResolvedValue(undefined);
    const { controller, update } = makeController();
    render(<SettingsPage controller={controller} onImported={onImported} />);

    const input = screen.getByLabelText(ui.settings.backup.importFileLabel);
    const file = new File(["{}"], "meu-backup.json", { type: "application/json" });
    await user.upload(input, file);

    const confirmText = await screen.findByText(
      ui.settings.backup.confirmDescription("meu-backup.json"),
    );
    expect(confirmText).toBeInTheDocument();
    expect(importMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: ui.settings.backup.confirmAction }));
    await waitFor(() => {
      expect(importMock).toHaveBeenCalledTimes(1);
      expect(autostartStateMock).toHaveBeenCalledTimes(1);
      expect(autostartMock).toHaveBeenCalledWith(true);
      expect(onImported).toHaveBeenCalledTimes(1);
      expect(toastMocks.success).toHaveBeenCalledWith(ui.settings.backup.importSuccess);
    });
    expect(update).not.toHaveBeenCalled();
  });

  it("does not import when applying backup autostart fails", async () => {
    const user = userEvent.setup();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { controller } = makeController();
    autostartMock.mockRejectedValueOnce(new Error("autostart unavailable"));
    render(<SettingsPage controller={controller} onImported={vi.fn().mockResolvedValue(undefined)} />);

    await user.upload(
      screen.getByLabelText(ui.settings.backup.importFileLabel),
      new File(["{}"], "backup.json", { type: "application/json" }),
    );
    await user.click(await screen.findByRole("button", { name: ui.settings.backup.confirmAction }));

    await waitFor(() => {
      expect(importMock).not.toHaveBeenCalled();
      expect(toastMocks.error).toHaveBeenCalledWith(ui.settings.backup.importError);
    });
    expect(autostartMock).toHaveBeenNthCalledWith(1, true);
    expect(autostartMock).toHaveBeenNthCalledWith(2, false);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("rolls back autostart if importing the backup fails", async () => {
    const user = userEvent.setup();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { controller } = makeController();
    importMock.mockRejectedValueOnce(new Error("database transaction failed"));
    render(<SettingsPage controller={controller} onImported={vi.fn().mockResolvedValue(undefined)} />);

    await user.upload(
      screen.getByLabelText(ui.settings.backup.importFileLabel),
      new File(["{}"], "backup.json", { type: "application/json" }),
    );
    await user.click(await screen.findByRole("button", { name: ui.settings.backup.confirmAction }));

    await waitFor(() => {
      expect(importMock).toHaveBeenCalledTimes(1);
      expect(toastMocks.error).toHaveBeenCalledWith(ui.settings.backup.importError);
    });
    expect(autostartMock).toHaveBeenNthCalledWith(1, true);
    expect(autostartMock).toHaveBeenNthCalledWith(2, false);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("shows a specific error when the chosen file is too large", async () => {
    const user = userEvent.setup();
    readMock.mockRejectedValueOnce(new BackupError("tooLarge"));
    const { controller } = makeController();
    render(<SettingsPage controller={controller} onImported={vi.fn().mockResolvedValue(undefined)} />);

    const input = screen.getByLabelText(ui.settings.backup.importFileLabel);
    await user.upload(input, new File(["{}"], "grande.json", { type: "application/json" }));

    await waitFor(() => {
      expect(toastMocks.error).toHaveBeenCalledWith(ui.settings.backup.importTooLarge);
    });
    expect(screen.queryByRole("button", { name: ui.settings.backup.confirmAction })).not.toBeInTheDocument();
    expect(importMock).not.toHaveBeenCalled();
  });

  it("lists dismissed recommendations and restores one", async () => {
    const user = userEvent.setup();
    const dismissed = {
      animeId: 154587,
      titleRomaji: "Sousou no Frieren",
      titleEnglish: "Frieren: Beyond Journey's End",
      dismissedAt: 1_700_000_000,
    };
    listDismissedMock.mockResolvedValueOnce([dismissed]);
    const { controller } = makeController();
    render(<SettingsPage controller={controller} onImported={vi.fn().mockResolvedValue(undefined)} />);

    expect(await screen.findByText("Frieren: Beyond Journey's End")).toBeInTheDocument();
    expect(screen.getByText("Sousou no Frieren")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: ui.settings.dismissed.restore("Frieren: Beyond Journey's End"),
      }),
    );

    await waitFor(() => {
      expect(restoreDismissedMock).toHaveBeenCalledWith(154587);
    });
    expect(await screen.findByText(ui.settings.dismissed.empty)).toBeInTheDocument();
    expect(listDismissedMock).toHaveBeenCalledTimes(2);
  });

  it("shows a load error with retry", async () => {
    const user = userEvent.setup();
    const retry = vi.fn().mockResolvedValue(undefined);
    const { controller } = makeController();
    controller.error = true;
    controller.loading = false;
    controller.retry = retry;
    render(<SettingsPage controller={controller} onImported={vi.fn().mockResolvedValue(undefined)} />);

    expect(screen.getByText(ui.settings.loadErrorTitle)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: ui.common.retry }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
