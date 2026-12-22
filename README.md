# AniPing

AniPing is a desktop anime tracker for **Linux** and **Windows (experimental)**. Follow shows from
AniList, get notified when new episodes air, and open available streaming links.

> **Windows status:** Windows support is currently **experimental** until verified on a real
> Windows machine. The installer is not code-signed yet.

## Screenshots

<p align="center">
  <img src="docs/images/aniping-home.png" alt="AniPing home page showing upcoming episodes and followed anime" width="900">
</p>

<p align="center">
  <img src="docs/images/aniping-search.png" alt="AniPing search page with AniList results" width="49%">
  <img src="docs/images/aniping-settings.png" alt="AniPing settings page" width="49%">
</p>

## Features

- Search AniList and follow anime locally without an account.
- Favorite followed anime to keep them first in the **Following** row without changing **Upcoming** order.
- Track upcoming episodes with live countdowns.
- Receive one native notification per new episode.
- Review delivered episode notifications, mark them as read, or hide them without losing duplicate-prevention history.
- Open AniList-listed streaming platform series pages and latest aired episode links when provided.
- Choose preferred platforms (including **Other platforms**) or save a manual `https` watch link.
- Configure check interval, notifications, language, and start-with-system behavior.
- Export and import validated JSON backups (up to 5 MiB, versions 1–6 supported).
- Use a theme-matched custom title bar with minimize, maximize/restore, close, and drag controls.
- Collapse the sidebar into an icon-only rail (click the logo or press `Ctrl+B`).
- Keep AniPing running in the system tray when the window is closed.

The app uses English (`en-US`) by default. Brazilian Portuguese (`pt-BR`) is available in
**Settings → Language**. Your selection is saved locally and included in backups.

## Requirements

### Running AniPing

- **Linux:** GTK 3 desktop environment, WebKitGTK 4.1, and Ayatana AppIndicator (for the tray icon).
- **Windows (experimental):** Windows 10 (1803+) or Windows 11 (x64) with the
  [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/).
  Windows 11 and modern Windows 10 versions already include WebView2; if it is missing, the NSIS
  installer downloads and runs the WebView2 Evergreen Bootstrapper silently (requires an internet
  connection during setup).

### Building from source

- Node.js (LTS) and `pnpm` (pinned via `packageManager` in `package.json`).
- Rust stable toolchain (`rust-version = "1.94"` in `src-tauri/Cargo.toml`) with `rustfmt` and `clippy`.
- **Linux:** Tauri's Linux development libraries — see the
  [Tauri Linux prerequisites](https://v2.tauri.app/start/prerequisites/#linux).
  Common packages:
  - Debian/Ubuntu: `libwebkit2gtk-4.1-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `libxdo-dev`, `libssl-dev`, `patchelf`
  - Fedora: GTK 3, WebKitGTK 4.1, and AppIndicator development packages
  - Arch Linux: `gtk3`, `webkit2gtk-4.1`, `libsoup3`, `hicolor-icon-theme`, `desktop-file-utils`, `libayatana-appindicator`
- **Windows (experimental):** Microsoft C++ Build Tools (Desktop development with C++) and
  WebView2 — see the [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/#windows).

## Installation

Download prebuilt packages from the
[latest GitHub release](https://github.com/codebyallan/aniping/releases/latest).

### Linux

| Format | Distributions | Install |
| --- | --- | --- |
| `.deb` | Debian, Ubuntu, Linux Mint, Pop!_OS | `sudo apt install ./AniPing_*.deb` |
| `.rpm` | Fedora, RHEL, Nobara, openSUSE | `sudo dnf install ./AniPing-*.rpm` |
| `.pkg.tar.zst` | Arch Linux, Manjaro, EndeavourOS, CachyOS | `sudo pacman -U ./aniping-bin-*.pkg.tar.zst` |
| `.AppImage` | Universal Linux | `chmod +x AniPing_*.AppImage && ./AniPing_*.AppImage` |

Each release also includes `PKGBUILD`, `.SRCINFO`, and the corresponding `.tar.gz` archive for
Arch-based systems if you prefer to build the package locally with `makepkg -si`.

### Windows (experimental)

| Format | Notes |
| --- | --- |
| `AniPing_*-setup.exe` | Per-user NSIS installer (`currentUser`, no administrator prompt required). Installs under `%LOCALAPPDATA%\AniPing\`. |

The installer supports English and Brazilian Portuguese automatically based on your Windows display
language (falling back to English).

#### Windows SmartScreen warning

Because the Windows installer is currently **unsigned**, Microsoft Defender SmartScreen may display
a **"Windows protected your PC"** warning when you launch `AniPing_*-setup.exe`:

1. Verify that you downloaded the installer from the official
   [GitHub Releases page](https://github.com/codebyallan/aniping/releases/latest).
2. Click **More info** in the SmartScreen dialog.
3. Click **Run anyway** to start the installer.

## Development

Install dependencies and launch the app in development mode:

```bash
pnpm install
pnpm tauri dev
```

Frontend and backend checks:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Run Rust checks from `src-tauri/`:

```bash
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

### Packaging

- **Linux:**

  ```bash
  pnpm tauri build
  ```

  Linux targets are configured in `src-tauri/tauri.linux.conf.json` and written under
  `src-tauri/target/release/bundle/`:
  - `deb/` — `.deb`
  - `rpm/` — `.rpm`
  - `appimage/` — `.AppImage`
  - `pacman/` — `PKGBUILD`, `.SRCINFO`, and `.tar.gz`

  In CI, the `arch-package` job also builds the `.pkg.tar.zst` archive from the generated `PKGBUILD`.

- **Windows (experimental):**

  ```bash
  pnpm tauri build --bundles nsis
  ```

  Windows NSIS and WebView2 options live in `src-tauri/tauri.windows.conf.json`. The installer is
  written under `src-tauri/target/release/bundle/nsis/` as `AniPing_*-setup.exe`.

## Tests

- **Frontend unit and component tests (Vitest + Testing Library):** `pnpm test` (or `pnpm test:watch`).
- **Rust unit and migration tests (Cargo + SQLite):** `cargo test` in `src-tauri/`.
- **CI:** GitHub Actions (`.github/workflows/ci.yml`) runs all frontend checks, Rust checks, and
  builds on both `ubuntu-24.04` (`.deb`, `.rpm`, `.AppImage`, `pacman`, `.pkg.tar.zst`) and
  `windows-latest` (`.exe` NSIS installer). Releases are published only if all build jobs succeed.

### Manual test checklist (Windows)

Use this checklist when validating an experimental Windows build on a real machine:

- [ ] Install `AniPing_*-setup.exe` without administrator privileges (confirm SmartScreen prompt can be bypassed via **More info → Run anyway**).
- [ ] Verify no console window appears behind the app when launched from the Start Menu.
- [ ] Confirm custom title bar controls work: drag to move, double-click to maximize/restore, minimize, maximize/restore, close-to-tray, and window edge resizing.
- [ ] Confirm fonts (`Inter Variable` and `Noto Sans JP Variable`, including Japanese titles) render cleanly.
- [ ] Search AniList, follow an anime, favorite/unfavorite it, and verify persistence after restarting AniPing.
- [ ] Trigger **Send test notification** in **Settings** and verify a native Windows toast appears with the AniPing identity/icon.
- [ ] Verify system tray icon appears, left-click restores the window, right-click opens the menu (**Open**, **Check now**, **Quit**), and switching language updates menu labels.
- [ ] Toggle **Start with system** in **Settings**, verify the Registry entry exists at `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` with `--hidden`, sign out and back in, and confirm AniPing starts hidden in the tray.
- [ ] Export a backup, click **Open folder** (confirm File Explorer opens `%APPDATA%\com.aniping.desktop\backups`), and re-import the backup cleanly.
- [ ] Click an external watch/AniList link and confirm it opens in the default browser.
- [ ] Uninstall via **Settings → Apps → Installed apps** and confirm the app and Start Menu shortcut are removed cleanly.

## Data and backup paths

AniPing stores followed anime, settings, and notification history in a local SQLite database
(`aniping.db`). It does not require an account and sends no analytics. Network requests go only to
AniList's GraphQL API (`https://graphql.anilist.co`) and its image hosts (`https://*.anilist.co`).

The app identifier (`com.aniping.desktop`) is kept stable so existing installations keep their
database and backups. On startup, AniPing automatically migrates legacy data from
`com.animetrack.desktop` (`animetrack.db*` → `aniping.db*`) if present.

| Data | Linux | Windows (experimental) |
| --- | --- | --- |
| App data directory | `$XDG_CONFIG_HOME/com.aniping.desktop/` (usually `~/.config/com.aniping.desktop/`) | `%APPDATA%\com.aniping.desktop\` |
| SQLite database | `~/.config/com.aniping.desktop/aniping.db` | `%APPDATA%\com.aniping.desktop\aniping.db` |
| Backups directory | `~/.config/com.aniping.desktop/backups/` | `%APPDATA%\com.aniping.desktop\backups\` |
| Backup file format | `aniping-backup-<timestamp>.json` (colons replaced with `-`) | `aniping-backup-<timestamp>.json` (colons replaced with `-`) |
| Legacy migration source | `~/.config/com.animetrack.desktop/` | `%APPDATA%\com.animetrack.desktop\` |
| UI state (`localStorage`) | WebKitGTK storage under `~/.local/share/com.aniping.desktop/` | `%LOCALAPPDATA%\com.aniping.desktop\EBWebView\` |
| Autostart entry | `~/.config/autostart/AniPing.desktop` (`--hidden`) | `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` → `AniPing` (`--hidden`) |

Backups are written with user-only file permissions (`0600`, directory `0700`) on Linux; on Windows,
files inside `%APPDATA%\com.aniping.desktop\backups\` inherit the user's per-user directory ACLs.
Importing a backup validates it on both the frontend and Rust side, asks for confirmation, and
replaces database contents inside a single transaction.

## Uninstall

### Linux

- **Debian/Ubuntu:** `sudo apt remove aniping`
- **Fedora/RHEL/openSUSE:** `sudo dnf remove aniping`
- **Arch Linux:** `sudo pacman -R aniping-bin`
- **AppImage:** delete the `.AppImage` file.

To also delete your local database and backups, remove `~/.config/com.aniping.desktop/` and (if
enabled) `~/.config/autostart/AniPing.desktop`.

### Windows (experimental)

1. Open **Settings → Apps → Installed apps** (or **Control Panel → Programs and Features**).
2. Select **AniPing** and click **Uninstall**.

Uninstalling removes the application from `%LOCALAPPDATA%\AniPing\` and its Start Menu shortcut. To
also delete your local data, backups, and WebView2 cache:

- Delete `%APPDATA%\com.aniping.desktop\` (database and backups).
- Delete `%LOCALAPPDATA%\com.aniping.desktop\` (WebView2 cache and `localStorage`).
- If **Start with system** was enabled, disable it in **Settings** before uninstalling (or remove
  the `AniPing` value from `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`).

## Troubleshooting

- **Blank window on Linux:** verify WebKitGTK 4.1 is installed.
- **Blank window or installer error on Windows:** install or repair the
  [Microsoft Edge WebView2 Evergreen Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/).
- **Windows SmartScreen warning:** expected while the installer is unsigned; see
  [Windows SmartScreen warning](#windows-smartscreen-warning) above.
- **Tray icon unavailable:** the main window remains usable; closing it exits the app normally when
  a tray icon cannot be created. On Windows 11, check **Taskbar settings → Other system tray icons**
  to confirm AniPing is not hidden in the overflow area.
- **Notifications do not appear:** check OS notification permissions and Do Not Disturb settings,
  then run **Send test notification** in **Settings**. On Windows, toast notifications require the
  installed app (running unpacked dev binaries may not register the app identity properly).
- **Start with system does not work:** on Linux, verify your desktop environment supports standard
  per-user `~/.config/autostart/` entries; on Windows, check **Task Manager → Startup apps** and
  verify the `AniPing` entry is enabled.

## Contributing

- Keep platform-specific code isolated (`tauri.linux.conf.json`, `tauri.windows.conf.json`, and
  `#[cfg(...)]` blocks in Rust).
- Follow strict TypeScript (no `any`) and keep user-facing strings in `src/i18n/en-US.ts` and
  `src/i18n/pt-BR.ts`.
- Run all frontend and Rust checks before opening a pull request.
- See [docs/architecture.md](docs/architecture.md), [docs/data-model.md](docs/data-model.md), and
  [CHANGELOG.md](CHANGELOG.md) for more context.
- If you test AniPing on Windows, please report issues or results against the manual checklist above.

## License

[MIT](LICENSE)
