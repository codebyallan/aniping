import { ArrowDown, ArrowUp, Bell, Download, FolderOpen, RotateCcw, Upload } from "lucide-react";
import { useEffect, useState, type ChangeEvent } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/layout/PageHeader";
import { SettingsContentSkeleton } from "@/components/skeletons/SettingsPageSkeleton";
import { ErrorState } from "@/components/StateMessage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useDismissedRecommendations } from "@/hooks/useDismissedRecommendations";
import type { SettingsController } from "@/hooks/useSettings";
import type { UpdaterController } from "@/hooks/useUpdater";
import { LANGUAGE_OPTIONS, ui } from "@/i18n";
import { UpdatesPage } from "@/pages/UpdatesPage";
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
  CHECK_INTERVAL_OPTIONS,
  NOTIFICATION_DELAY_OPTIONS,
  OTHER_PLATFORMS,
  PLATFORM_OPTIONS,
  checkIntervalSchema,
  languageSchema,
  notificationDelayMinutesSchema,
  type Platform,
} from "@/types/settings";

interface SettingsPageProps {
  controller: SettingsController;
  onImported: () => Promise<void>;
  updatesController?: UpdaterController;
  updatesNavigationRequest?: number;
}

interface PendingImport {
  fileName: string;
  backup: Backup;
}

function backupErrorMessage(cause: unknown): string {
  if (cause instanceof BackupError) {
    switch (cause.code) {
      case "tooLarge":
        return ui.settings.backup.importTooLarge;
      case "invalidJson":
        return ui.settings.backup.importInvalidJson;
      case "invalidFormat":
        return ui.settings.backup.importInvalid;
    }
  }
  return ui.settings.backup.importInvalid;
}

export function SettingsPage({
  controller,
  onImported,
  updatesController,
  updatesNavigationRequest = 0,
}: SettingsPageProps) {
  const { settings, loading, error, savingKey } = controller;
  const dismissedController = useDismissedRecommendations();
  const [testBusy, setTestBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportPath, setExportPath] = useState<string | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [restoringId, setRestoringId] = useState<number | null>(null);

  useEffect(() => {
    if (updatesNavigationRequest > 0) {
      document.getElementById("settings-updates")?.scrollIntoView?.({ behavior: "smooth" });
    }
  }, [updatesNavigationRequest]);

  async function handleChange(change: Parameters<SettingsController["update"]>[0]): Promise<void> {
    try {
      await controller.update(change);
    } catch (cause: unknown) {
      console.error("Failed to save setting", cause);
      toast.error(ui.settings.saveError);
    }
  }

  async function handleTestNotification(): Promise<void> {
    setTestBusy(true);
    try {
      await notifyEpisode(ui.notifications.testTitle, ui.notifications.testBody);
      toast.success(ui.settings.notifications.testSuccess);
    } catch (cause: unknown) {
      console.error("Failed to show test notification", cause);
      toast.error(ui.settings.notifications.testError);
    } finally {
      setTestBusy(false);
    }
  }

  async function handleExport(): Promise<void> {
    setExportBusy(true);
    try {
      const path = await exportBackup();
      setExportPath(path);
      toast.success(ui.settings.backup.exportSuccess);
    } catch (cause: unknown) {
      console.error("Failed to export backup", cause);
      toast.error(ui.settings.backup.exportError);
    } finally {
      setExportBusy(false);
    }
  }

  async function handleOpenFolder(): Promise<void> {
    try {
      await openBackupDirectory();
    } catch (cause: unknown) {
      console.error("Failed to open backup directory", cause);
      toast.error(ui.settings.backup.openFolderError);
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file === undefined) {
      return;
    }

    setImportBusy(true);
    try {
      const backup = await readBackupFile(file);
      setPendingImport({ fileName: file.name, backup });
    } catch (cause: unknown) {
      console.error("Invalid backup file", cause);
      toast.error(backupErrorMessage(cause));
    } finally {
      setImportBusy(false);
    }
  }

  async function handleConfirmImport(): Promise<void> {
    if (pendingImport === null) {
      return;
    }

    setImportBusy(true);
    let previousAutostart: boolean;
    let autostartChanged = false;
    try {
      previousAutostart = await isAutostartEnabled();
      const nextAutostart = pendingImport.backup.settings.start_with_system;
      if (previousAutostart !== nextAutostart) {
        try {
          await setAutostart(nextAutostart);
          autostartChanged = true;
        } catch (cause: unknown) {
          try {
            await setAutostart(previousAutostart);
          } catch (rollbackCause: unknown) {
            console.error("Failed to roll back autostart after import setup failed", rollbackCause);
          }
          throw cause;
        }
      }

      try {
        await importBackup(pendingImport.backup);
      } catch (cause: unknown) {
        if (autostartChanged) {
          try {
            await setAutostart(previousAutostart);
          } catch (rollbackCause: unknown) {
            console.error("Failed to roll back autostart after backup import failed", rollbackCause);
          }
        }
        throw cause;
      }

      await Promise.all([onImported(), dismissedController.refresh()]);
      setPendingImport(null);
      toast.success(ui.settings.backup.importSuccess);
    } catch (cause: unknown) {
      console.error("Failed to import backup", cause);
      toast.error(ui.settings.backup.importError);
    } finally {
      setImportBusy(false);
    }
  }

  async function handleRestoreDismissed(animeId: number): Promise<void> {
    setRestoringId(animeId);
    try {
      await dismissedController.restore(animeId);
    } catch (cause: unknown) {
      console.error("Failed to restore dismissed recommendation", cause);
      toast.error(ui.settings.dismissed.restoreError);
    } finally {
      setRestoringId(null);
    }
  }

  async function handlePlatformToggle(platform: Platform, enabled: boolean): Promise<void> {
    const current = settings.preferredPlatforms;
    const next = enabled
      ? current.includes(platform)
        ? current
        : [...current, platform]
      : current.filter((item) => item !== platform);
    await handleChange({ key: "preferredPlatforms", value: next });
  }

  async function movePlatform(platform: Platform, direction: -1 | 1): Promise<void> {
    const current = settings.preferredPlatforms;
    const index = current.indexOf(platform);
    const targetIndex = index + direction;
    const item = current[index];
    const target = current[targetIndex];
    if (index < 0 || item === undefined || target === undefined) {
      return;
    }

    const next = [...current];
    next[index] = target;
    next[targetIndex] = item;
    await handleChange({ key: "preferredPlatforms", value: next });
  }

  return (
    <div>
      <PageHeader title={ui.pages.settings.title} subtitle={ui.pages.settings.subtitle} />

      {loading ? <SettingsContentSkeleton /> : null}

      {!loading && error ? (
        <ErrorState
          title={ui.settings.loadErrorTitle}
          description={ui.settings.loadErrorDescription}
          onRetry={() => {
            void controller.retry();
          }}
        />
      ) : null}

      {!loading && !error ? (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{ui.settings.language.title}</CardTitle>
              <CardDescription>{ui.settings.language.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="max-w-xs space-y-2">
                <Label htmlFor="app-language">{ui.settings.language.label}</Label>
                <Select
                  value={settings.language}
                  disabled={savingKey === "language"}
                  onValueChange={(value) => {
                    const parsed = languageSchema.safeParse(value);
                    if (parsed.success) {
                      void handleChange({ key: "language", value: parsed.data });
                    }
                  }}
                >
                  <SelectTrigger id="app-language" aria-label={ui.settings.language.label}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LANGUAGE_OPTIONS.map((language) => (
                      <SelectItem key={language} value={language}>
                        {language === "en-US"
                          ? ui.settings.language.english
                          : ui.settings.language.portuguese}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{ui.settings.notifications.title}</CardTitle>
              <CardDescription>{ui.settings.notifications.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <Label htmlFor="notifications-enabled">{ui.settings.notifications.enabledLabel}</Label>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {ui.settings.notifications.enabledDescription}
                  </p>
                </div>
                <Switch
                  id="notifications-enabled"
                  checked={settings.notificationsEnabled}
                  disabled={savingKey === "notificationsEnabled"}
                  aria-label={ui.settings.notifications.enabledLabel}
                  onCheckedChange={(checked) => {
                    void handleChange({ key: "notificationsEnabled", value: checked });
                  }}
                />
              </div>

              <div className="flex items-start justify-between gap-4 border-t border-white/[0.06] pt-4">
                <div className="min-w-0">
                  <Label htmlFor="notify-only-favorites">
                    {ui.settings.notifications.notifyOnlyFavoritesLabel}
                  </Label>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {ui.settings.notifications.notifyOnlyFavoritesDescription}
                  </p>
                </div>
                <Switch
                  id="notify-only-favorites"
                  checked={settings.notifyOnlyFavorites}
                  disabled={savingKey === "notifyOnlyFavorites"}
                  aria-label={ui.settings.notifications.notifyOnlyFavoritesLabel}
                  onCheckedChange={(checked) => {
                    void handleChange({ key: "notifyOnlyFavorites", value: checked });
                  }}
                />
              </div>

              <div className="border-t border-white/[0.06] pt-4">
                <div className="max-w-xs space-y-2">
                  <Label htmlFor="notification-delay">{ui.settings.notifications.delayLabel}</Label>
                  <Select
                    value={String(settings.notificationDelayMinutes)}
                    disabled={savingKey === "notificationDelayMinutes"}
                    onValueChange={(value) => {
                      const parsed = notificationDelayMinutesSchema.safeParse(Number(value));
                      if (parsed.success) {
                        void handleChange({ key: "notificationDelayMinutes", value: parsed.data });
                      }
                    }}
                  >
                    <SelectTrigger
                      id="notification-delay"
                      aria-label={ui.settings.notifications.delayLabel}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {NOTIFICATION_DELAY_OPTIONS.map((option) => (
                        <SelectItem key={option} value={String(option)}>
                          {ui.settings.notifications.delayOption(option)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {ui.settings.notifications.delayDescription}
                  </p>
                </div>
              </div>

              <div className="border-t border-white/[0.06] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {ui.settings.notifications.testTitle}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {ui.settings.notifications.testDescription}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={testBusy}
                    aria-busy={testBusy}
                    onClick={() => {
                      void handleTestNotification();
                    }}
                  >
                    <Bell aria-hidden="true" />
                    {testBusy ? ui.settings.notifications.testBusy : ui.settings.notifications.testAction}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{ui.settings.check.title}</CardTitle>
              <CardDescription>{ui.settings.check.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="max-w-xs space-y-2">
                <Label htmlFor="check-interval">{ui.settings.check.intervalLabel}</Label>
                <Select
                  value={String(settings.checkIntervalMinutes)}
                  disabled={savingKey === "checkIntervalMinutes"}
                  onValueChange={(value) => {
                    const parsed = checkIntervalSchema.safeParse(Number(value));
                    if (parsed.success) {
                      void handleChange({ key: "checkIntervalMinutes", value: parsed.data });
                    }
                  }}
                >
                  <SelectTrigger id="check-interval" aria-label={ui.settings.check.intervalLabel}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CHECK_INTERVAL_OPTIONS.map((option) => (
                      <SelectItem key={option} value={String(option)}>
                        {ui.settings.check.intervalOption(option)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {ui.settings.check.intervalDescription}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{ui.settings.platforms.title}</CardTitle>
              <CardDescription>{ui.settings.platforms.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <ul
                aria-label={ui.settings.platforms.listLabel}
                className="grid gap-2 sm:grid-cols-2"
              >
                {PLATFORM_OPTIONS.map((platform) => {
                  const index = settings.preferredPlatforms.indexOf(platform);
                  const selected = index >= 0;
                  const platformLabel =
                    platform === OTHER_PLATFORMS ? ui.settings.platforms.otherPlatforms : platform;
                  return (
                    <li
                      key={platform}
                      className="flex min-h-12 items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2"
                    >
                      <Switch
                        checked={selected}
                        disabled={savingKey === "preferredPlatforms"}
                        aria-label={ui.settings.platforms.toggle(platformLabel)}
                        onCheckedChange={(checked) => {
                          void handlePlatformToggle(platform, checked);
                        }}
                      />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                        {platformLabel}
                      </span>
                      {selected ? (
                        <>
                          <Badge variant="secondary" className="hidden sm:inline-flex">
                            {ui.settings.platforms.priority(index + 1)}
                          </Badge>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={ui.settings.platforms.moveUp(platformLabel)}
                            disabled={index === 0 || savingKey === "preferredPlatforms"}
                            onClick={() => {
                              void movePlatform(platform, -1);
                            }}
                          >
                            <ArrowUp aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={ui.settings.platforms.moveDown(platformLabel)}
                            disabled={
                              index === settings.preferredPlatforms.length - 1 ||
                              savingKey === "preferredPlatforms"
                            }
                            onClick={() => {
                              void movePlatform(platform, 1);
                            }}
                          >
                            <ArrowDown aria-hidden="true" />
                          </Button>
                        </>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{ui.settings.system.title}</CardTitle>
              <CardDescription>{ui.settings.system.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <Label htmlFor="start-with-system">{ui.settings.system.startWithSystemLabel}</Label>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {ui.settings.system.startWithSystemDescription}
                  </p>
                </div>
                <Switch
                  id="start-with-system"
                  checked={settings.startWithSystem}
                  disabled={savingKey === "startWithSystem"}
                  aria-label={ui.settings.system.startWithSystemLabel}
                  onCheckedChange={(checked) => {
                    void handleChange({ key: "startWithSystem", value: checked });
                  }}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{ui.settings.updates.title}</CardTitle>
              <CardDescription>{ui.settings.updates.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <Label htmlFor="auto-update">{ui.settings.updates.autoUpdateLabel}</Label>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {ui.settings.updates.autoUpdateDescription}
                  </p>
                </div>
                <Switch
                  id="auto-update"
                  checked={settings.autoUpdate}
                  disabled={savingKey === "autoUpdate"}
                  aria-label={ui.settings.updates.autoUpdateLabel}
                  onCheckedChange={(checked) => {
                    void handleChange({ key: "autoUpdate", value: checked });
                  }}
                />
              </div>
            </CardContent>
          </Card>

          {updatesController === undefined ? null : (
            <UpdatesPage controller={updatesController} embedded />
          )}

          <Card>
            <CardHeader>
              <CardTitle>{ui.settings.dismissed.title}</CardTitle>
              <CardDescription>{ui.settings.dismissed.description}</CardDescription>
            </CardHeader>
            <CardContent>
              {dismissedController.loading ? (
                <div
                  role="status"
                  aria-label={ui.settings.dismissed.loading}
                  className="space-y-2"
                >
                  <Skeleton className="h-14 w-full rounded-xl" />
                  <Skeleton className="h-14 w-full rounded-xl" />
                </div>
              ) : dismissedController.error ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-muted-foreground"
                >
                  <span>{ui.settings.dismissed.loadError}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      void dismissedController.retry();
                    }}
                  >
                    {ui.common.retry}
                  </Button>
                </div>
              ) : dismissedController.dismissed.length === 0 ? (
                <p className="text-sm text-muted-foreground">{ui.settings.dismissed.empty}</p>
              ) : (
                <ul aria-label={ui.settings.dismissed.listLabel} className="space-y-2">
                  {dismissedController.dismissed.map((item) => {
                    const title = item.titleEnglish ?? item.titleRomaji;
                    const secondary =
                      item.titleEnglish !== null && item.titleEnglish !== item.titleRomaji
                        ? item.titleRomaji
                        : null;
                    return (
                      <li
                        key={item.animeId}
                        className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-foreground">
                            {title}
                          </span>
                          {secondary !== null ? (
                            <span className="block truncate text-xs text-muted-foreground">
                              {secondary}
                            </span>
                          ) : null}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={ui.settings.dismissed.restore(title)}
                          disabled={restoringId === item.animeId}
                          aria-busy={restoringId === item.animeId}
                          onClick={() => {
                            void handleRestoreDismissed(item.animeId);
                          }}
                        >
                          <RotateCcw aria-hidden="true" />
                          {ui.settings.dismissed.restoreAction}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{ui.settings.backup.title}</CardTitle>
              <CardDescription>{ui.settings.backup.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  {ui.settings.backup.exportTitle}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {ui.settings.backup.exportDescription}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={exportBusy}
                    aria-busy={exportBusy}
                    onClick={() => {
                      void handleExport();
                    }}
                  >
                    <Download aria-hidden="true" />
                    {exportBusy ? ui.settings.backup.exportBusy : ui.settings.backup.exportAction}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      void handleOpenFolder();
                    }}
                  >
                    <FolderOpen aria-hidden="true" />
                    {ui.settings.backup.openFolderAction}
                  </Button>
                </div>
                {exportPath !== null ? (
                  <p className="mt-2 break-all text-xs text-muted-foreground">
                    {ui.settings.backup.exportedPath(exportPath)}
                  </p>
                ) : null}
              </div>

              <div className="border-t border-white/[0.06] pt-5">
                <h3 className="text-sm font-semibold text-foreground">
                  {ui.settings.backup.importTitle}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {ui.settings.backup.importDescription}
                </p>
                <Label htmlFor="backup-file" className="mt-3 block">
                  {ui.settings.backup.importFileLabel}
                </Label>
                <Input
                  id="backup-file"
                  type="file"
                  accept=".json,application/json"
                  disabled={importBusy}
                  aria-label={ui.settings.backup.importFileLabel}
                  className="mt-1.5 max-w-md cursor-pointer file:mr-3 file:align-middle file:rounded-md file:border-0 file:bg-primary/15 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-primary file:hover:bg-primary/25"
                  onChange={(event) => {
                    void handleFileChange(event);
                  }}
                />
                <p className="mt-1 text-xs text-muted-foreground">{ui.settings.backup.importHint}</p>

                {pendingImport !== null ? (
                  <div
                    role="alert"
                    className="mt-4 rounded-xl border border-destructive/25 bg-destructive/[0.08] px-4 py-3"
                  >
                    <p className="text-sm text-foreground">
                      {ui.settings.backup.confirmDescription(pendingImport.fileName)}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={importBusy}
                        aria-busy={importBusy}
                        onClick={() => {
                          void handleConfirmImport();
                        }}
                      >
                        <Upload aria-hidden="true" />
                        {importBusy
                          ? ui.settings.backup.importBusy
                          : ui.settings.backup.confirmAction}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={importBusy}
                        onClick={() => {
                          setPendingImport(null);
                        }}
                      >
                        {ui.common.cancel}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
