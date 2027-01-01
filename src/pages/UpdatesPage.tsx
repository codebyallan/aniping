import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/layout/PageHeader";
import { UpdatesContentSkeleton } from "@/components/skeletons/UpdatesPageSkeleton";
import { ErrorState } from "@/components/StateMessage";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ReleaseNotesMarkdown } from "@/components/updates/ReleaseNotesMarkdown";
import type { UpdaterController } from "@/hooks/useUpdater";
import { getLocale, ui } from "@/i18n";
import { openExternalUrl, type InstallKind } from "@/services/native";
import { isSafeHttpsUrl } from "@/services/url";

interface UpdatesPageProps {
  controller: UpdaterController;
  embedded?: boolean;
}

function installKindLabel(kind: InstallKind): string {
  switch (kind) {
    case "windows-nsis":
      return ui.updates.formats.windowsNsis;
    case "appimage":
      return ui.updates.formats.appimage;
    case "deb":
      return ui.updates.formats.deb;
    case "rpm":
      return ui.updates.formats.rpm;
    case "pacman":
      return ui.updates.formats.pacman;
    case "development":
      return ui.updates.formats.development;
    case "unsupported":
      return ui.updates.formats.unsupported;
  }
}

function updateErrorMessage(code: string): string {
  switch (code) {
    case "networkUnavailable":
      return ui.updates.errors.networkUnavailable;
    case "invalidResponse":
      return ui.updates.errors.invalidResponse;
    case "invalidVersion":
      return ui.updates.errors.invalidVersion;
    case "noUpdateAvailable":
      return ui.updates.errors.noUpdateAvailable;
    case "noDownloadedUpdate":
      return ui.updates.errors.noDownloadedUpdate;
    case "unsupportedInstall":
      return ui.updates.errors.unsupportedInstall;
    case "sizeExceeded":
      return ui.updates.errors.sizeExceeded;
    case "checksumMismatch":
      return ui.updates.errors.checksumMismatch;
    case "downloadFailed":
      return ui.updates.errors.downloadFailed;
    case "downloadCancelled":
      return ui.updates.errors.downloadCancelled;
    case "authorizationCancelled":
      return ui.updates.errors.authorizationCancelled;
    case "authorizationUnavailable":
      return ui.updates.errors.authorizationUnavailable;
    case "permissionDenied":
      return ui.updates.errors.permissionDenied;
    case "installFailed":
      return ui.updates.errors.installFailed;
    case "busy":
      return ui.updates.errors.busy;
    default:
      return ui.updates.errors.unknown;
  }
}

function formatBytes(bytes: number): string {
  const formatter = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 });
  if (bytes >= 1024 * 1024) {
    return `${formatter.format(bytes / (1024 * 1024))} MB`;
  }
  if (bytes >= 1024) {
    return `${formatter.format(bytes / 1024)} KB`;
  }
  return `${formatter.format(bytes)} B`;
}

function formatCheckedAt(timestamp: number): string {
  return new Intl.DateTimeFormat(getLocale(), {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(timestamp));
}

function UpdatesCheckingState() {
  return (
    <Card role="status" aria-label={ui.updates.checking}>
      <CardContent className="flex flex-col items-center justify-center gap-4 py-12 text-center">
        <div className="flex size-20 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Loader2
            className="size-10 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        </div>
        <p className="text-base font-semibold text-foreground">{ui.updates.checking}</p>
      </CardContent>
    </Card>
  );
}

export function UpdatesPage({ controller, embedded = false }: UpdatesPageProps) {
  const {
    context,
    contextLoading,
    contextError,
    check,
    phase,
    progress,
    error,
    lastCheckedAt,
  } = controller;

  const checkBusy =
    phase === "checking" || phase === "downloading" || phase === "installing";
  const downloaded =
    check !== null &&
    check.available &&
    check.downloadedVersion === check.latestVersion;
  const canDownload =
    check?.available === true && check.canInstall && check.asset !== null;
  const errorMessage = error === null ? null : updateErrorMessage(error.code);

  async function handleOpenLink(url: string): Promise<void> {
    if (!isSafeHttpsUrl(url)) {
      return;
    }
    try {
      await openExternalUrl(url);
    } catch (cause: unknown) {
      console.error("Failed to open release note link", cause);
      toast.error(ui.updates.openLinkError);
    }
  }

  async function handleOpenRelease(): Promise<void> {
    const url = check?.releaseUrl ?? context?.releasesUrl;
    if (url === undefined) {
      return;
    }
    try {
      await openExternalUrl(url);
    } catch (cause: unknown) {
      console.error("Failed to open release page", cause);
      toast.error(ui.updates.openReleaseError);
    }
  }

  const checkAction = (
    <Button
      type="button"
      variant="outline"
      disabled={contextLoading || contextError || checkBusy}
      aria-busy={phase === "checking"}
      onClick={() => {
        void controller.checkNow();
      }}
    >
      <RefreshCw aria-hidden="true" />
      {ui.updates.checkAction}
    </Button>
  );

  return (
    <section
      id={embedded ? "settings-updates" : undefined}
      aria-labelledby={embedded ? "settings-updates-heading" : undefined}
    >
      {embedded ? (
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h2 id="settings-updates-heading" className="text-2xl font-bold tracking-tight text-foreground">
              {ui.pages.updates.title}
            </h2>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              {ui.pages.updates.subtitle}
            </p>
          </div>
          {checkAction}
        </div>
      ) : (
        <PageHeader
          title={ui.pages.updates.title}
          subtitle={ui.pages.updates.subtitle}
          actions={checkAction}
        />
      )}
      {contextLoading ? (
        <UpdatesContentSkeleton hasUpdate={check?.available === true} />
      ) : null}

      {!contextLoading && contextError ? (
        <ErrorState
          title={ui.updates.contextErrorTitle}
          description={ui.updates.contextErrorDescription}
          onRetry={() => {
            void controller.loadContext();
          }}
        />
      ) : null}

      {!contextLoading && !contextError && context !== null ? (
        <div className="space-y-4">
          <Card>
            <CardContent className="pt-6">
              <dl className="grid gap-4 sm:grid-cols-3">
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">
                    {ui.updates.currentVersionLabel}
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-foreground">
                    {context.currentVersion}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{ui.updates.packageLabel}</dt>
                  <dd className="mt-1 text-sm font-semibold text-foreground">
                    {installKindLabel(context.installKind)}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-muted-foreground">
                    {ui.updates.lastCheckedLabel}
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-foreground">
                    {lastCheckedAt === null
                      ? ui.updates.neverChecked
                      : formatCheckedAt(lastCheckedAt)}
                  </dd>
                </div>
              </dl>
              {!context.canInstall ? (
                <p className="mt-5 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3 text-xs leading-relaxed text-muted-foreground">
                  {ui.updates.formatUnavailable}
                </p>
              ) : null}
            </CardContent>
          </Card>

          {phase === "checking" ? <UpdatesCheckingState /> : null}

          {phase !== "checking" && errorMessage !== null ? (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-2xl border border-destructive/25 bg-destructive/[0.08] px-4 py-3.5"
            >
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0 text-destructive"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">
                  {ui.updates.errorTitle}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {errorMessage}
                </p>
              </div>
            </div>
          ) : null}

          {phase === "upToDate" && check !== null && !check.available ? (
            <Card role="status">
              <CardContent className="flex items-start gap-3 pt-6">
                <CheckCircle2
                  className="mt-0.5 size-5 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-foreground">
                    {ui.updates.upToDateTitle}
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    {ui.updates.upToDateDescription(check.latestVersion)}
                  </p>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {phase !== "checking" && check?.available === true ? (
            <Card>
              <CardHeader>
                <CardTitle>
                  {phase === "downloading"
                    ? ui.updates.downloadingTitle(check.latestVersion)
                    : downloaded
                      ? ui.updates.readyTitle
                      : ui.updates.availableTitle(check.latestVersion)}
                </CardTitle>
                <CardDescription>
                  {phase === "installing"
                    ? ui.updates.installingDescription
                    : downloaded
                      ? ui.updates.readyDescription(check.latestVersion)
                      : ui.updates.availableDescription}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                {check.notes.trim().length > 0 ? (
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      {ui.updates.notesTitle}
                    </h3>
                    <ScrollArea
                      className="mt-1.5 rounded-xl border border-white/[0.06] bg-white/[0.02]"
                      viewportClassName="max-h-[calc(16rem-2px)] overflow-x-hidden"
                      contentClassName="min-w-0 max-w-full px-4 py-3"
                    >
                      <ReleaseNotesMarkdown
                        notes={check.notes.trim()}
                        onOpenLink={(url) => {
                          void handleOpenLink(url);
                        }}
                      />
                    </ScrollArea>
                  </div>
                ) : null}

                {check.asset !== null ? (
                  <p className="text-xs break-all text-muted-foreground">
                    {ui.updates.assetLabel(check.asset.name, formatBytes(check.asset.size))}
                  </p>
                ) : null}

                {phase === "downloading" ? (
                  <div className="space-y-2">
                    <div
                      role="progressbar"
                      aria-label={ui.updates.downloadProgressLabel}
                      aria-valuemin={0}
                      aria-valuemax={progress?.totalBytes ?? check.asset?.size ?? 0}
                      aria-valuenow={progress?.downloadedBytes ?? 0}
                      className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08]"
                    >
                      <div
                        className="h-full rounded-full bg-primary transition-[width] duration-200 motion-reduce:transition-none"
                        style={{
                          width: `${
                            progress?.totalBytes != null && progress.totalBytes > 0
                              ? Math.min(
                                  100,
                                  Math.round(
                                    (progress.downloadedBytes / progress.totalBytes) * 100,
                                  ),
                                )
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                    <p aria-live="polite" className="text-xs text-muted-foreground">
                      {progress === null
                        ? ""
                        : progress.totalBytes === null
                          ? ui.updates.downloadProgressUnknown(
                              formatBytes(progress.downloadedBytes),
                            )
                          : ui.updates.downloadProgress(
                              formatBytes(progress.downloadedBytes),
                              formatBytes(progress.totalBytes),
                            )}
                    </p>
                  </div>
                ) : null}

                {!check.canInstall ? (
                  <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3">
                    <p className="text-sm font-medium text-foreground">
                      {ui.updates.manualTitle}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {ui.updates.manualDescription}
                    </p>
                  </div>
                ) : null}

                {downloaded && phase !== "downloading" ? (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {ui.updates.installHint}
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center gap-2">
                  {phase === "downloading" ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        void controller.cancelDownload();
                      }}
                    >
                      <X aria-hidden="true" />
                      {ui.updates.cancelDownload}
                    </Button>
                  ) : null}

                  {phase !== "downloading" &&
                  phase !== "installing" &&
                  canDownload &&
                  !downloaded ? (
                    <Button
                      type="button"
                      onClick={() => {
                        void controller.download();
                      }}
                    >
                      <Download aria-hidden="true" />
                      {ui.updates.downloadAction}
                    </Button>
                  ) : null}

                  {phase !== "downloading" && phase !== "installing" && downloaded ? (
                    <Button
                      type="button"
                      onClick={() => {
                        void controller.install();
                      }}
                    >
                      <RefreshCw aria-hidden="true" />
                      {ui.updates.installAction}
                    </Button>
                  ) : null}

                  {phase === "installing" ? (
                    <Button type="button" disabled aria-busy="true">
                      <RefreshCw aria-hidden="true" />
                      {ui.updates.installing}
                    </Button>
                  ) : null}

                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      void handleOpenRelease();
                    }}
                  >
                    <ExternalLink aria-hidden="true" />
                    {ui.updates.openRelease}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {check === null && phase === "idle" && !context.canInstall ? (
            <Card>
              <CardContent className="pt-6">
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {ui.updates.manualDescription}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-4"
                  onClick={() => {
                    void handleOpenRelease();
                  }}
                >
                  <ExternalLink aria-hidden="true" />
                  {ui.updates.openRelease}
                </Button>
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
