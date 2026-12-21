use std::time::Duration;

use tauri::{AppHandle, Emitter};
use tokio::sync::watch;

/// Event emitted by the Rust timer and the tray "check now" item. The WebView
/// listens for it and runs the actual check (D8).
pub const CHECK_EVENT: &str = "aniping://check";
pub const DEFAULT_CHECK_INTERVAL_MINUTES: u64 = 60;

const ALLOWED_INTERVAL_MINUTES: [u64; 7] = [15, 30, 60, 180, 360, 720, 1440];

/// Keeps the Rust timer in sync with the check interval setting. Runtime input
/// is validated against the same options the frontend exposes.
pub fn validate_check_interval(minutes: u64) -> Result<u64, &'static str> {
    if ALLOWED_INTERVAL_MINUTES.contains(&minutes) {
        Ok(minutes)
    } else {
        Err("Unsupported check interval")
    }
}

pub struct CheckScheduler {
    sender: watch::Sender<u64>,
}

impl CheckScheduler {
    pub fn start(app: AppHandle) -> Self {
        let (sender, receiver) = watch::channel(DEFAULT_CHECK_INTERVAL_MINUTES);
        tauri::async_runtime::spawn(run_timer(app, receiver));
        Self { sender }
    }

    pub fn set_interval(&self, minutes: u64) {
        self.sender.send_replace(minutes);
    }
}

pub fn emit_check_event(app: &AppHandle) {
    if let Err(error) = app.emit(CHECK_EVENT, ()) {
        eprintln!("Failed to emit check event: {error}");
    }
}

async fn run_timer(app: AppHandle, mut receiver: watch::Receiver<u64>) {
    loop {
        let minutes = *receiver.borrow();
        let sleep = tokio::time::sleep(Duration::from_secs(minutes * 60));
        tokio::pin!(sleep);

        tokio::select! {
            () = &mut sleep => emit_check_event(&app),
            changed = receiver.changed() => {
                if changed.is_err() {
                    break;
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::validate_check_interval;

    #[test]
    fn accepts_supported_intervals() {
        for minutes in [15, 30, 60, 180, 360, 720, 1440] {
            assert_eq!(validate_check_interval(minutes), Ok(minutes));
        }
    }

    #[test]
    fn rejects_unsupported_intervals() {
        for minutes in [0, 1, 14, 16, 45, 120, 1441, 100_000] {
            assert!(validate_check_interval(minutes).is_err());
        }
    }
}
