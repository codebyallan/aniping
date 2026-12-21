mod migrations;
mod url_guard;

use tauri_plugin_autostart::MacosLauncher;
use tauri_plugin_opener::OpenerExt;

use crate::migrations::{DATABASE_URL, migrations};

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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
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
        .invoke_handler(tauri::generate_handler![open_external_url]);

    if let Err(error) = builder.run(tauri::generate_context!()) {
        eprintln!("AnimeTrack failed to start: {error}");
        std::process::exit(1);
    }
}
