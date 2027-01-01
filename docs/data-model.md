# Data model

The SQLite database is stored in the Tauri application config directory using the existing
database filename and application identifier. The frontend loads it through the official SQL
plugin using the matching SQLite URL; migrations run on first load.

The database filename and application identifier remain unchanged for compatibility with
existing installations, although the product is now named AniPing.

All values crossing the database boundary are validated with Zod. JSON columns are stored as
text and parsed with a schema; they are never interpolated into SQL.

## Tables

### `anime`

One row per anime the user has ever followed. Unfollowing is a soft delete so that the
notification history survives and re-following cannot replay old episodes.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | INTEGER PK | AniList media id |
| `title_romaji` | TEXT NOT NULL | |
| `title_english` | TEXT NULL | |
| `title_native` | TEXT NULL | |
| `cover_url` | TEXT NULL | validated `https` |
| `cover_color` | TEXT NULL | AniList colour hint, `#RRGGBB` |
| `banner_url` | TEXT NULL | validated `https` |
| `synopsis` | TEXT NOT NULL DEFAULT '' | plain text, HTML stripped at ingestion |
| `status` | TEXT NOT NULL | AniList enum (`RELEASING`, `FINISHED`, ...) |
| `format` | TEXT NULL | `TV`, `MOVIE`, ... |
| `season_year` | INTEGER NULL | |
| `total_episodes` | INTEGER NULL | AniList `episodes` |
| `duration_minutes` | INTEGER NULL | |
| `average_score` | INTEGER NULL | 0–100 |
| `genres` | TEXT NOT NULL DEFAULT '[]' | JSON array of strings |
| `site_url` | TEXT NOT NULL | AniList series page, validated `https` |
| `next_episode_number` | INTEGER NULL | from `nextAiringEpisode` |
| `next_episode_airing_at` | INTEGER NULL | Unix seconds |
| `streaming_episodes` | TEXT NOT NULL DEFAULT '[]' | JSON array, see below |
| `platform_links` | TEXT NOT NULL DEFAULT '[]' | JSON array of enabled streaming platform links |
| `manual_watch_url` | TEXT NULL | validated `https` |
| `manual_watch_label` | TEXT NULL | optional display name (1–80 non-blank characters); shown as **Open in &lt;name&gt;** |
| `is_following` | INTEGER NOT NULL DEFAULT 1 | 0/1 |
| `is_favorite` | INTEGER NOT NULL DEFAULT 0 | 0/1; cleared on unfollow and preserved across metadata refreshes |
| `notifications_muted` | INTEGER NOT NULL DEFAULT 0 | 0/1; cleared on unfollow and preserved across metadata refreshes |
| `notification_delay_minutes` | INTEGER NULL | `NULL` uses the global delay; otherwise `0`, `60`, `180`, `360`, or `1440`; cleared on unfollow |
| `last_watched_episode` | INTEGER NOT NULL DEFAULT 0 | 0–20000; last watched episode; cleared on unfollow and preserved across metadata refreshes |
| `followed_at` | INTEGER NOT NULL | Unix seconds |
| `followed_at_episode` | INTEGER NULL | latest aired episode when followed; notification baseline |
| `updated_at` | INTEGER NOT NULL | Unix seconds |

Indexes: `(is_following, next_episode_airing_at)`, `(is_following, title_romaji)`.

`streaming_episodes` JSON element:

```json
{ "title": "Episode 12 - ...", "url": "https://...", "site": "Crunchyroll" }
```

URLs are validated when read and again when opened. Only `https` URLs with no credentials
are stored; invalid entries are dropped.

### `episode_notifications`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | INTEGER PK AUTOINCREMENT | |
| `anime_id` | INTEGER NOT NULL | references `anime(id)` ON DELETE CASCADE |
| `episode_number` | INTEGER NOT NULL | |
| `notified_at` | INTEGER NOT NULL | Unix seconds |
| `delivered` | INTEGER NOT NULL DEFAULT 1 | 1 only after OS success in new rows; legacy default retained |
| `delivery_status` | TEXT NOT NULL | `pending`, `delivered`, `failed`, `skipped`, or legacy `unknown` |

`UNIQUE(anime_id, episode_number)` is the duplicate guard. New delivery attempts atomically
claim a `pending` row before calling the OS. Success changes it to `delivered`; failure changes
it to `failed`, which a later check can claim and retry. Notifications disabled by settings and
intermediate episodes intentionally not sent are `skipped` and are never backfilled. Existing
rows with the old flag `0` are migrated to `skipped`. Old rows with flag `1` become `unknown`
because the old flag only recorded whether notifications were enabled, not whether delivery
succeeded; they are not retried to avoid creating duplicates.

### `settings`

Key/value table. Values are JSON-encoded strings validated by the settings schema.

| Key | Type | Default |
| --- | --- | --- |
| `language` | string | `"en-US"` |
| `notifications_enabled` | boolean | `true` |
| `notify_only_favorites` | boolean | `false` |
| `notification_delay_minutes` | integer | `0` (as soon as it airs); `60`, `180`, `360`, or `1440` |
| `check_interval_minutes` | integer 15–1440 | `60` |
| `preferred_platforms` | string[] | `["Crunchyroll", "Netflix", "Other platforms"]` |
| `start_with_system` | boolean | `false` |
| `auto_update` | boolean | `false` |

Missing or invalid settings fall back to defaults individually and are rewritten on next save.

### `series_groups` and `series_group_members`

`series_groups` stores a stable group id, display name, automatic/manual mode, and update
timestamp. `series_group_members` stores ordered anime ids with foreign keys to both the
group and `anime`; an anime may belong to at most one group. Group membership is
presentation metadata only: watched progress, favorites, mute state, completion, and
notifications remain on each anime or notification row. Completed anime can be counted in
a group but remain in the separate Completed list. Automatic groups use explicit AniList
`PREQUEL`/`SEQUEL` relation chains only; titles are never used to infer a relationship.

## Migrations

Migrations are Rust `tauri_plugin_sql::Migration` values in `src-tauri/src/migrations.rs`, with
SQL in `src-tauri/migrations/*.sql` via `include_str!`.

- `1` – initial schema, indexes.
- `2` – index on `episode_notifications(anime_id, notified_at DESC)` for history lookups.
- `3` – notification delivery status, marking old enabled rows as unknown and disabled rows as skipped.
- `4` – store AniList streaming platform links on anime rows.
- `5` – notification read and hidden state.
- `6` – include **Other platforms** in non-empty saved platform preferences.
- `7` – favorite flag for followed anime.
- `8` – per-anime notification mute flag.
- `9` – notification delay settings, per-anime overrides, and pending notification air times.
- `10` – last watched episode per anime (integer 0–20000, default 0).
- `11` – optional manual watch link label (non-blank, 1–80 characters, default null).
- `12` – recommendation dismissals and cache.
- `13` – completed anime state.
- `14` – persist series groups and their ordered anime members.

The plugin records applied versions in `_sqlx_migrations`. Migration tests apply all
migrations to an in-memory SQLite database and assert the resulting tables, indexes,
constraints, and version rows.

## Backup format

```json
{
  "app": "aniping",
  "version": 11,
  "exportedAt": "2026-12-21T18:00:00.000Z",
  "anime": [ { "...": "anime row fields including lastWatchedEpisode and manualWatchLabel" } ],
  "notifications": [ { "animeId": 21, "episodeNumber": 1180, "notifiedAt": 1798000000, "delivered": 1, "deliveryStatus": "delivered" } ],
  "settings": { "language": "en-US", "notifications_enabled": true, "notify_only_favorites": false, "notification_delay_minutes": 0, "check_interval_minutes": 60, "preferred_platforms": ["Crunchyroll"], "start_with_system": false, "auto_update": false }
}
```

Rules:

- Maximum file size 5 MiB, maximum 500 anime and 5000 notification rows.
- Current exports use the `aniping` app marker and version 11. Versions `1` through `10` remain
  accepted, including older marker values, so backups created before the AniPing rebrand or
  newer features can still be imported.
- Older backups without watched progress default `lastWatchedEpisode` to `0`; version 11
  backups preserve values in the 0–20000 range.
- Older backups without a manual link name default `manualWatchLabel` to `null`; version 11
  backups preserve names of 1–80 non-blank characters.
- Older backups without `settings.auto_update` default it to `false`; version 11 backups preserve
  the automatic updates preference.
- `settings.language` is `en-US` or `pt-BR`. If it is missing in a version 1 backup, it defaults
  to `en-US`.
- `deliveryStatus` preserves notification retry state in version 2 exports; version 1 backups
  without it remain valid and map `delivered: 1` to `unknown` and `delivered: 0` to `skipped`.
- Every URL is re-validated as `https` without credentials; ids and episode numbers must be
  positive integers; strings have length limits.
- Import replaces anime, notifications and settings inside one SQLite transaction. Any error
  rolls the whole import back.
- Export writes to `<app config dir>/backups/aniping-backup-<timestamp>.json`; the UI shows
  the path. Import reads a user-selected file through an `<input type="file">`, checks its
  size before reading and validates it before invoking Rust.

## Data retention

- Unfollowed anime rows stay for notification history; they are not shown in the UI.
- Backup import is a full replacement, so it also clears stale unfollowed rows.
- No analytics, accounts, telemetry or remote storage. Network destinations are the AniList
  GraphQL API and its image CDN, plus GitHub only for update checks and downloads when the user
  checks or enables automatic updates.
- Downloaded update installers are cached under `<app cache dir>/updates/` until installed; only
  the latest downloaded file is kept and stale files are removed on startup.
