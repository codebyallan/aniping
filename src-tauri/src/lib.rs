mod backup;
mod migrations;
mod scheduler;
mod text_guard;
mod tray;
mod url_guard;

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{AppHandle, Manager, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as AutostartExt};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;

use crate::migrations::{DATABASE_URL, migrations};
use crate::scheduler::CheckScheduler;
use crate::tray::TrayItems;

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

    app.notification()
        .builder()
        .title(valid_title)
        .body(valid_body)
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
            set_check_interval,
            set_tray_language,
            notify_episode,
            show_main_window,
            set_autostart,
            is_autostart_enabled,
            backup::export_backup,
            backup::import_backup,
            backup::open_backup_directory
        ])
        .setup(move |app| {
            let scheduler = CheckScheduler::start(app.handle().clone());
            app.manage(scheduler);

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
