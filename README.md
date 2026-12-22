# AniPing

AniPing is a Linux desktop anime tracker. Follow shows from AniList, get notified when new
episodes air, and open available streaming links.

## Screenshots

<p align="center">
  <img src="docs/images/aniping-home.png" alt="AniPing home page showing upcoming episodes and followed anime" width="900">
</p>

<p align="center">
  <img src="docs/images/aniping-search.png" alt="AniPing search page with AniList results" width="49%">
  <img src="docs/images/aniping-settings.png" alt="AniPing settings page" width="49%">
</p>

## Features

- Search AniList and follow anime locally.
- Favorite followed anime to keep them first in the Following row without changing Upcoming order.
- See upcoming episodes and live countdowns.
- Receive one native notification per new episode.
- Review delivered episode notifications, mark them read, or hide them without losing duplicate-prevention history.
- Open AniList-listed streaming platform series pages and latest aired episode links when provided.
- Choose preferred platforms or save a manual watch link.
- Configure the check interval, notifications, language, and startup behavior.
- Export and import a validated JSON backup.
- Use a theme-matched title bar with native window controls.
- Keep AniPing running in the system tray when the window is closed.

The app uses English (US) by default. Brazilian Portuguese is available in **Settings → Language**.
Your selection is saved locally and included in backups.

## Releases

Download prebuilt Linux packages from the [latest GitHub release](https://github.com/codebyallan/aniping/releases/latest).

| Format | Distributions | Install |
| --- | --- | --- |
| `.deb` | Debian, Ubuntu, Linux Mint, Pop!_OS | `sudo apt install ./AniPing_*.deb` |
| `.rpm` | Fedora, RHEL, Nobara, openSUSE | `sudo dnf install ./AniPing-*.rpm` |
| `.pkg.tar.zst` | Arch Linux, Manjaro, EndeavourOS, CachyOS | `sudo pacman -U ./aniping-bin-*.pkg.tar.zst` |
| `.AppImage` | Universal Linux | `chmod +x AniPing_*.AppImage && ./AniPing_*.AppImage` |

Each release also includes `PKGBUILD`, `.SRCINFO`, and the corresponding `.tar.gz` archive for
Arch-based systems if you prefer to build the package locally with `makepkg -si`.

## Requirements

- Linux with a GTK 3 desktop and WebKitGTK 4.1.
- Node.js and pnpm.
- Rust stable with the target toolchain installed.
- Tauri's Linux development libraries. Follow the [Tauri Linux prerequisites](https://tauri.app/start/prerequisites/#linux).

Package names vary by distribution. For example, Fedora-based systems generally use GTK 3,
WebKitGTK 4.1, and AppIndicator development packages; Debian-based systems use the corresponding
`libgtk-3-dev`, `libwebkit2gtk-4.1-dev`, and Ayatana AppIndicator development packages;
Arch-based systems use `gtk3`, `webkit2gtk-4.1`, and `libayatana-appindicator`.

## Development

```bash
pnpm install
pnpm tauri dev
```

Useful checks:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
(cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test)
```

Build Linux packages:

```bash
pnpm tauri build
```

The Tauri bundler writes packages under `src-tauri/target/release/bundle/`:

- `deb/` — `.deb` (Debian, Ubuntu, Linux Mint, Pop!_OS)
- `rpm/` — `.rpm` (Fedora, RHEL, Nobara, openSUSE)
- `appimage/` — `.AppImage` (universal portable Linux binary)
- `pacman/` — `PKGBUILD`, `.SRCINFO`, and `.tar.gz` (Arch Linux, Manjaro, EndeavourOS, CachyOS)

On Arch Linux, release builds also include a ready-to-install `.pkg.tar.zst` package built from the
generated `PKGBUILD`.

## Data and privacy

AniPing stores followed anime, settings, and notification history in a local SQLite database.
It does not require an account and does not send analytics. Network requests go to AniList's
GraphQL API and its image hosts.

Application data is stored in the operating system's per-user application configuration
directory. The existing application identifier is kept stable across the AniPing rebrand so
installations can retain their database and backups.

Backups are written to the app's configuration directory with user-only permissions. Import
replaces local app data after validating the file and asks for confirmation first.
Backups include notification read and hidden state and favorite anime; backups from older AniPing
versions remain importable. Unfollowing an anime clears its favorite flag while keeping its stored
metadata and notification history, so its delivered notifications remain available in the
Notifications page.

## Troubleshooting

- If the window is blank, verify WebKitGTK 4.1 is installed.
- If tray icons are unavailable in your desktop environment, the main window remains usable;
  closing it exits normally when a tray cannot be created.
- If notifications do not appear, check your desktop notification permissions and use the test
  notification in Settings.
- If starting with the system does not work, verify that your desktop environment supports
  standard per-user autostart entries.
