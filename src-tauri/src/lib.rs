mod backup;
mod migrations;
mod scheduler;
mod series_groups;
mod text_guard;
mod tray;
mod updater;
mod url_guard;

use std::ffi::OsStr;
use std::fs;
use std::io;
use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{AppHandle, Manager, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as AutostartExt};
#[cfg(not(target_os = "linux"))]
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;

use crate::migrations::{DATABASE_URL, migrations};
use crate::scheduler::CheckScheduler;
use crate::tray::TrayItems;

const LEGACY_APP_CONFIG_DIRECTORY: &str = "com.animetrack.desktop";

fn migrate_legacy_app_config(legacy_directory: &Path, current_directory: &Path) -> io::Result<()> {
    if !legacy_directory.exists() {
        return Ok(());
    }

    fs::create_dir_all(current_directory)?;
    for entry in fs::read_dir(legacy_directory)? {
        let entry = entry?;
        let old_name = entry.file_name();
        let new_name = match old_name.to_str() {
            Some("animetrack.db") => OsStr::new("aniping.db"),
            Some("animetrack.db-shm") => OsStr::new("aniping.db-shm"),
            Some("animetrack.db-wal") => OsStr::new("aniping.db-wal"),
            Some("animetrack.db-journal") => OsStr::new("aniping.db-journal"),
            _ => &old_name,
        };
        let destination = current_directory.join(new_name);
        move_legacy_path(&entry.path(), &destination)?;
    }

    let remaining = fs::read_dir(legacy_directory)?.collect::<Result<Vec<_>, _>>()?;
    if remaining.is_empty() {
        fs::remove_dir(legacy_directory)?;
    } else {
        eprintln!(
            "Legacy AniPing data remains at {} because destination files already exist",
            legacy_directory.display()
        );
    }
    Ok(())
}

fn move_legacy_path(source: &Path, destination: &Path) -> io::Result<()> {
    if !destination.exists() {
        return fs::rename(source, destination);
    }

    if source.is_dir() && destination.is_dir() {
        for entry in fs::read_dir(source)? {
            let entry = entry?;
            move_legacy_path(&entry.path(), &destination.join(entry.file_name()))?;
        }
        let remaining = fs::read_dir(source)?.collect::<Result<Vec<_>, _>>()?;
        if remaining.is_empty() {
            fs::remove_dir(source)?;
        }
        return Ok(());
    }

    eprintln!(
        "Preserving legacy AniPing data at {} because {} already exists",
        source.display(),
        destination.display()
    );
    Ok(())
}

/// Opens an external link in the system browser after validating that it is a
/// safe `https` URL. The WebView never gets direct opener permissions.
#[tauri::command]
fn open_external_url(app: tauri::AppHandle, url: String) -> Result<(), String> {
    let parsed = url_guard::validate_external_url(&url)
        .map_err(|reason| format!("Invalid URL: {reason}"))?;

    app.opener()
        .open_url(parsed.as_str(), None::<&str>)
        .map_err(|error| {
            eprintln!("Failed to open external URL: {error}");
            "Could not open the link".to_owned()
        })
}

/// Updates the interval of the Rust-side check timer.
#[tauri::command]
fn set_check_interval(app: AppHandle, minutes: u64) -> Result<(), String> {
    let valid = scheduler::validate_check_interval(minutes).map_err(str::to_owned)?;
    let Some(state) = app.try_state::<CheckScheduler>() else {
        eprintln!("Check scheduler state is unavailable");
        return Err("Check scheduler is unavailable".to_owned());
    };
    state.set_interval(valid);
    Ok(())
}

#[tauri::command]
fn set_tray_language(app: AppHandle, language: String) -> Result<(), String> {
    if !["en-US", "pt-BR"].contains(&language.as_str()) {
        return Err("Unsupported app language".to_owned());
    }
    if let Some(items) = app.try_state::<TrayItems>() {
        items.set_language(&language).map_err(|error| {
            eprintln!("Failed to update tray language: {error}");
            "Could not update tray language".to_owned()
        })?;
    }
    Ok(())
}

#[cfg(target_os = "linux")]
const NOTIFICATION_ICON: &[u8] = include_bytes!("../icons/128x128.png");

#[cfg(target_os = "linux")]
fn write_notification_icon(directory: &Path) -> io::Result<std::path::PathBuf> {
    fs::create_dir_all(directory)?;
    let path = directory.join("notification-icon.png");
    if fs::read(&path).ok().as_deref() != Some(NOTIFICATION_ICON) {
        fs::write(&path, NOTIFICATION_ICON)?;
    }
    Ok(path)
}

/// Shows a native episode notification. The WebView has no direct
/// notification plugin permission.
#[tauri::command]
fn notify_episode(app: AppHandle, title: String, body: String) -> Result<(), String> {
    let valid_title =
        text_guard::validate_notification_text(&title, text_guard::MAX_NOTIFICATION_TITLE_CHARS)
            .map_err(|reason| format!("Invalid notification: {reason}"))?;
    let valid_body =
        text_guard::validate_notification_text(&body, text_guard::MAX_NOTIFICATION_BODY_CHARS)
            .map_err(|reason| format!("Invalid notification: {reason}"))?;

    show_notification(&app, valid_title, valid_body)
}

#[cfg(target_os = "linux")]
fn show_notification(app: &AppHandle, title: &str, body: &str) -> Result<(), String> {
    let icon = app
        .path()
        .app_cache_dir()
        .ok()
        .and_then(|directory| write_notification_icon(&directory).ok())
        .and_then(|path| path.to_str().map(str::to_owned))
        .unwrap_or_else(|| "aniping".to_owned());

    let mut notification = notify_rust::Notification::new();
    notification
        .appname("AniPing")
        .summary(title)
        .body(body)
        .icon(&icon);
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(error) = notification.show() {
            eprintln!("Failed to show notification: {error}");
        }
    });
    Ok(())
}

/// Windows toasts use the installed Start menu shortcut's AppUserModelID for
/// the app name and icon, so the notification plugin supplies those through
/// the bundle identifier.
#[cfg(not(target_os = "linux"))]
fn show_notification(app: &AppHandle, title: &str, body: &str) -> Result<(), String> {
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|error| {
            eprintln!("Failed to show notification: {error}");
            "Could not show notification".to_owned()
        })
}

#[tauri::command]
fn show_main_window(app: AppHandle) -> Result<(), String> {
    reveal_main_window(&app)
}

/// Enables or disables starting AniPing with the system session. The entry
/// starts the app with `--hidden`.
#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<(), String> {
    let manager = app.autolaunch();
    let result = if enabled {
        manager.enable()
    } else {
        manager.disable()
    };
    result.map_err(|error| {
        eprintln!("Failed to update autostart: {error}");
        "Could not update autostart".to_owned()
    })
}

#[tauri::command]
fn is_autostart_enabled(app: AppHandle) -> Result<bool, String> {
    app.autolaunch().is_enabled().map_err(|error| {
        eprintln!("Failed to read autostart state: {error}");
        "Could not read autostart state".to_owned()
    })
}

fn reveal_main_window(app: &AppHandle) -> Result<(), String> {
    let Some(window) = app.get_webview_window("main") else {
        eprintln!("Main window not found");
        return Err("Main window is unavailable".to_owned());
    };
    if let Err(error) = window.show() {
        eprintln!("Failed to show main window: {error}");
        return Err("Could not show main window".to_owned());
    }
    if let Err(error) = window.unminimize() {
        eprintln!("Failed to unminimize main window: {error}");
    }
    if let Err(error) = window.set_focus() {
        eprintln!("Failed to focus main window: {error}");
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let tray_ready = Arc::new(AtomicBool::new(false));
    let tray_ready_setup = Arc::clone(&tray_ready);

    let builder = tauri::Builder::default()
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations(DATABASE_URL, migrations())
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ))
        .invoke_handler(tauri::generate_handler![
            open_external_url,
            series_groups::replace_automatic_series_groups,
            series_groups::replace_series_groups,
            set_check_interval,
            set_tray_language,
            notify_episode,
            show_main_window,
            set_autostart,
            is_autostart_enabled,
            backup::export_backup,
            backup::import_backup,
            backup::open_backup_directory,
            updater::get_update_context,
            updater::check_update,
            updater::download_update,
            updater::cancel_update_download,
            updater::install_update
        ])
        .setup(move |app| {
            let legacy_directory = app.path().config_dir()?.join(LEGACY_APP_CONFIG_DIRECTORY);
            let current_directory = app.path().app_config_dir()?;
            migrate_legacy_app_config(&legacy_directory, &current_directory)?;

            let scheduler = CheckScheduler::start(app.handle().clone());
            app.manage(scheduler);
            app.manage(updater::UpdateState::default());
            updater::cleanup_stale_downloads(app.handle());

            match tray::build(app) {
                Ok(items) => {
                    app.manage(items);
                    tray_ready_setup.store(true, Ordering::SeqCst);
                }
                Err(error) => eprintln!("Tray icon unavailable: {error}"),
            }

            let start_hidden = std::env::args().any(|arg| arg == "--hidden")
                && tray_ready_setup.load(Ordering::SeqCst);
            if let Some(window) = app.get_webview_window("main") {
                if start_hidden {
                    if let Err(error) = window.hide() {
                        eprintln!("Failed to hide main window at startup: {error}");
                    }
                } else {
                    if let Err(error) = window.show() {
                        eprintln!("Failed to show main window at startup: {error}");
                    }
                    if let Err(error) = window.set_focus() {
                        eprintln!("Failed to focus main window at startup: {error}");
                    }
                }
            }
            Ok(())
        })
        .on_window_event(move |window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event
                && window.label() == "main"
                && tray_ready.load(Ordering::SeqCst)
            {
                api.prevent_close();
                if let Err(error) = window.hide() {
                    eprintln!("Failed to hide main window: {error}");
                }
            }
        });

    if let Err(error) = builder.run(tauri::generate_context!()) {
        eprintln!("AniPing failed to start: {error}");
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    use super::migrate_legacy_app_config;

    fn temporary_directory() -> PathBuf {
        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system clock is after unix epoch")
            .as_nanos();
        std::env::temp_dir().join(format!(
            "aniping-config-migration-{}-{timestamp}",
            std::process::id()
        ))
    }

    #[test]
    fn moves_old_database_and_backups_to_the_new_app_directory() {
        let root = temporary_directory();
        let legacy = root.join("com.animetrack.desktop");
        let current = root.join("com.aniping.desktop");
        fs::create_dir_all(legacy.join("backups")).expect("create legacy app data");
        fs::write(legacy.join("animetrack.db"), "database").expect("write old database");
        fs::write(legacy.join("backups/backup.json"), "backup").expect("write old backup");

        migrate_legacy_app_config(&legacy, &current).expect("migrate app data");

        assert_eq!(
            fs::read_to_string(current.join("aniping.db")).expect("read migrated database"),
            "database"
        );
        assert_eq!(
            fs::read_to_string(current.join("backups/backup.json")).expect("read migrated backup"),
            "backup"
        );
        assert!(!legacy.exists());
        fs::remove_dir_all(root).expect("remove temporary app data");
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn writes_and_refreshes_the_cached_notification_icon() {
        let cache = temporary_directory();
        let icon = super::write_notification_icon(&cache).expect("write notification icon");
        assert_eq!(
            fs::read(&icon).expect("read notification icon"),
            include_bytes!("../icons/128x128.png")
        );

        fs::write(&icon, "stale").expect("corrupt cached notification icon");
        assert_eq!(
            super::write_notification_icon(&cache).expect("refresh notification icon"),
            icon
        );
        assert_eq!(
            fs::read(&icon).expect("read refreshed notification icon"),
            include_bytes!("../icons/128x128.png")
        );

        fs::remove_dir_all(cache).expect("remove temporary notification icon cache");
    }

    #[test]
    fn preserves_legacy_files_when_the_new_directory_has_conflicts() {
        let root = temporary_directory();
        let legacy = root.join("com.animetrack.desktop");
        let current = root.join("com.aniping.desktop");
        fs::create_dir_all(&legacy).expect("create legacy app data");
        fs::create_dir_all(&current).expect("create current app data");
        fs::write(legacy.join("animetrack.db"), "old database").expect("write old database");
        fs::write(current.join("aniping.db"), "current database").expect("write current database");

        migrate_legacy_app_config(&legacy, &current).expect("migrate app data");

        assert_eq!(
            fs::read_to_string(current.join("aniping.db")).expect("read current database"),
            "current database"
        );
        assert_eq!(
            fs::read_to_string(legacy.join("animetrack.db")).expect("read legacy database"),
            "old database"
        );
        fs::remove_dir_all(root).expect("remove temporary app data");
    }
}
