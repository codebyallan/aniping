import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { UpdaterController } from "@/hooks/useUpdater";
import { ui } from "@/i18n";
import { UpdatesPage } from "@/pages/UpdatesPage";
import type * as NativeServices from "@/services/native";
import type { UpdateCheck, UpdateContext } from "@/services/native";
import { openExternalUrl } from "@/services/native";

vi.mock("@/services/native", async (importOriginal) => {
  const actual = await importOriginal<typeof NativeServices>();
  return {
    ...actual,
    openExternalUrl: vi.fn(),
  };
});

const context: UpdateContext = {
  currentVersion: "0.2.1",
  os: "linux",
  arch: "x86_64",
  installKind: "deb",
  canInstall: true,
  releasesUrl: "https://github.com/codebyallan/aniping/releases/latest",
};

function makeCheck(overrides: Partial<UpdateCheck> = {}): UpdateCheck {
  return {
    currentVersion: "0.2.1",
    latestVersion: "0.2.2",
    available: true,
    notes: "Bug fixes and a new feature.",
    releaseUrl: "https://github.com/codebyallan/aniping/releases/tag/v0.2.2",
    asset: {
      name: "AniPing_0.2.2_amd64.deb",
      size: 4096,
      sha256: "a".repeat(64),
    },
    canInstall: true,
    downloadedVersion: null,
    ...overrides,
  };
}

function makeController(overrides: Partial<UpdaterController> = {}): UpdaterController {
  return {
    context,
    contextLoading: false,
    contextError: false,
    check: null,
    phase: "idle",
    progress: null,
    error: null,
    lastCheckedAt: null,
    hasUpdate: false,
    loadContext: vi.fn().mockResolvedValue(undefined),
    checkNow: vi.fn().mockResolvedValue(undefined),
    download: vi.fn().mockResolvedValue(undefined),
    cancelDownload: vi.fn().mockResolvedValue(undefined),
    install: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe("UpdatesPage", () => {
  beforeEach(() => {
    vi.mocked(openExternalUrl).mockReset();
    vi.mocked(openExternalUrl).mockResolvedValue(undefined);
  });

  it("shows the current version, installation format and check state", async () => {
    const user = userEvent.setup();
    const controller = makeController({ lastCheckedAt: 1_700_000_000_000 });
    render(<UpdatesPage controller={controller} />);

    expect(screen.getByText("0.2.1")).toBeInTheDocument();
    expect(screen.getByText(ui.updates.formats.deb)).toBeInTheDocument();
    expect(screen.queryByText(ui.updates.neverChecked)).not.toBeInTheDocument();
    expect(screen.queryByText(ui.updates.formatUnavailable)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.updates.checkAction }));
    expect(controller.checkNow).toHaveBeenCalledTimes(1);
  });

  it("shows the skeleton while loading and retries on context errors", async () => {
    const loadContext = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <UpdatesPage controller={makeController({ context: null, contextLoading: true, loadContext })} />,
    );

    const loadingStatus = screen.getByRole("status", { name: ui.updates.loadingContext });
    expect(loadingStatus).toBeInTheDocument();
    expect(loadingStatus.querySelectorAll(".border-dashed")).toHaveLength(1);
    expect(screen.getByRole("button", { name: ui.updates.checkAction })).toBeDisabled();

    const user = userEvent.setup();
    rerender(
      <UpdatesPage
        controller={makeController({ context: null, contextError: true, loadContext })}
      />,
    );
    expect(screen.getByText(ui.updates.contextErrorTitle)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: ui.common.retry }));
    expect(loadContext).toHaveBeenCalledTimes(1);
  });

  it("shows a large spinner and skeleton while checking and the up-to-date result", () => {
    const { rerender } = render(<UpdatesPage controller={makeController({ phase: "checking" })} />);

    const checkingButton = screen.getByRole("button", { name: ui.updates.checkAction });
    expect(checkingButton).toBeDisabled();
    expect(checkingButton).toHaveAttribute("aria-busy", "true");
    expect(checkingButton.querySelector("svg.animate-spin")).toBeNull();

    const checkingStatus = screen.getByRole("status", { name: ui.updates.checking });
    const spinner = checkingStatus.querySelector("svg.animate-spin");
    expect(spinner).not.toBeNull();
    expect(spinner).toHaveClass("size-10");
    expect(checkingStatus.querySelectorAll(".animate-pulse")).toHaveLength(0);
    expect(checkingStatus.querySelectorAll(".border-dashed")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: ui.updates.downloadAction })).not.toBeInTheDocument();

    const check = makeCheck({ latestVersion: "0.2.1", available: false, asset: null });
    rerender(
      <UpdatesPage
        controller={makeController({
          check,
          phase: "upToDate",
          lastCheckedAt: 1_700_000_000_000,
        })}
      />,
    );

    expect(screen.getByText(ui.updates.upToDateTitle)).toBeInTheDocument();
    expect(screen.getByText(ui.updates.upToDateDescription("0.2.1"))).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: ui.updates.checking })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ui.updates.downloadAction })).not.toBeInTheDocument();
    const idleButton = screen.getByRole("button", { name: ui.updates.checkAction });
    expect(idleButton).not.toHaveAttribute("aria-busy", "true");
    expect(idleButton.querySelector("svg.animate-spin")).toBeNull();
  });

  it("shows only the spinner while re-checking a known update", () => {
    render(
      <UpdatesPage
        controller={makeController({
          check: makeCheck(),
          phase: "checking",
          hasUpdate: true,
        })}
      />,
    );

    const status = screen.getByRole("status", { name: ui.updates.checking });
    expect(status.querySelector("svg.animate-spin")).not.toBeNull();
    expect(status.querySelectorAll(".animate-pulse")).toHaveLength(0);
    expect(screen.queryByText(ui.updates.availableTitle("0.2.2"))).not.toBeInTheDocument();
  });

  it("shows release notes, asset details and starts a download", async () => {
    const user = userEvent.setup();
    const controller = makeController({ check: makeCheck(), phase: "available", hasUpdate: true });
    render(<UpdatesPage controller={controller} />);

    expect(screen.getByText(ui.updates.availableTitle("0.2.2"))).toBeInTheDocument();
    expect(screen.getByText(ui.updates.notesTitle)).toBeInTheDocument();
    expect(screen.getByText("Bug fixes and a new feature.")).toBeInTheDocument();
    expect(
      screen.getByText(ui.updates.assetLabel("AniPing_0.2.2_amd64.deb", "4 KB")),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.updates.downloadAction }));
    expect(controller.download).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: ui.updates.openRelease }));
    expect(openExternalUrl).toHaveBeenCalledWith(
      "https://github.com/codebyallan/aniping/releases/tag/v0.2.2",
    );
  });

  it("renders markdown release notes safely and opens https links externally", async () => {
    const user = userEvent.setup();
    const notes = [
      "### Fixed",
      "",
      "- Improved **stability** and [docs](https://example.com/docs)",
      "- Blocked [http link](http://example.com/insecure)",
      "- ![remote](https://evil.example/tracker.png)",
      "- <script>alert(1)</script>",
    ].join("\n");
    const controller = makeController({
      check: makeCheck({ notes }),
      phase: "available",
      hasUpdate: true,
    });
    const { container } = render(<UpdatesPage controller={controller} />);

    expect(screen.getByRole("heading", { level: 3, name: "Fixed" })).toBeInTheDocument();
    expect(screen.getByText("stability").tagName).toBe("STRONG");
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(container.textContent).not.toContain("<script>");

    const docsLink = screen.getByRole("link", { name: "docs" });
    await user.click(docsLink);
    expect(openExternalUrl).toHaveBeenCalledWith("https://example.com/docs");

    vi.mocked(openExternalUrl).mockClear();
    expect(screen.queryByRole("link", { name: "http link" })).not.toBeInTheDocument();
    await user.click(screen.getByText("http link"));
    expect(openExternalUrl).not.toHaveBeenCalled();

    vi.mocked(openExternalUrl).mockRejectedValueOnce(new Error("no browser"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await user.click(docsLink);
    await waitFor(() => {
      expect(errorSpy).toHaveBeenCalled();
    });
  });

  it("shows download progress and cancels an in-progress download", async () => {
    const user = userEvent.setup();
    const controller = makeController({
      check: makeCheck(),
      phase: "downloading",
      progress: { downloadedBytes: 1024, totalBytes: 4096 },
      hasUpdate: true,
    });
    render(<UpdatesPage controller={controller} />);

    expect(screen.getByText(ui.updates.downloadingTitle("0.2.2"))).toBeInTheDocument();
    const progressbar = screen.getByRole("progressbar", {
      name: ui.updates.downloadProgressLabel,
    });
    expect(progressbar).toHaveAttribute("aria-valuenow", "1024");
    expect(progressbar).toHaveAttribute("aria-valuemax", "4096");
    expect(screen.getByText(ui.updates.downloadProgress("1 KB", "4 KB"))).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: ui.updates.checkAction }),
    ).toBeDisabled();

    await user.click(screen.getByRole("button", { name: ui.updates.cancelDownload }));
    expect(controller.cancelDownload).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: ui.updates.installAction })).not.toBeInTheDocument();
  });

  it("shows an unknown-size download progress and installs a ready update", async () => {
    const user = userEvent.setup();
    const check = makeCheck({ downloadedVersion: "0.2.2" });
    const { rerender } = render(
      <UpdatesPage
        controller={makeController({
          check: makeCheck(),
          phase: "downloading",
          progress: { downloadedBytes: 2048, totalBytes: null },
        })}
      />,
    );
    expect(screen.getByText(ui.updates.downloadProgressUnknown("2 KB"))).toBeInTheDocument();

    const controller = makeController({ check, phase: "ready", hasUpdate: true });
    rerender(<UpdatesPage controller={controller} />);

    expect(screen.getByText(ui.updates.readyTitle)).toBeInTheDocument();
    expect(screen.getByText(ui.updates.readyDescription("0.2.2"))).toBeInTheDocument();
    expect(screen.getByText(ui.updates.installHint)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.updates.installAction }));
    expect(controller.install).toHaveBeenCalledTimes(1);

    rerender(<UpdatesPage controller={makeController({ check, phase: "installing" })} />);
    expect(screen.getByRole("button", { name: ui.updates.installing })).toBeDisabled();
    expect(screen.getByText(ui.updates.installingDescription)).toBeInTheDocument();
  });

  it("offers the release page when automatic installation is unavailable", async () => {
    const user = userEvent.setup();
    vi.mocked(openExternalUrl).mockRejectedValueOnce(new Error("no browser"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const manualContext = {
      ...context,
      installKind: "development" as const,
      canInstall: false,
    };
    render(
      <UpdatesPage
        controller={makeController({
          context: manualContext,
          check: makeCheck({ canInstall: false }),
          phase: "available",
          hasUpdate: true,
        })}
      />,
    );

    expect(screen.getByText(ui.updates.formatUnavailable)).toBeInTheDocument();
    expect(screen.getByText(ui.updates.manualTitle)).toBeInTheDocument();
    expect(screen.getByText(ui.updates.formats.development)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ui.updates.downloadAction })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ui.updates.installAction })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.updates.openRelease }));
    await waitFor(() => {
      expect(errorSpy).toHaveBeenCalled();
    });
    expect(openExternalUrl).toHaveBeenCalledWith(
      "https://github.com/codebyallan/aniping/releases/tag/v0.2.2",
    );
  });

  it("shows the manual card before any check on development builds", async () => {
    const user = userEvent.setup();
    const manualContext = {
      ...context,
      installKind: "development" as const,
      canInstall: false,
    };
    render(<UpdatesPage controller={makeController({ context: manualContext })} />);

    expect(screen.getByText(ui.updates.manualDescription)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: ui.updates.openRelease }));
    expect(openExternalUrl).toHaveBeenCalledWith(context.releasesUrl);
  });

  it("maps stable updater error codes to localized messages", () => {
    const { rerender } = render(
      <UpdatesPage
        controller={makeController({
          check: makeCheck(),
          phase: "error",
          error: { code: "checksumMismatch", detail: "hash mismatch" },
        })}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(ui.updates.errorTitle);
    expect(screen.getByRole("alert")).toHaveTextContent(ui.updates.errors.checksumMismatch);

    const cases: [string, string][] = [
      ["networkUnavailable", ui.updates.errors.networkUnavailable],
      ["invalidResponse", ui.updates.errors.invalidResponse],
      ["invalidVersion", ui.updates.errors.invalidVersion],
      ["noUpdateAvailable", ui.updates.errors.noUpdateAvailable],
      ["noDownloadedUpdate", ui.updates.errors.noDownloadedUpdate],
      ["unsupportedInstall", ui.updates.errors.unsupportedInstall],
      ["sizeExceeded", ui.updates.errors.sizeExceeded],
      ["downloadFailed", ui.updates.errors.downloadFailed],
      ["downloadCancelled", ui.updates.errors.downloadCancelled],
      ["authorizationCancelled", ui.updates.errors.authorizationCancelled],
      ["authorizationUnavailable", ui.updates.errors.authorizationUnavailable],
      ["permissionDenied", ui.updates.errors.permissionDenied],
      ["installFailed", ui.updates.errors.installFailed],
      ["busy", ui.updates.errors.busy],
      ["somethingElse", ui.updates.errors.unknown],
    ];
    for (const [code, message] of cases) {
      rerender(
        <UpdatesPage
          controller={makeController({
            check: makeCheck(),
            phase: "error",
            error: { code },
          })}
        />,
      );
      expect(screen.getByRole("alert")).toHaveTextContent(message);
    }
  });
});
