# Architecture

AniPing is a desktop application for Linux and Windows (experimental) built with Tauri 2, React, TypeScript, and Rust.

## Runtime boundaries

- **React and TypeScript** render the interface, query AniList, validate API data, and coordinate
  persistence.
- **SQLite** stores anime metadata, follow state, notification history, and settings.
- **Rust** owns native notifications, tray and window behavior, autostart, external URL opening,
  update checking/downloading/verification/installation, and backup file operations.
- **Tauri IPC** is the boundary between the WebView and privileged native operations. Native
  commands validate their arguments; the WebView receives only the permissions it needs for
  events and the app database.

## Episode checks

Rust runs the configured timer and emits an event to the WebView. The episode-checking service
loads followed anime, requests AniList metadata in batches, and validates responses before
updating SQLite. A per-check in-flight guard prevents overlapping work.

When a new episode is found, the service claims a pending notification row before attempting
delivery. Successful delivery is recorded as delivered; failures remain retryable, while episodes
intentionally skipped are never backfilled. The database's unique constraint on anime and episode
is the final duplicate guard. Following an anime also stores an episode baseline so past episodes
are not replayed.

## AniList requests

The AniList client uses a single GraphQL endpoint and static query documents. It applies request
timeouts, token-bucket rate limiting, bounded retries, batching, and schema validation. Search
is debounced, and stale results do not replace newer searches.

Seasonal browsing (**Discover → This season**) queries `Page.media` with `season`, `seasonYear`,
`type: ANIME`, and `isAdult: false` (also re-checking `isAdult !== true` item by item during Zod
validation). Because AniList's `MediaSort` enum does not expose a next-airing-episode sort,
**Next episode** reuses the `POPULARITY_DESC` query/cache and sorts loaded items client-side by
soonest scheduled air time. Results are cached in `localStorage` for 4 hours (LRU cap of 12
entries, validated item by item) with offline fallback and manual refresh. Continuing series from
earlier seasons are intentionally not merged into a season view because AniList scopes
`(season, seasonYear)` queries to titles that premiered in that season, and merging a separate
`RELEASING` query would complicate pagination and double request cost under AniList's current
30 req/min rate limit.

## In-app updates

The Updates page compares the running app version with the latest stable GitHub release. Rust
reads the release's `latest.json` manifest first (published by release CI with the notes, asset
URLs, sizes and SHA-256 hashes), and falls back to the GitHub Releases API for older releases.
Fallback assets without a published SHA-256 are shown for manual download only; the app never
installs an unverified file.

Downloads stream into the app cache directory under `updates/` with progress events sent over a
Tauri channel. Rust enforces the manifest's size, rejects redirects outside GitHub release hosts,
caps downloads at 512 MiB, writes with user-only permissions on Unix, and verifies the SHA-256
again immediately before installation. Cancellation removes partial files.

Supported automatic installation formats are Windows NSIS (`/S /UPDATE /R`), AppImage (atomic
file replacement and deferred relaunch), and DEB, RPM, and Arch packages through the system
package manager with `pkexec` authorization. Package install commands are spawned without a shell.
Linux relaunches wait for the current process to exit before starting the replacement, because starting
a second instance while the first still holds the GTK application ID would make the replacement
exit as a remote instance and leave the app closed. Development builds, other architectures,
unknown packages and assets without a checksum never self-install; they show a link to the
release page instead.

The **Automatic updates** setting is off by default. When enabled, the app checks shortly after
startup at most once every 24 hours (and when the setting is enabled), downloads the matching
asset in the background, and shows one toast per available version. Installation always asks for
confirmation in the Updates page, and Linux installs may still request administrator approval.

## Persistence and backups

Repositories are the frontend's only database access layer. SQL values are parameterized, and
database rows are validated before being mapped to domain objects.

Backups are validated in both TypeScript and Rust. Import replaces anime, notification history,
and settings in one SQLite transaction. An invalid backup or failed import leaves the existing
database unchanged.

## Localization

English (US) is the default locale and Brazilian Portuguese is selectable in Settings. The
selected language is stored with other app settings and included in backups. Older backups that
do not contain a language setting default to English (US).

## Native security controls

- External URLs must be valid HTTPS URLs and are checked again by the Rust opener command.
- Notification text is bounded and validated in Rust.
- Backup import has file-size and row-count limits and revalidates all data natively.
- Production Content Security Policy restricts scripts and network connections; update network
  requests happen in Rust.
- Update URLs are allow-listed to HTTPS GitHub release, API and asset hosts. Manifest fields,
  asset names, sizes, checksums and release notes are validated before use; installation
  commands are built from fixed argument lists rather than a shell.
- The WebView does not receive direct opener, notification, autostart, or updater plugin access;
  updater actions go through typed Tauri commands.
