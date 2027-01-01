# Changelog

All notable changes to this project are documented in this file.

## [0.7.0] - 2027-01-01

### Changed

- Move the Updates page into **Settings → Updates** and route the quick-search Updates action to that section.
- Remove Settings from the sidebar navigation and add an always-reachable footer gear with an active state and update indicator.
- Move Notifications out of the sidebar and add a reusable, localized title-bar bell with unread count and active state.
- Replace the fixed-width Search strip and sidebar quick-search button with a compact title-bar trigger for the command palette; add **See all results** for full AniList results and retain **Ctrl+K**.
- Replace Home's Bento panels with a next-episode hero, compact horizontal **To watch** and **Up next** carousels, and direct links to pending anime and the schedule.
- Move Following's follow-date range into a compact **Filters** popover with an active indicator and clear action.
- Add pagination and date filters to **Following**, **Completed**, **Notifications**, and dismissed recommendations; preserve incremental pagination in Search/Discover and week navigation in Schedule.
- Move dismissed recommendations from the long Settings list into a dedicated view linked from Settings, and organize Settings with visually grouped sections and in-page navigation.
- Make individual anime cards in **Following** open details across the full card while keeping card actions independent. Replace the lifting/cover-zoom hover with a subtle border and shadow that preserves rounded cover clipping.

### Fixed

- Keep Following cards the same height when optional progress or episode details are absent.

## [0.6.0] - 2026-12-31

### Added

- Add a **Following** page with responsive cards, AniList prequel/sequel season groups, per-entry progress and controls, search, filters, sorting, group/ungroup view, and undoable manual group editing.
- Group seasons through un-followed entries without using title text; keep completed entries on **Completed** and retain progress and notifications per anime.
- Keep **Home** focused on **Upcoming** and a short favorites-first **To watch** preview with a **See all** link.
- Include automatic and manual series groups in version 14 backups while keeping versions 1–13 importable; store groups in migration `0014_add_series_groups.sql`.

## [0.5.0] - 2026-12-30

### Added

- Add a weekly **Schedule** page to the sidebar and quick search actions (`Ctrl+K`):
  - Seven Monday–Sunday columns in the local time zone (switching to a vertical list by day on narrow windows), highlighting today and dimming past episodes.
  - Previous week, next week, **Today**, and manual refresh controls with locale-aware dates in `en-US` and `pt-BR`.
  - Fetch full weekly airing schedules (including already-aired episodes and multiple episodes on the same day) from AniList's `airingSchedules` query using exclusive-adjusted Unix-second bounds, the shared rate limiter, and item-by-item Zod validation.
  - Display cover, title, episode number, real air time, favorite/muted/watched indicators, and notification delay notes (without altering displayed air times), exclude completed anime, list followed titles with no scheduled time, and open the details sheet on click.
  - Cache each week locally for 4 hours (`aniping.scheduleCache.v1`) with offline/error fallback, loading skeletons, empty states, and no SQLite migration or side effects on notification records.
- Add a **Completed** page to the sidebar with a responsive card grid sorted by completion date, search, favorite toggle, remove action, details sheet, empty/error/loading states, and en-US/pt-BR strings.
- Automatically complete a series when it is `FINISHED` with a known positive episode total and every episode has been watched; airing, cancelled, hiatus, unknown-total, and partially watched series are not auto-completed.
- Add manual **Move to completed** in the details sheet: when unwatched episodes exist, ask whether to mark all episodes as watched, and also allow moving without changing progress.
- Add **Remove from completed** to return an anime to **Following** without changing progress or unfollowing and block automatic re-completion; lowering progress returns automatically completed anime to **Following** while manually completed anime stay completed.
- Show undo toasts after automatic and manual completion or removal, and return completed anime to **Following** when metadata status or episode total changes.
- Keep completed anime in recommendation sources (favorites still weigh more) while excluding them from recommendation candidates.
- Add migration `0013_add_completed_anime.sql` with completed timestamp, source, and manual override columns, and version 13 backup export/import while keeping older backups importable via defaults.

### Fixed

- Render Markdown release notes on the **Updates** page (headings, lists, bold, italic, inline code, code blocks, and safe `https` links) using lazy-loaded `react-markdown`, ignoring raw HTML and images, opening links externally without navigating the app window, and wrapping/scrolling long lines and code inside the box.

## [0.4.0] - 2026-12-29

### Added

- Add a global quick search command palette opened with `Ctrl+K` or the sidebar **Quick search** button:
  - Search followed anime locally and instantly (case- and accent-insensitive, including English, romaji, and native titles).
  - Search AniList after 3 characters (debounced) using the existing validated, rate-limited client with `AbortSignal` cancellation and adult-title filtering.
  - Run quick actions to jump to any page or trigger **Check now**.
  - Open the anime details sheet with `Enter`, follow AniList results directly with a clear **Following** state, and close with `Esc` restoring focus without conflicting with `Ctrl+B` or opening over other dialogs.
  - Include loading, empty, offline, and rate-limit states with full `en-US` and `pt-BR` translations.
- Add a **This season** tab to Discover alongside **For you** using shadcn Tabs: browse previous, current, and next season (computed from today's date using AniList's `MediaSeason` quarters), sort by popularity (default), score, or next episode (client-side over loaded titles since AniList `MediaSort` lacks a next-airing sort), filter by genre and format with adult titles excluded, paginate with **Load more**, cache results for 4 hours with manual refresh and offline fallback, keep **Not interested** titles visible, show follow/**Following** state and live next-episode countdowns, and document why continuing series from earlier seasons are not merged into seasonal views.
- Add anime recommendations based on followed anime: card grid with cover, title, genres, score, and reason ("Because you follow X and 2 more"). Follow/unfollow and "not interested" with undo.

## [0.3.2] - 2026-12-29

### Added

- Add a minimal auto-hiding custom vertical scrollbar across page content, details sheet, dialogs, release notes, and select menus, with translucent pink styling, hover/drag emphasis, reduced-motion support, and native scrolling behavior preserved.

### Fixed

- Use AniPing's custom pink TV icon across the app sidebar, title bar, window and taskbar icons, Linux and Windows installers, desktop entry, notifications, and system tray.
- Show the AniPing name and icon in notifications on Linux and Windows, with a simplified dot-free tray icon for small tray sizes.

## [0.3.1] - 2026-12-24

### Fixed

- Defer the Linux relaunch until the current process exits, so RPM, DEB, pacman, and AppImage updates reopen the new version instead of exiting as a remote GTK instance.

## [0.3.0] - 2026-12-24

### Added

- Add an in-app **Updates** page and sidebar entry with a runtime version footer, update-available indicator, manual check, release notes and asset details, progress/cancel downloads, SHA-256 verification, install-and-restart, localized errors, and an **Open release page** fallback.
- Support automatic installation for Windows NSIS, AppImage (atomic replace and relaunch), DEB, RPM, and Arch/pacman installations (x86_64 only, fixed no-shell commands, `pkexec` on Linux); development, unknown, unsupported, and unverifiable builds never self-install.
- Add the **Settings → Automatic updates** switch (off by default): checks at startup at most once per 24 hours and when enabled, downloads the matching asset in the background, shows one toast per available version, and always asks for confirmation before installing.
- Publish `latest.json` and `SHA256SUMS.txt` from release CI using `scripts/generate-update-manifest.mjs`, which validates release tags against `package.json`, `src-tauri/tauri.conf.json`, and `src-tauri/Cargo.toml`.
- Include the automatic updates preference in version 11 backups while keeping versions 1–10 importable; older backups default it to off.
- Add named manual watch links: save a display name and https URL together in the details sheet, show **Open in name** in watch actions and open that URL, and include link names in version 10 backups with migration `0011_add_manual_watch_label.sql` while keeping older backups importable.
- Add watched-episode tracking for followed anime with a persisted last watched episode: the details sheet shows watched progress, a progress bar, minus/plus and numeric controls, and **Mark all as watched** with undo; followed and upcoming cards show pending counts and a small progress bar without changing notifications or Home ordering.
- Target the next unwatched episode in watch links (saved manual link first), fall back to platform series pages without claiming a specific episode, show **Up to date** when nothing is pending, and offer to mark an opened episode as watched without ever marking it automatically.
- Add database migration `0010_add_watched_episode.sql` and include watched progress in version 9 backups while keeping older backups importable; metadata refreshes preserve progress, and unfollowing warns before clearing it.
- Add a global **Notify me** delay setting (as soon as it airs by default, 1h, 3h, 6h, or 1 day later) with a per-anime override and **Use default** option in the details sheet.
- Add database migration `0009_add_notification_delay.sql` for the global delay setting, per-anime overrides, and pending notification air times.
- Add per-anime **Mute notifications** toggle to the details sheet and a small muted indicator on followed and upcoming cards without changing countdowns or Home ordering.
- Add a **Notify only favorites** setting (off by default) to send native notifications only for favorited followed anime.
- Add database migration `0008_add_notification_mute.sql` and include per-anime mute state and the favorites-only setting in version 7 backups while keeping older backups importable.
- Include notification delays in version 8 backups while keeping older backups importable, with per-anime overrides preserved across metadata refreshes and cleared on unfollow.

### Changed

- Deliver new-episode notifications on the first check at or after the episode's air time plus delay, keeping waiting episodes pending across checks and restarts and delivering each exactly once. Changing delays never re-notifies delivered episodes; reducing a delay may send already-due waiting episodes once. Countdowns still show real air times, and the UI notes that delivery timing is approximate because it depends on the check interval.
- Record episodes aired while an anime is muted or excluded by the favorites-only filter as `skipped`, and skip failed retries while excluded, so changing those controls later never sends old notifications.
- Show loading skeletons for the Home, Search, Notifications, Settings, and Updates pages while their data loads, and show a checking spinner on the Updates page.

### Fixed

- Fix spacing above the upcoming card progress bar.

## [0.2.1] - 2026-12-23

### Changed

- Add a shared motion system with typed duration, easing, spring, distance and scale tokens, lazy-loaded Motion features, reduced-motion handling, and hidden-window loop pausing.
- Add reduced-motion-aware page transitions, card hover/press, cover zoom and fade-in, favorite star pop, unread badge pop, details sheet slide, Following reorder glide, carousel page scrolling and notification remove/undo/clear animations, and normalize transitions across controls and the sidebar.
- Keep content immediately visible by removing scroll-reveal animations and all stagger delays from the details sheet, search results and settings lists, along with the now-unused reveal/stagger tokens, CSS custom properties, components and tests.
- Speed up carousel page scrolling.
- Update the sidebar footer version label to `v0.2.1` in `en-US` and `pt-BR`.

## [0.2.0] - 2026-12-22

### Fixed

- Disable the WebKitGTK DMA-BUF renderer on Linux to fix a small jump in the Home carousels.

## [0.1.9] - 2026-12-22

### Added

- Add experimental Windows support with an unsigned per-user NSIS installer (`.exe`), WebView2 Evergreen bootstrapper download mode, and CI checks/builds on `windows-latest`.
- Add favorite anime support for followed shows with a star button on Home cards and in the details sheet, translated labels and tooltips (`en-US` and `pt-BR`), and high-contrast styling over cover artwork.
- Keep favorited anime first in the Home **Following** row while preserving existing order inside each group and keeping **Upcoming** ordered by air date.
- Add database migration `0007_add_favorite_anime.sql` and include favorites in version 6 backups while keeping older backups importable.
- Clear favorite status when unfollowing an anime and preserve it across metadata refreshes.

### Changed

- Move Linux bundle targets into `src-tauri/tauri.linux.conf.json` and add `src-tauri/tauri.windows.conf.json` for NSIS packaging without changing Linux behavior.
- Enforce `create_new` semantics when writing backup temp files on non-Unix platforms to match Unix behavior.
- Replace Linux-only sidebar footer and System settings text with cross-platform labels in `en-US` and `pt-BR`.
- Update README, package descriptions, and architecture documentation to cover both Linux and experimental Windows support.
- Update the sidebar footer version label to `v0.1.9` in `en-US` and `pt-BR`.

## [0.1.8] - 2026-12-22

### Added

- Add Arch Linux (`.pkg.tar.zst`, `PKGBUILD`, `.SRCINFO`) and AppImage release builds alongside `.deb` and `.rpm`, and document installation options in the README.

### Changed

- Turn the sidebar TV logo into the only collapse/expand button with a 150ms hover and focus-visible icon crossfade, tooltip in both states, fixed logo position, and collapsed navigation items moved up to fill the removed button's space.
- Update sidebar toggle labels to `"Recolher menu"` / `"Expandir menu"` (`pt-BR`) and `"Collapse menu"` / `"Expand menu"` (`en-US`).
- Update the sidebar footer version label in `en-US` and `pt-BR`.

## [0.1.7] - 2026-12-22

### Added

- Make the sidebar collapsible to an icon-only rail with a header toggle button, `Ctrl+B` shortcut, tooltips, persisted state, and visible unread badge.
- Add subtle reduced-motion-aware CSS animations to empty state icons on Home, Search, and Notifications.

### Changed

- Refine Home anime row navigation with grab/grabbing drag cursors, arrow hover motion, and native vertical scrolling.
- Update the sidebar footer version label in `en-US` and `pt-BR`.

### Fixed

- Skip invalid AniList items instead of failing the whole batch response.

## [0.1.6] - 2026-12-22

### Added

- Add mouse-wheel and drag navigation to Home anime rows without showing scrollbars.

### Fixed

- Improve status badge contrast over cover artwork.
- Unify Upcoming and Following card layouts, including fixed row heights and reserved subtitle space.
- Move app data to AniPing-named paths and migrate existing database and backup files.

## [0.1.5] - 2026-12-22

### Added

- Add an “Other platforms” preference for AniList streaming services outside the curated settings list.

### Fixed

- Hide unchecked streaming platforms from anime details and notification watch links, including automatic episode links.
- Keep saved platform preferences current while settings load or refresh.

## [0.1.4] - 2026-12-22

### Added

- Notifications inbox for delivered episodes, with unread counts, watch links, undoable hiding, and clear-all confirmation.
- Persistent notification read and hidden state in version 4 backups; older backups remain importable.

## [0.1.3] - 2026-12-22

### Added

- Fetch and store enabled AniList streaming links, refresh them for followed anime, and include them in version 3 backups while keeping older backups importable.
- Show manual, latest-episode, streaming series, and AniList links in the anime details sheet.

## [0.1.2] - 2026-12-21

### Added

- Theme-matched custom window title bar with translated controls.

### Fixed

- Linux/Wayland taskbar icon matching now uses the runtime application ID.

## [0.1.1] - 2026-12-21

### Fixed

- Sidebar navigation labels now update when the app language changes.
- Sidebar tagline is fully visible and wraps when needed.
- Backup import file chooser button is vertically aligned.

## [0.1.0] - 2026-12-21

### Added

- AniList search and local following of anime.
- Upcoming episodes with live countdowns.
- Native notification for each new episode.
- Preferred streaming platforms and manual watch links.
- Settings for check interval, notifications, language and startup.
- Validated JSON backup export and import.
- System tray support.
- Linux packages in `.deb` and `.rpm` formats.
