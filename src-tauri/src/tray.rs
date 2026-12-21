use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{App, AppHandle};

use crate::{reveal_main_window, scheduler};

const TRAY_ID: &str = "aniping-tray";
const MENU_OPEN: &str = "tray-open";
const MENU_CHECK_NOW: &str = "tray-check-now";
const MENU_QUIT: &str = "tray-quit";

/// Creates the tray icon with Open, Check now and Quit. Native menu labels live
/// here because the tray is built by the Rust host before the WebView loads.
pub struct TrayItems {
    open: MenuItem<tauri::Wry>,
    check_now: MenuItem<tauri::Wry>,
    quit: MenuItem<tauri::Wry>,
}

impl TrayItems {
    pub fn set_language(&self, language: &str) -> Result<(), String> {
        let (open, check_now, quit) = match language {
            "en-US" => ("Open", "Check now", "Quit"),
            "pt-BR" => ("Abrir", "Verificar agora", "Sair"),
            _ => return Err("Unsupported app language".to_owned()),
        };
        self.open
            .set_text(open)
            .map_err(|error| error.to_string())?;
        self.check_now
            .set_text(check_now)
            .map_err(|error| error.to_string())?;
        self.quit
            .set_text(quit)
            .map_err(|error| error.to_string())?;
        Ok(())
    }
}

pub fn build(app: &App) -> tauri::Result<TrayItems> {
    let open = MenuItem::with_id(app, MENU_OPEN, "Open", true, None::<&str>)?;
    let check_now = MenuItem::with_id(app, MENU_CHECK_NOW, "Check now", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, MENU_QUIT, "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &check_now, &quit])?;

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip("AniPing")
        .show_menu_on_left_click(false)
        .on_menu_event(handle_menu_event)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                open_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(TrayItems {
        open,
        check_now,
        quit,
    })
}

fn handle_menu_event(app: &AppHandle, event: tauri::menu::MenuEvent) {
    match event.id().as_ref() {
        MENU_OPEN => open_window(app),
        MENU_CHECK_NOW => scheduler::emit_check_event(app),
        MENU_QUIT => app.exit(0),
        _ => {}
    }
}

fn open_window(app: &AppHandle) {
    if let Err(error) = reveal_main_window(app) {
        eprintln!("Failed to open main window from tray: {error}");
    }
}
