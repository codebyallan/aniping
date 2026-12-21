pub const MAX_NOTIFICATION_TITLE_CHARS: usize = 300;
pub const MAX_NOTIFICATION_BODY_CHARS: usize = 500;

/// Validates text passed from the WebView before it reaches the OS
/// notification service.
pub fn validate_notification_text(raw: &str, max_chars: usize) -> Result<&str, &'static str> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Notification text must not be empty");
    }
    if trimmed.chars().count() > max_chars {
        return Err("Notification text is too long");
    }
    if trimmed.chars().any(char::is_control) {
        return Err("Notification text must not contain control characters");
    }
    Ok(trimmed)
}

#[cfg(test)]
mod tests {
    use super::{
        MAX_NOTIFICATION_BODY_CHARS, MAX_NOTIFICATION_TITLE_CHARS, validate_notification_text,
    };

    #[test]
    fn trims_and_accepts_plain_text() {
        assert_eq!(
            validate_notification_text("  One Piece  ", MAX_NOTIFICATION_TITLE_CHARS),
            Ok("One Piece")
        );
        let japanese = "ワンピース 第1182話";
        assert_eq!(
            validate_notification_text(japanese, MAX_NOTIFICATION_BODY_CHARS),
            Ok(japanese)
        );
    }

    #[test]
    fn rejects_empty_long_and_control_text() {
        assert!(validate_notification_text("   ", MAX_NOTIFICATION_TITLE_CHARS).is_err());
        let too_long = "a".repeat(MAX_NOTIFICATION_BODY_CHARS + 1);
        assert!(validate_notification_text(&too_long, MAX_NOTIFICATION_BODY_CHARS).is_err());
        assert!(validate_notification_text("title\nbody", MAX_NOTIFICATION_TITLE_CHARS).is_err());
        assert!(validate_notification_text("title\0body", MAX_NOTIFICATION_TITLE_CHARS).is_err());
    }
}
