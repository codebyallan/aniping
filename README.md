# AniPing

AniPing is a desktop anime tracker for **Linux** and **Windows**. Follow shows from
AniList, get notified when new episodes air, and open available streaming links.

## Screenshots

<p align="center">
  <img src="docs/images/aniping-home.png" alt="AniPing home page showing upcoming episodes and followed anime" width="900">
</p>

<p align="center">
  <img src="docs/images/aniping-search.png" alt="AniPing search page with AniList results" width="49%">
  <img src="docs/images/aniping-settings.png" alt="AniPing settings page" width="49%">
</p>

## Features

- Open the command palette from the compact title-bar search trigger or **Ctrl+K**: search followed anime locally, search AniList from 3 characters, follow results, jump to pages, and open **See all results** for full AniList results with release-year filtering and incremental pagination.
- Keep **Home** focused on **Upcoming** episodes and a short **To watch** preview of pending episodes, with favorites first and links to the full **Schedule** and **Following** pages, arranged in a responsive Bento layout.
- Browse followed anime on the **Following** page as responsive cards or groups. AniList prequel/sequel story chains group seasons without relying on titles, including chains through seasons you do not follow; expand a group to view each anime's own progress, favorite, mute, and details. Search, filter, sort, paginate, rename, combine, move, ungroup, and undo manual group edits. Click anywhere on an individual anime card to open details; favorite and series controls remain independent.
- Keep progress, notifications, favorites, and mute state per anime. Completed anime remain on the separate **Completed** page, with group summaries showing completion counts.
- Discover anime recommendations based on what you follow (**For you** tab): card grid with cover, title, genres, score, and the reason ("Because you follow X and 2 more"). Follow or mark recommendations as not interested with undo.
- Browse seasonal anime in **Discover → This season**: switch between the previous, current, and next season (computed from today's date using AniList's `MediaSeason` quarters), sort by popularity (default), score, or next episode, filter by genre and format (adult titles excluded), paginate with **Load more**, refresh manually, and keep showing cached results for 4 hours when offline. Titles marked as not interested stay visible in this full catalog. Series still airing from earlier seasons are intentionally not merged into a season view (use **Search** to find them and **Home** to track followed ones).
- Mute notifications per followed anime from its details sheet; muted shown cards keep countdowns and ordering and display a small muted indicator.
- Choose **Notify only favorites** in Settings to send notifications only for favorited followed anime.
- Choose a **Notify me** delay in Settings (**As soon as it airs**, **1h**, **3h**, **6h**, or **1 day later**) and override it per followed anime from its details sheet, with **Use default** falling back to the global setting.
- Track upcoming episodes with live countdowns; countdowns always show the real air time, not the delayed notification time.
- View a weekly **Schedule** page (Monday–Sunday in your local time zone) from the sidebar or quick search (`Ctrl+K`) showing episodes for followed, non-completed anime — including episodes that already aired earlier in the week, multiple episodes on the same day, and a **No scheduled time** section. Navigate to previous/next weeks or **Today**, highlight today and dim past episodes, see favorite/muted/watched indicators and notification delay notes while keeping real air times, click any item to open its details sheet, switch to a vertical day list on narrow windows, and cache each week locally for 4 hours with manual refresh plus offline/error/empty/loading states. Viewing the schedule never creates or changes notification records.
- Track watched episodes for each followed anime: set the last watched episode from the details sheet with minus/plus buttons, a numeric input, or **Mark all as watched** with undo. Followed and upcoming cards show pending counts and a small progress bar without changing notifications or Home ordering, and unfollowing warns before clearing progress.
- Automatically move finished series to the **Completed** page once every episode is watched. Automatic completion only applies to `FINISHED` series with a known positive episode total; being up to date on an airing series never completes it. **Completed** has its own sidebar entry and responsive card grid sorted by completion date, with search, completion-date filtering, pagination, favorite, remove, and details actions, plus undo toasts after automatic or manual moves.
- Move any followed anime to **Completed** manually from its details sheet. If unwatched episodes remain, AniPing asks whether to mark all episodes watched, and also allows moving it without changing progress. **Remove from completed** returns the anime to **Following** without changing progress or unfollowing and prevents it from being auto-completed again; lowering progress returns automatically completed anime to **Following** while manually completed anime stay completed. A completed anime that receives new episodes (status or episode total changes) returns to **Following**. Completed anime still inform **For you** recommendations (favorites weigh more) and are excluded from suggested candidates.
- Completed state is stored by database migration `0013_add_completed_anime.sql`; series groups are stored by `0014_add_series_groups.sql`. Version 14 backups include series groups, and older backups remain importable with no groups.
- Receive one native notification per new episode on the first check at or after the episode's air time plus delay, so delivery timing is approximate and depends on the check interval. Delayed episodes stay pending across checks and restarts, and episodes aired while muted or filtered out are recorded as skipped so changing controls later never replays them.
- Open the Notifications inbox from the title-bar bell, see its unread count, filter by received date, paginate history, mark delivered episode notifications as read, or hide them without losing duplicate-prevention history.
- Open a saved manual link or the next unwatched episode link when provided, falling back to AniList-listed platform series pages without claiming a specific episode. After opening a watch link, AniPing offers to mark that episode as watched but never does so automatically; when nothing is pending, details show **Up to date**.
- Choose preferred platforms (including **Other platforms**) or save a named manual `https` watch link; named links show **Open in <name>** and open the saved URL.
- Configure notification delay, check interval, notifications, automatic updates, language, and start-with-system behavior in visually grouped Settings sections with in-page navigation. Review, date-filter, paginate, and restore dismissed recommendations in their dedicated view, opened from Settings.
- Check for new versions in **Settings → Updates**: see the current version, release notes and asset size, download with progress and cancel support, verify the SHA-256 checksum, and install with restart on Windows NSIS, AppImage, DEB, RPM, and Arch (pacman) installations. Unknown, development, or unverifiable builds show a link to the GitHub release page instead.
- Enable **Settings → Automatic updates** (off by default) to check at startup at most once every 24 hours and download the matching update in the background. Installation always asks for confirmation, and Linux package installs may request administrator authorization.
- Export and import validated JSON backups (up to 5 MiB, versions 1–14 supported).
- Use a theme-matched custom title bar with minimize, maximize/restore, close, and drag controls.
- Collapse the sidebar into an icon-only rail (click the logo or press `Ctrl+B`).
- Open **Settings** from the gear beside the version in the sidebar footer; the gear remains available when the sidebar is collapsed and shows an update dot when a new version is available.
- Open the quick search command palette from any page with `Ctrl+K` or the compact title-bar search trigger: filter followed anime locally (ignoring case and accents, including alternative titles), search AniList from 3 characters (debounced, adult titles excluded, rate-limited, and cancellable), follow directly with a **Following** state, open anime details with `Enter`, jump to pages, open full results, or trigger **Check now**, with loading, empty, and offline states.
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
  page** in **Settings → Updates**. Linux package updates may prompt for administrator authorization;
  cancelling it leaves the current version installed.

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
