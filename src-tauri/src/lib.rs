mod migrations;

use tauri_plugin_autostart::MacosLauncher;

use crate::migrations::{DATABASE_URL, migrations};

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
        ));

    if let Err(error) = builder.run(tauri::generate_context!()) {
        eprintln!("AnimeTrack failed to start: {error}");
        std::process::exit(1);
    }
}
