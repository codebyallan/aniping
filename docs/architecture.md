# Architecture

AniPing is a desktop application for Linux and Windows (experimental) built with Tauri 2, React, TypeScript, and Rust.

## Runtime boundaries

- **React and TypeScript** render the interface, query AniList, validate API data, and coordinate
  persistence.
- **SQLite** stores anime metadata, follow state, notification history, and settings.
- **Rust** owns native notifications, tray and window behavior, autostart, external URL opening,
  and backup file operations.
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
- Production Content Security Policy restricts scripts and network connections.
- The WebView does not receive direct opener, notification, or autostart plugin access.
