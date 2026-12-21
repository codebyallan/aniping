use url::Url;

/// Same ceiling as the frontend URL validator.
pub const MAX_URL_LENGTH: usize = 2048;

/// Validates a URL before handing it to the operating system opener.
///
/// Rules: absolute `https` URL, no embedded credentials, a non-empty host, no
/// whitespace or control characters and a bounded length.
pub fn validate_external_url(raw: &str) -> Result<Url, &'static str> {
    if raw.is_empty() || raw.chars().count() > MAX_URL_LENGTH {
        return Err("URL length is invalid");
    }
    if raw
        .chars()
        .any(|character| character.is_control() || character.is_whitespace())
    {
        return Err("URL must not contain whitespace or control characters");
    }

    let parsed = Url::parse(raw).map_err(|_| "URL is not valid")?;
    if parsed.scheme() != "https" {
        return Err("Only https URLs are allowed");
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("URL must not contain credentials");
    }
    if parsed.host_str().map(str::is_empty).unwrap_or(true) {
        return Err("URL must have a host");
    }

    Ok(parsed)
}

#[cfg(test)]
mod tests {
    use super::{MAX_URL_LENGTH, validate_external_url};

    #[test]
    fn accepts_https_urls() {
        for raw in [
            "https://anilist.co/anime/21",
            "https://www.crunchyroll.com/watch/G8WUNGWKG/episode-12",
            "https://example.com/path?q=1#section",
            "https://sub.domain.example.org:8443/watch",
        ] {
            let parsed = validate_external_url(raw);
            assert!(parsed.is_ok(), "expected {raw} to be accepted");
            if let Ok(url) = parsed {
                assert_eq!(url.scheme(), "https");
            }
        }
    }

    #[test]
    fn rejects_unsafe_urls() {
        let too_long = format!("https://example.com/{}", "a".repeat(MAX_URL_LENGTH));
        let cases = [
            ("http scheme", "http://www.crunchyroll.com/watch/abc"),
            ("javascript scheme", "javascript:alert(1)"),
            ("file scheme", "file:///etc/passwd"),
            ("data scheme", "data:text/html,<script>alert(1)</script>"),
            ("ftp scheme", "ftp://example.com/file"),
            ("credentials", "https://user:secret@example.com/watch"),
            ("username only", "https://user@example.com/watch"),
            ("leading space", " https://example.com/watch"),
            ("inner space", "https://example.com/a b"),
            ("newline", "https://example.com/watch\n"),
            ("empty", ""),
            ("no host", "https://"),
            ("relative", "/watch/123"),
            ("too long", too_long.as_str()),
        ];

        for (label, raw) in cases {
            assert!(
                validate_external_url(raw).is_err(),
                "expected {label} to be rejected"
            );
        }
    }
}
