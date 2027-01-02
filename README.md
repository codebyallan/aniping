# AniPing

AniPing is a desktop anime tracker for **Linux** and **Windows**. Follow shows from
AniList, get notified when new episodes air, and open available streaming links.

## Screenshots

<p align="center">
  <img src="docs/images/aniping-home.png" alt="AniPing Home showing the next episode and anime to watch" width="900">
</p>

<p align="center">
  <img src="docs/images/aniping-search.png" alt="AniPing title-bar search showing AniList results" width="32%">
  <img src="docs/images/aniping-discover.png" alt="AniPing Discover recommendations based on followed anime" width="32%">
  <img src="docs/images/aniping-settings.png" alt="AniPing Settings with preference sections and notification controls" width="32%">
</p>

## Features

- Search from the title bar or press **Ctrl+K** to find followed anime, search AniList, follow results, open details, or open full search results.
- **Home** highlights the next episode and shows **To watch** and **Up next** rows with links to **Following** and **Schedule**.
- Browse **Following** as cards or groups of related seasons. Track progress and favorites, and search, filter, and sort your list.
- See followed anime episodes in the weekly **Schedule**, organized by day in your local time zone, with week navigation and a section for anime without scheduled times.
- Find personalized recommendations or browse the seasonal catalog in **Discover**.
- Track watched episodes and pending counts. Eligible finished series can move to **Completed** automatically when all episodes are watched; anime can also be moved there from its details.
- Get episode notifications and manage them from the title-bar bell and inbox. Set global notification preferences, mute anime, or override notification delays per anime.
- Check, download, verify, and install updates in **Settings → Updates**. Optional automatic updates are off by default.
- Navigate **Home**, **Following**, **Schedule**, **Discover**, and **Completed** from the sidebar. Open **Settings** with its footer gear and collapse the sidebar to icons with the logo or **Ctrl+B**.
- Choose streaming platforms or save manual watch links, adjust app preferences, and export or import JSON backups from **Settings**.
- Keep AniPing running in the system tray when the window is closed.

The app uses English (`en-US`) by default. Brazilian Portuguese (`pt-BR`) is available in
**Settings → Language**. Your selection is saved locally and included in backups.

## Requirements

### Running AniPing

- **Linux:** GTK 3 desktop environment, WebKitGTK 4.1, and Ayatana AppIndicator (for the tray icon).
- **Windows:** Windows 10 (1803+) or Windows 11 (x64) with the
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
- **Windows:** Microsoft C++ Build Tools (Desktop development with C++) and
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

### Windows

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
  Release CI also publishes `latest.json` (release notes, supported x86_64 asset names, sizes and
  SHA-256 hashes) and `SHA256SUMS.txt`; the in-app updater reads the manifest and falls back to the
  GitHub Releases API for older releases without a manifest.

- **Windows:**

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
  The release job validates that version files match the tag and generates/upload the updater
  manifest and checksums with `scripts/generate-update-manifest.mjs`.

## Data and backup paths

AniPing stores followed anime, settings, and notification history in a local SQLite database
(`aniping.db`). It does not require an account and sends no analytics. Network requests go to
AniList's GraphQL API (`https://graphql.anilist.co`) and its image hosts (`https://*.anilist.co`).
Only when you check for updates or enable automatic updates, AniPing also requests release
metadata and downloads update assets from GitHub (`github.com`, `api.github.com` and
`*.githubusercontent.com`).

The app identifier (`com.aniping.desktop`) is kept stable so existing installations keep their
database and backups. On startup, AniPing automatically migrates legacy data from
`com.animetrack.desktop` (`animetrack.db*` → `aniping.db*`) if present.

| Data | Linux | Windows |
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
- **Downloaded update installers:** clear `<app cache dir>/updates/` if needed; stale downloads
  are also removed automatically on startup.

To also delete your local database and backups, remove `~/.config/com.aniping.desktop/` and (if
enabled) `~/.config/autostart/AniPing.desktop`.

### Windows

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
- **Automatic update is unavailable:** development builds, non-x86_64 installations, unknown
  package formats, and older releases without checksums cannot self-install. Use **Open release
  page** in the **Settings → Updates** section. Linux package updates may prompt for administrator
  authorization; cancelling it leaves the current version installed.

## Contributing

- Keep platform-specific code isolated (`tauri.linux.conf.json`, `tauri.windows.conf.json`, and
  `#[cfg(...)]` blocks in Rust).
- Follow strict TypeScript (no `any`) and keep user-facing strings in `src/i18n/en-US.ts` and
  `src/i18n/pt-BR.ts`.
- Run all frontend and Rust checks before opening a pull request.
- See [docs/architecture.md](docs/architecture.md), [docs/data-model.md](docs/data-model.md), and
  [CHANGELOG.md](CHANGELOG.md) for more context.

## License

[MIT](LICENSE)
