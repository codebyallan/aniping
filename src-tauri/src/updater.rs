use std::collections::HashMap;
use std::ffi::OsString;
use std::fs::OpenOptions as StdOpenOptions;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Once};
use std::time::{Duration, Instant};

use semver::Version;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use url::Url;

const REPO: &str = "codebyallan/aniping";
const MANIFEST_URL: &str =
    "https://github.com/codebyallan/aniping/releases/latest/download/latest.json";
const RELEASE_API_URL: &str = "https://api.github.com/repos/codebyallan/aniping/releases/latest";
const RELEASE_PAGE_PREFIX: &str = "https://github.com/codebyallan/aniping/releases/tag/";
const RELEASE_DOWNLOAD_PREFIX: &str = "https://github.com/codebyallan/aniping/releases/download/";
const RELEASES_PAGE_URL: &str = "https://github.com/codebyallan/aniping/releases/latest";
const MAX_MANIFEST_BYTES: usize = 512 * 1024;
const MAX_UPDATE_BYTES: u64 = 512 * 1024 * 1024;
const MAX_NOTES_CHARS: usize = 20_000;
const CHECK_TIMEOUT: Duration = Duration::from_secs(30);
const DOWNLOAD_READ_TIMEOUT: Duration = Duration::from_secs(30);
const PROGRESS_INTERVAL: Duration = Duration::from_millis(200);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum InstallKind {
    #[cfg_attr(not(target_os = "windows"), allow(dead_code))]
    WindowsNsis,
    #[cfg_attr(not(target_os = "linux"), allow(dead_code))]
    #[serde(rename = "appimage")]
    AppImage,
    #[cfg_attr(not(target_os = "linux"), allow(dead_code))]
    Deb,
    #[cfg_attr(not(target_os = "linux"), allow(dead_code))]
    Rpm,
    #[cfg_attr(not(target_os = "linux"), allow(dead_code))]
    Pacman,
    Development,
    #[cfg_attr(target_os = "windows", allow(dead_code))]
    Unsupported,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateContext {
    pub current_version: String,
    pub os: String,
    pub arch: String,
    pub install_kind: InstallKind,
    pub can_install: bool,
    pub releases_url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAsset {
    pub name: String,
    pub size: u64,
    pub sha256: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheck {
    pub current_version: String,
    pub latest_version: String,
    pub available: bool,
    pub notes: String,
    pub release_url: String,
    pub asset: Option<UpdateAsset>,
    pub can_install: bool,
    pub downloaded_version: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgress {
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadResult {
    pub version: String,
    pub file_name: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallResult {
    pub restarting: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateError {
    pub code: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

impl UpdateError {
    fn code(code: &str) -> Self {
        Self {
            code: code.to_owned(),
            detail: None,
        }
    }

    fn new(code: &str, detail: impl Into<String>) -> Self {
        let detail: String = detail.into().chars().take(500).collect();
        Self {
            code: code.to_owned(),
            detail: if detail.is_empty() {
                None
            } else {
                Some(detail)
            },
        }
    }
}

impl std::fmt::Display for UpdateError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match &self.detail {
            Some(detail) => write!(formatter, "{}: {detail}", self.code),
            None => formatter.write_str(&self.code),
        }
    }
}

impl std::error::Error for UpdateError {}

#[derive(Debug, Clone)]
struct DownloadedUpdate {
    version: Version,
    version_text: String,
    kind: InstallKind,
    file_name: String,
    path: PathBuf,
    size: u64,
    sha256: String,
}

#[derive(Default)]
pub struct UpdateState {
    inner: tokio::sync::Mutex<UpdateStateInner>,
}

#[derive(Default)]
struct UpdateStateInner {
    downloaded: Option<DownloadedUpdate>,
    download_cancel: Option<Arc<AtomicBool>>,
    installing: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateManifest {
    schema: u32,
    version: String,
    tag: String,
    #[serde(default)]
    notes: String,
    release_url: String,
    assets: HashMap<String, ManifestAsset>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManifestAsset {
    name: String,
    url: String,
    size: u64,
    sha256: String,
}

#[derive(Debug, Clone, Deserialize)]
struct GithubRelease {
    tag_name: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    assets: Vec<GithubAsset>,
}

#[derive(Debug, Clone, Deserialize)]
struct GithubAsset {
    name: String,
    browser_download_url: String,
    size: u64,
    #[serde(default)]
    digest: Option<String>,
}

#[derive(Debug, Clone)]
struct DownloadAsset {
    name: String,
    url: String,
    size: u64,
    sha256: String,
}

struct ResolvedUpdate {
    context: UpdateContext,
    check: UpdateCheck,
    download: Option<DownloadAsset>,
}

/// Opens an external link in the system browser after validating that it is a
/// safe `https` URL. The WebView never gets direct opener permissions.
#[tauri::command]
pub async fn get_update_context(app: AppHandle) -> Result<UpdateContext, UpdateError> {
    Ok(build_context(&app).await)
}

#[tauri::command]
pub async fn check_update(
    app: AppHandle,
    state: State<'_, UpdateState>,
) -> Result<UpdateCheck, UpdateError> {
    let mut resolved = resolve_update(&app).await?;
    let guard = state.inner.lock().await;
    if let Some(downloaded) = &guard.downloaded
        && resolved.check.available
        && downloaded.version_text == resolved.check.latest_version
    {
        resolved.check.downloaded_version = Some(downloaded.version_text.clone());
    }
    Ok(resolved.check)
}

#[tauri::command]
pub async fn download_update(
    app: AppHandle,
    state: State<'_, UpdateState>,
    on_progress: Channel<DownloadProgress>,
) -> Result<DownloadResult, UpdateError> {
    let cancel = Arc::new(AtomicBool::new(false));
    {
        let mut guard = state.inner.lock().await;
        if guard.installing || guard.download_cancel.is_some() {
            return Err(UpdateError::code("busy"));
        }
        guard.download_cancel = Some(Arc::clone(&cancel));
    }

    let result = download_update_inner(&app, cancel, &on_progress).await;
    let mut guard = state.inner.lock().await;
    guard.download_cancel = None;
    match result {
        Ok(downloaded) => {
            guard.downloaded = Some(downloaded.clone());
            Ok(DownloadResult {
                version: downloaded.version_text,
                file_name: downloaded.file_name,
                size: downloaded.size,
            })
        }
        Err(error) => Err(error),
    }
}

#[tauri::command]
pub async fn cancel_update_download(state: State<'_, UpdateState>) -> Result<(), UpdateError> {
    let guard = state.inner.lock().await;
    if let Some(cancel) = &guard.download_cancel {
        cancel.store(true, Ordering::SeqCst);
    }
    Ok(())
}

#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    state: State<'_, UpdateState>,
    version: String,
) -> Result<InstallResult, UpdateError> {
    let requested = Version::parse(version.trim())
        .map_err(|_| UpdateError::new("invalidVersion", "Update version is invalid"))?;
    let downloaded = {
        let mut guard = state.inner.lock().await;
        if guard.installing {
            return Err(UpdateError::code("busy"));
        }
        let Some(downloaded) = guard.downloaded.clone() else {
            return Err(UpdateError::code("noDownloadedUpdate"));
        };
        if downloaded.version != requested {
            return Err(UpdateError::code("noDownloadedUpdate"));
        }
        guard.installing = true;
        downloaded
    };

    match perform_install(&app, &downloaded).await {
        Ok(()) => Ok(InstallResult { restarting: true }),
        Err(error) => {
            if install_failure_invalidates_download(&error) {
                // Keep `installing` set while removing the file so a concurrent
                // download cannot reuse the path before the state is cleared.
                let _ = tokio::fs::remove_file(&downloaded.path).await;
                let mut guard = state.inner.lock().await;
                guard.installing = false;
                if guard.downloaded.as_ref().is_some_and(|entry| {
                    entry.version == downloaded.version && entry.path == downloaded.path
                }) {
                    guard.downloaded = None;
                }
            } else {
                state.inner.lock().await.installing = false;
            }
            Err(error)
        }
    }
}

fn install_failure_invalidates_download(error: &UpdateError) -> bool {
    matches!(
        error.code.as_str(),
        "noDownloadedUpdate" | "checksumMismatch"
    )
}

fn installable_kind(kind: InstallKind) -> bool {
    matches!(
        kind,
        InstallKind::WindowsNsis
            | InstallKind::AppImage
            | InstallKind::Deb
            | InstallKind::Rpm
            | InstallKind::Pacman
    )
}

fn asset_key(os: &str, arch: &str, kind: InstallKind) -> Option<&'static str> {
    if arch != "x86_64" {
        return None;
    }
    match (os, kind) {
        ("windows", InstallKind::WindowsNsis) => Some("windows-x86_64-nsis"),
        ("linux", InstallKind::AppImage) => Some("linux-x86_64-appimage"),
        ("linux", InstallKind::Deb) => Some("linux-x86_64-deb"),
        ("linux", InstallKind::Rpm) => Some("linux-x86_64-rpm"),
        ("linux", InstallKind::Pacman) => Some("linux-x86_64-pacman"),
        _ => None,
    }
}

fn os_name() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "linux") {
        "linux"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else {
        "other"
    }
}

async fn build_context(app: &AppHandle) -> UpdateContext {
    let os = os_name().to_owned();
    let arch = std::env::consts::ARCH.to_owned();
    let kind = detect_install_kind().await;
    let can_install = installable_kind(kind) && asset_key(&os, &arch, kind).is_some();
    UpdateContext {
        current_version: app.package_info().version.to_string(),
        os,
        arch,
        install_kind: kind,
        can_install,
        releases_url: RELEASES_PAGE_URL.to_owned(),
    }
}

async fn detect_install_kind() -> InstallKind {
    if cfg!(debug_assertions) {
        return InstallKind::Development;
    }
    #[cfg(target_os = "windows")]
    {
        InstallKind::WindowsNsis
    }
    #[cfg(target_os = "linux")]
    {
        detect_linux_install_kind().await
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        InstallKind::Unsupported
    }
}

#[cfg(target_os = "linux")]
async fn detect_linux_install_kind() -> InstallKind {
    if std::env::var_os("APPIMAGE")
        .map(PathBuf::from)
        .is_some_and(|path| path.is_file())
    {
        return InstallKind::AppImage;
    }
    let Ok(executable) = std::env::current_exe() else {
        return InstallKind::Unsupported;
    };
    let executable = executable.to_string_lossy().into_owned();
    if probe_command("/usr/bin/dpkg-query", &["-S", &executable]).await {
        return InstallKind::Deb;
    }
    if probe_command("/usr/bin/rpm", &["-qf", &executable]).await {
        return InstallKind::Rpm;
    }
    if probe_command("/usr/bin/pacman", &["-Qqo", &executable]).await {
        return InstallKind::Pacman;
    }
    InstallKind::Unsupported
}

#[cfg(target_os = "linux")]
async fn probe_command(program: &str, args: &[&str]) -> bool {
    let Ok(Ok(output)) = tokio::time::timeout(
        Duration::from_secs(5),
        tokio::process::Command::new(program).args(args).output(),
    )
    .await
    else {
        return false;
    };
    output.status.success() && !String::from_utf8_lossy(&output.stdout).trim().is_empty()
}

fn http_client() -> Result<reqwest::Client, UpdateError> {
    static PROVIDER: Once = Once::new();
    PROVIDER.call_once(|| {
        #[allow(deprecated)]
        let provider = rustls::crypto::ring::default_provider();
        let _ = provider.install_default();
    });
    reqwest::Client::builder()
        .user_agent(format!("AniPing/{}", env!("CARGO_PKG_VERSION")))
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(DOWNLOAD_READ_TIMEOUT)
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= 6 {
                return attempt.error("too many redirects");
            }
            if is_allowed_update_url(attempt.url()) {
                attempt.follow()
            } else {
                attempt.error("redirect to an untrusted URL")
            }
        }))
        .build()
        .map_err(|error| {
            UpdateError::new(
                "networkUnavailable",
                format!("Could not create HTTP client: {error}"),
            )
        })
}

fn is_allowed_update_url(url: &Url) -> bool {
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
    {
        return false;
    }
    match url.host_str() {
        Some("github.com") => url.path().starts_with(&format!("/{REPO}/")),
        Some("api.github.com") => url.path().starts_with(&format!("/repos/{REPO}/releases/")),
        Some(host) => host.ends_with(".githubusercontent.com"),
        None => false,
    }
}

fn is_allowed_update_url_str(raw: &str) -> bool {
    Url::parse(raw)
        .map(|url| is_allowed_update_url(&url))
        .unwrap_or(false)
}

async fn fetch_optional(
    client: &reqwest::Client,
    url: &str,
    limit: usize,
    github_api: bool,
) -> Result<Option<Vec<u8>>, UpdateError> {
    if !is_allowed_update_url_str(url) {
        return Err(UpdateError::new(
            "invalidResponse",
            "Update URL is not trusted",
        ));
    }
    let mut request = client.get(url);
    if github_api {
        request = request.header("Accept", "application/vnd.github+json");
    }
    let response = tokio::time::timeout(CHECK_TIMEOUT, request.send())
        .await
        .map_err(|_| UpdateError::code("networkUnavailable"))?
        .map_err(|error| UpdateError::new("networkUnavailable", error.to_string()))?;
    let status = response.status();
    if status == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    if !status.is_success() {
        return Err(UpdateError::new(
            "invalidResponse",
            format!("Update server returned HTTP {}", status.as_u16()),
        ));
    }
    if response
        .content_length()
        .is_some_and(|length| length > limit as u64)
    {
        return Err(UpdateError::new(
            "sizeExceeded",
            "Update response is too large",
        ));
    }

    let mut response = response;
    let mut body = Vec::new();
    loop {
        let chunk = tokio::time::timeout(CHECK_TIMEOUT, response.chunk())
            .await
            .map_err(|_| UpdateError::code("networkUnavailable"))?
            .map_err(|error| UpdateError::new("networkUnavailable", error.to_string()))?;
        let Some(chunk) = chunk else {
            break;
        };
        if body.len().saturating_add(chunk.len()) > limit {
            return Err(UpdateError::new(
                "sizeExceeded",
                "Update response is too large",
            ));
        }
        body.extend_from_slice(&chunk);
    }
    Ok(Some(body))
}

async fn resolve_update(app: &AppHandle) -> Result<ResolvedUpdate, UpdateError> {
    let context = build_context(app).await;
    let current = Version::parse(&context.current_version)
        .map_err(|_| UpdateError::new("invalidVersion", "Current app version is invalid"))?;
    let client = http_client()?;
    match fetch_optional(&client, MANIFEST_URL, MAX_MANIFEST_BYTES, false).await? {
        Some(body) => resolve_manifest(&current, &context, &body),
        None => {
            let body = fetch_optional(&client, RELEASE_API_URL, MAX_MANIFEST_BYTES, true)
                .await?
                .ok_or_else(|| {
                    UpdateError::new("invalidResponse", "No published release was found")
                })?;
            resolve_github_release(&current, &context, &body)
        }
    }
}

fn sanitize_notes(raw: &str) -> String {
    raw.chars()
        .filter(|character| *character != '\0')
        .take(MAX_NOTES_CHARS)
        .collect()
}

fn normalize_sha256(raw: &str) -> Option<String> {
    if raw.len() != 64 || !raw.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return None;
    }
    Some(raw.to_ascii_lowercase())
}

fn parse_github_digest(raw: &str) -> Option<String> {
    raw.strip_prefix("sha256:").and_then(normalize_sha256)
}

fn safe_asset_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 200
        && !name.starts_with('.')
        && name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-' | b'+'))
}

fn asset_name_matches_key(key: &str, name: &str) -> bool {
    match key {
        "windows-x86_64-nsis" => {
            name.ends_with("-setup.exe") && name.to_ascii_lowercase().contains("aniping")
        }
        "linux-x86_64-appimage" => name.ends_with(".AppImage"),
        "linux-x86_64-deb" => name.ends_with(".deb"),
        "linux-x86_64-rpm" => name.ends_with(".rpm"),
        "linux-x86_64-pacman" => name.ends_with(".pkg.tar.zst"),
        _ => false,
    }
}

fn validate_asset_fields(
    tag: &str,
    key: &str,
    name: &str,
    url: &str,
    size: u64,
    sha256: &str,
) -> Result<(String, String), UpdateError> {
    if !safe_asset_name(name) || !asset_name_matches_key(key, name) {
        return Err(UpdateError::new(
            "invalidResponse",
            "Update asset name is invalid",
        ));
    }
    if size == 0 || size > MAX_UPDATE_BYTES {
        return Err(UpdateError::new(
            "invalidResponse",
            "Update asset size is invalid",
        ));
    }
    let expected_url = format!("{RELEASE_DOWNLOAD_PREFIX}{tag}/{name}");
    let parsed = Url::parse(url)
        .map_err(|_| UpdateError::new("invalidResponse", "Update asset URL is invalid"))?;
    if url != expected_url || !is_allowed_update_url(&parsed) {
        return Err(UpdateError::new(
            "invalidResponse",
            "Update asset URL is invalid",
        ));
    }
    let sha256 = normalize_sha256(sha256)
        .ok_or_else(|| UpdateError::new("invalidResponse", "Update checksum is invalid"))?;
    Ok((url.to_owned(), sha256))
}

fn resolve_manifest(
    current: &Version,
    context: &UpdateContext,
    body: &[u8],
) -> Result<ResolvedUpdate, UpdateError> {
    let manifest: UpdateManifest = serde_json::from_slice(body).map_err(|error| {
        UpdateError::new(
            "invalidResponse",
            format!("Invalid update manifest: {error}"),
        )
    })?;
    if manifest.schema != 1 {
        return Err(UpdateError::new(
            "invalidResponse",
            "Unsupported update manifest schema",
        ));
    }
    let version_text = manifest.version.trim();
    let latest = Version::parse(version_text)
        .map_err(|_| UpdateError::new("invalidResponse", "Update manifest version is invalid"))?;
    if manifest.tag != format!("v{version_text}") || latest.to_string() != version_text {
        return Err(UpdateError::new(
            "invalidResponse",
            "Update manifest version and tag do not match",
        ));
    }
    let expected_release_url = format!("{RELEASE_PAGE_PREFIX}{}", manifest.tag);
    if manifest.release_url != expected_release_url {
        return Err(UpdateError::new(
            "invalidResponse",
            "Update release URL is invalid",
        ));
    }

    let available = latest > *current;
    let mut check = UpdateCheck {
        current_version: current.to_string(),
        latest_version: version_text.to_owned(),
        available,
        notes: sanitize_notes(&manifest.notes),
        release_url: expected_release_url,
        asset: None,
        can_install: false,
        downloaded_version: None,
    };
    let mut download = None;

    if available
        && context.can_install
        && let Some(key) = asset_key(&context.os, &context.arch, context.install_kind)
        && let Some(asset) = manifest.assets.get(key)
    {
        let (url, sha256) = validate_asset_fields(
            &manifest.tag,
            key,
            &asset.name,
            &asset.url,
            asset.size,
            &asset.sha256,
        )?;
        check.asset = Some(UpdateAsset {
            name: asset.name.clone(),
            size: asset.size,
            sha256: Some(sha256.clone()),
        });
        check.can_install = true;
        download = Some(DownloadAsset {
            name: asset.name.clone(),
            url,
            size: asset.size,
            sha256,
        });
    }

    Ok(ResolvedUpdate {
        context: context.clone(),
        check,
        download,
    })
}

fn resolve_github_release(
    current: &Version,
    context: &UpdateContext,
    body: &[u8],
) -> Result<ResolvedUpdate, UpdateError> {
    let release: GithubRelease = serde_json::from_slice(body).map_err(|error| {
        UpdateError::new(
            "invalidResponse",
            format!("Invalid release response: {error}"),
        )
    })?;
    if release.draft || release.prerelease {
        return Err(UpdateError::new(
            "invalidResponse",
            "Latest release is not stable",
        ));
    }
    let version_text = release
        .tag_name
        .strip_prefix('v')
        .ok_or_else(|| UpdateError::new("invalidResponse", "Release tag is invalid"))?;
    let latest = Version::parse(version_text)
        .map_err(|_| UpdateError::new("invalidResponse", "Release version is invalid"))?;
    if latest.to_string() != version_text || latest.pre != semver::Prerelease::EMPTY {
        return Err(UpdateError::new(
            "invalidResponse",
            "Release version is invalid",
        ));
    }
    let tag = format!("v{version_text}");
    let release_url = format!("{RELEASE_PAGE_PREFIX}{tag}");
    let available = latest > *current;
    let mut check = UpdateCheck {
        current_version: current.to_string(),
        latest_version: version_text.to_owned(),
        available,
        notes: sanitize_notes(release.body.as_deref().unwrap_or("")),
        release_url,
        asset: None,
        can_install: false,
        downloaded_version: None,
    };
    let mut download = None;

    if available
        && context.can_install
        && let Some(key) = asset_key(&context.os, &context.arch, context.install_kind)
        && let Some(asset) = release
            .assets
            .iter()
            .find(|asset| safe_asset_name(&asset.name) && asset_name_matches_key(key, &asset.name))
    {
        if asset.size == 0 || asset.size > MAX_UPDATE_BYTES {
            return Err(UpdateError::new(
                "invalidResponse",
                "Update asset size is invalid",
            ));
        }
        let expected_url = format!("{RELEASE_DOWNLOAD_PREFIX}{tag}/{}", asset.name);
        if asset.browser_download_url != expected_url {
            return Err(UpdateError::new(
                "invalidResponse",
                "Update asset URL is invalid",
            ));
        }
        let sha256 = asset.digest.as_deref().and_then(parse_github_digest);
        check.asset = Some(UpdateAsset {
            name: asset.name.clone(),
            size: asset.size,
            sha256: sha256.clone(),
        });
        if let Some(sha256) = sha256 {
            check.can_install = true;
            download = Some(DownloadAsset {
                name: asset.name.clone(),
                url: expected_url,
                size: asset.size,
                sha256,
            });
        }
    }

    Ok(ResolvedUpdate {
        context: context.clone(),
        check,
        download,
    })
}

fn hex_encode(bytes: &[u8]) -> String {
    let mut output = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        use std::fmt::Write as _;
        let _ = write!(&mut output, "{byte:02x}");
    }
    output
}

async fn download_update_inner(
    app: &AppHandle,
    cancel: Arc<AtomicBool>,
    on_progress: &Channel<DownloadProgress>,
) -> Result<DownloadedUpdate, UpdateError> {
    let resolved = resolve_update(app).await?;
    if !resolved.check.available {
        return Err(UpdateError::code("noUpdateAvailable"));
    }
    let download = resolved.download.clone().ok_or_else(|| {
        UpdateError::new(
            "unsupportedInstall",
            "This update cannot be installed automatically",
        )
    })?;
    let version = Version::parse(&resolved.check.latest_version)
        .map_err(|_| UpdateError::new("invalidVersion", "Update version is invalid"))?;
    let directory = updates_directory(app)?;
    prepare_updates_directory(&directory)?;

    let part_path = directory.join(format!(".{}.part", download.name));
    let final_path = directory.join(&download.name);
    let _ = tokio::fs::remove_file(&part_path).await;
    let _ = tokio::fs::remove_file(&final_path).await;

    let mut options = StdOpenOptions::new();
    options.create_new(true).write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let std_file = options.open(&part_path).map_err(|error| {
        UpdateError::new(
            "downloadFailed",
            format!("Could not create the update file: {error}"),
        )
    })?;
    let mut file = tokio::fs::File::from_std(std_file);

    let downloaded = match stream_download(&download, &mut file, &cancel, on_progress).await {
        Ok(size) => {
            if let Err(error) = file.flush().await {
                drop(file);
                let _ = tokio::fs::remove_file(&part_path).await;
                return Err(UpdateError::new(
                    "downloadFailed",
                    format!("Could not finish writing the update: {error}"),
                ));
            }
            drop(file);
            if size != download.size {
                let _ = tokio::fs::remove_file(&part_path).await;
                return Err(UpdateError::new(
                    "sizeExceeded",
                    "Downloaded update size does not match the manifest",
                ));
            }
            if let Err(error) = tokio::fs::rename(&part_path, &final_path).await {
                let _ = tokio::fs::remove_file(&part_path).await;
                return Err(UpdateError::new(
                    "downloadFailed",
                    format!("Could not store the downloaded update: {error}"),
                ));
            }
            size
        }
        Err(error) => {
            drop(file);
            let _ = tokio::fs::remove_file(&part_path).await;
            return Err(error);
        }
    };

    cleanup_other_files(&directory, &download.name);

    Ok(DownloadedUpdate {
        version,
        version_text: resolved.check.latest_version,
        kind: resolved.context.install_kind,
        file_name: download.name.clone(),
        path: final_path,
        size: downloaded,
        sha256: download.sha256,
    })
}

async fn stream_download(
    asset: &DownloadAsset,
    file: &mut tokio::fs::File,
    cancel: &AtomicBool,
    on_progress: &Channel<DownloadProgress>,
) -> Result<u64, UpdateError> {
    if cancel.load(Ordering::SeqCst) {
        return Err(UpdateError::code("downloadCancelled"));
    }
    let client = http_client()?;
    let mut response = tokio::time::timeout(CHECK_TIMEOUT, client.get(&asset.url).send())
        .await
        .map_err(|_| UpdateError::code("networkUnavailable"))?
        .map_err(|error| UpdateError::new("networkUnavailable", error.to_string()))?;
    if cancel.load(Ordering::SeqCst) {
        return Err(UpdateError::code("downloadCancelled"));
    }
    let status = response.status();
    if !status.is_success() {
        return Err(UpdateError::new(
            "downloadFailed",
            format!("Update server returned HTTP {}", status.as_u16()),
        ));
    }
    if let Some(length) = response.content_length()
        && length != asset.size
    {
        return Err(UpdateError::new(
            "downloadFailed",
            format!(
                "Update server reported {length} bytes, expected {}",
                asset.size
            ),
        ));
    }

    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut last_emit: Option<Instant> = None;
    let _ = on_progress.send(DownloadProgress {
        downloaded_bytes: 0,
        total_bytes: Some(asset.size),
    });

    loop {
        if cancel.load(Ordering::SeqCst) {
            return Err(UpdateError::code("downloadCancelled"));
        }
        let chunk = tokio::time::timeout(DOWNLOAD_READ_TIMEOUT, response.chunk())
            .await
            .map_err(|_| UpdateError::code("networkUnavailable"))?
            .map_err(|error| UpdateError::new("networkUnavailable", error.to_string()))?;
        let Some(chunk) = chunk else {
            break;
        };
        downloaded = downloaded.saturating_add(chunk.len() as u64);
        if downloaded > asset.size || downloaded > MAX_UPDATE_BYTES {
            return Err(UpdateError::new(
                "sizeExceeded",
                "Downloaded update exceeds the declared size",
            ));
        }
        hasher.update(&chunk);
        file.write_all(&chunk).await.map_err(|error| {
            UpdateError::new(
                "downloadFailed",
                format!("Could not write the update file: {error}"),
            )
        })?;
        let should_emit = last_emit.is_none_or(|instant| instant.elapsed() >= PROGRESS_INTERVAL)
            || downloaded == asset.size;
        if should_emit {
            let _ = on_progress.send(DownloadProgress {
                downloaded_bytes: downloaded,
                total_bytes: Some(asset.size),
            });
            last_emit = Some(Instant::now());
        }
    }

    if downloaded != asset.size {
        return Err(UpdateError::new(
            "downloadFailed",
            format!("Downloaded {downloaded} bytes, expected {}", asset.size),
        ));
    }
    let digest = hex_encode(&hasher.finalize());
    if digest != asset.sha256 {
        return Err(UpdateError::new(
            "checksumMismatch",
            "Downloaded update failed SHA-256 verification",
        ));
    }
    let _ = on_progress.send(DownloadProgress {
        downloaded_bytes: downloaded,
        total_bytes: Some(asset.size),
    });
    Ok(downloaded)
}

fn updates_directory(app: &AppHandle) -> Result<PathBuf, UpdateError> {
    app.path()
        .app_cache_dir()
        .map(|path| path.join("updates"))
        .map_err(|error| {
            UpdateError::new(
                "downloadFailed",
                format!("Could not resolve update cache: {error}"),
            )
        })
}

fn prepare_updates_directory(directory: &Path) -> Result<(), UpdateError> {
    std::fs::create_dir_all(directory).map_err(|error| {
        UpdateError::new(
            "downloadFailed",
            format!("Could not create update cache: {error}"),
        )
    })?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Err(error) =
            std::fs::set_permissions(directory, std::fs::Permissions::from_mode(0o700))
        {
            eprintln!("Could not restrict update cache permissions: {error}");
        }
    }
    Ok(())
}

fn cleanup_other_files(directory: &Path, keep_name: &str) {
    let Ok(entries) = std::fs::read_dir(directory) else {
        return;
    };
    for entry in entries.flatten() {
        if entry.file_name().to_str() == Some(keep_name) {
            continue;
        }
        if entry.file_type().is_ok_and(|kind| kind.is_file()) {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

pub fn cleanup_stale_downloads(app: &AppHandle) {
    let Ok(directory) = updates_directory(app) else {
        return;
    };
    let Ok(entries) = std::fs::read_dir(directory) else {
        return;
    };
    for entry in entries.flatten() {
        if entry.file_type().is_ok_and(|kind| kind.is_file()) {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

async fn verify_downloaded_file(
    path: &Path,
    expected_sha256: &str,
    expected_size: u64,
) -> Result<(), UpdateError> {
    let metadata = tokio::fs::metadata(path).await.map_err(|error| {
        UpdateError::new(
            "noDownloadedUpdate",
            format!("Could not read the downloaded update: {error}"),
        )
    })?;
    if metadata.len() != expected_size {
        return Err(UpdateError::new(
            "checksumMismatch",
            "Downloaded update size changed before installation",
        ));
    }
    let mut file = tokio::fs::File::open(path).await.map_err(|error| {
        UpdateError::new(
            "noDownloadedUpdate",
            format!("Could not open the downloaded update: {error}"),
        )
    })?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0_u8; 64 * 1024];
    loop {
        let read = file.read(&mut buffer).await.map_err(|error| {
            UpdateError::new(
                "noDownloadedUpdate",
                format!("Could not read the downloaded update: {error}"),
            )
        })?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    if hex_encode(&hasher.finalize()) != expected_sha256 {
        return Err(UpdateError::new(
            "checksumMismatch",
            "Downloaded update failed SHA-256 verification before installation",
        ));
    }
    Ok(())
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct CommandSpec {
    program: &'static str,
    args: Vec<OsString>,
}

fn program_exists(program: &str) -> bool {
    Path::new(program).is_file()
}

fn find_program(programs: &[&'static str], has: &impl Fn(&str) -> bool) -> Option<&'static str> {
    programs.iter().copied().find(|program| has(program))
}

fn build_install_command(
    kind: InstallKind,
    path: &Path,
    has: &impl Fn(&str) -> bool,
) -> Option<CommandSpec> {
    if !has("/usr/bin/pkexec") {
        return None;
    }
    let mut args: Vec<OsString> = Vec::new();
    match kind {
        InstallKind::Deb => {
            let env = find_program(&["/usr/bin/env", "/bin/env"], has)?;
            args.push(env.into());
            args.push("DEBIAN_FRONTEND=noninteractive".into());
            if has("/usr/bin/apt-get") {
                args.push("/usr/bin/apt-get".into());
                args.push("install".into());
                args.push("-y".into());
                args.push("--no-install-recommends".into());
            } else if has("/usr/bin/dpkg") {
                args.push("/usr/bin/dpkg".into());
                args.push("-i".into());
            } else {
                return None;
            }
            args.push(path.as_os_str().to_owned());
        }
        InstallKind::Rpm => {
            if has("/usr/bin/dnf") {
                args.push("/usr/bin/dnf".into());
                args.push("install".into());
                args.push("-y".into());
            } else if has("/usr/bin/yum") {
                args.push("/usr/bin/yum".into());
                args.push("install".into());
                args.push("-y".into());
            } else if has("/usr/bin/zypper") {
                args.push("/usr/bin/zypper".into());
                args.push("--non-interactive".into());
                args.push("install".into());
                args.push("--allow-unsigned-rpm".into());
            } else if has("/usr/bin/rpm") {
                args.push("/usr/bin/rpm".into());
                args.push("-U".into());
                args.push("--replacepkgs".into());
            } else {
                return None;
            }
            args.push(path.as_os_str().to_owned());
        }
        InstallKind::Pacman => {
            if !has("/usr/bin/pacman") {
                return None;
            }
            args.push("/usr/bin/pacman".into());
            args.push("-U".into());
            args.push("--noconfirm".into());
            args.push(path.as_os_str().to_owned());
        }
        InstallKind::WindowsNsis
        | InstallKind::AppImage
        | InstallKind::Development
        | InstallKind::Unsupported => {
            return None;
        }
    }
    Some(CommandSpec {
        program: "/usr/bin/pkexec",
        args,
    })
}

async fn run_install_command(spec: &CommandSpec) -> Result<(), UpdateError> {
    let output = tokio::process::Command::new(spec.program)
        .args(&spec.args)
        .output()
        .await
        .map_err(|error| {
            if error.kind() == std::io::ErrorKind::NotFound {
                UpdateError::new("authorizationUnavailable", "polkit helper is unavailable")
            } else {
                UpdateError::new(
                    "installFailed",
                    format!("Could not run package installer: {error}"),
                )
            }
        })?;
    if output.status.success() {
        return Ok(());
    }
    if output.status.code() == Some(126) {
        return Err(UpdateError::new(
            "authorizationCancelled",
            "Administrator authentication was cancelled",
        ));
    }
    let stderr = String::from_utf8_lossy(&output.stderr);
    let stdout = String::from_utf8_lossy(&output.stdout);
    let detail = if stderr.trim().is_empty() {
        stdout.trim().to_owned()
    } else {
        stderr.trim().to_owned()
    };
    Err(UpdateError::new(
        "installFailed",
        format!(
            "Package manager exited with status {:?}: {detail}",
            output.status.code()
        ),
    ))
}

async fn install_appimage(downloaded_path: &Path) -> Result<PathBuf, UpdateError> {
    let raw_target = std::env::var_os("APPIMAGE")
        .map(PathBuf::from)
        .ok_or_else(|| UpdateError::new("installFailed", "AppImage path is unavailable"))?;
    let target = tokio::fs::canonicalize(&raw_target)
        .await
        .map_err(|error| {
            UpdateError::new(
                "installFailed",
                format!("Could not resolve the AppImage path: {error}"),
            )
        })?;
    if !tokio::fs::metadata(&target)
        .await
        .is_ok_and(|metadata| metadata.is_file())
    {
        return Err(UpdateError::new(
            "installFailed",
            "AppImage path is not a file",
        ));
    }
    let parent = target
        .parent()
        .ok_or_else(|| UpdateError::new("installFailed", "AppImage directory is unavailable"))?;
    let file_name = target
        .file_name()
        .ok_or_else(|| UpdateError::new("installFailed", "AppImage file name is unavailable"))?;
    let temp_path = parent.join(format!(
        ".{}.aniping-update-{}",
        file_name.to_string_lossy(),
        std::process::id()
    ));

    tokio::fs::copy(downloaded_path, &temp_path)
        .await
        .map_err(|error| map_appimage_io("Could not copy the new AppImage", error))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Err(error) =
            tokio::fs::set_permissions(&temp_path, std::fs::Permissions::from_mode(0o755)).await
        {
            let _ = tokio::fs::remove_file(&temp_path).await;
            return Err(UpdateError::new(
                "installFailed",
                format!("Could not make the AppImage executable: {error}"),
            ));
        }
    }
    if let Err(error) = tokio::fs::rename(&temp_path, &target).await {
        let _ = tokio::fs::remove_file(&temp_path).await;
        return Err(map_appimage_io("Could not replace the AppImage", error));
    }
    Ok(target)
}

fn map_appimage_io(context: &str, error: std::io::Error) -> UpdateError {
    let code = if error.kind() == std::io::ErrorKind::PermissionDenied {
        "permissionDenied"
    } else {
        "installFailed"
    };
    UpdateError::new(code, format!("{context}: {error}"))
}

#[cfg(unix)]
fn build_relaunch_command(
    shell: &'static str,
    program: &Path,
    args: &[OsString],
    current_pid: u32,
) -> CommandSpec {
    let mut shell_args = vec![
        OsString::from("-c"),
        OsString::from("while kill -0 \"$1\" 2>/dev/null; do sleep 0.1; done; shift; exec \"$@\""),
        OsString::from("sh"),
        OsString::from(current_pid.to_string()),
        program.as_os_str().to_owned(),
    ];
    shell_args.extend(args.iter().cloned());
    CommandSpec {
        program: shell,
        args: shell_args,
    }
}

#[cfg(unix)]
fn launch_relaunch(program: &Path, remove_appimage_env: bool) -> Result<(), UpdateError> {
    use std::os::unix::process::CommandExt;

    // A replacement process started while the current one is still running
    // collides with the GTK application ID (the new instance becomes remote
    // and the old instance re-runs setup when activated). Wait for the current
    // process to exit from a detached shell helper before starting the new one.
    let shell = find_program(&["/bin/sh", "/usr/bin/sh"], &program_exists).ok_or_else(|| {
        UpdateError::new(
            "installFailed",
            "Could not restart AniPing: no shell is available",
        )
    })?;
    let args: Vec<OsString> = std::env::args_os().skip(1).collect();
    let spec = build_relaunch_command(shell, program, &args, std::process::id());
    let mut command = std::process::Command::new(spec.program);
    command.args(spec.args).process_group(0);
    if remove_appimage_env {
        command
            .env_remove("APPIMAGE")
            .env_remove("APPDIR")
            .env_remove("OWD");
    }
    command.spawn().map(|_| ()).map_err(|error| {
        UpdateError::new(
            "installFailed",
            format!("Could not restart AniPing: {error}"),
        )
    })
}

#[cfg(not(unix))]
fn launch_relaunch(program: &Path, remove_appimage_env: bool) -> Result<(), UpdateError> {
    let args: Vec<OsString> = std::env::args_os().skip(1).collect();
    let mut command = std::process::Command::new(program);
    command.args(args);
    if remove_appimage_env {
        command
            .env_remove("APPIMAGE")
            .env_remove("APPDIR")
            .env_remove("OWD");
    }
    command.spawn().map(|_| ()).map_err(|error| {
        UpdateError::new(
            "installFailed",
            format!("Could not restart AniPing: {error}"),
        )
    })
}

#[cfg(target_os = "windows")]
fn launch_windows_installer(path: &Path) -> Result<(), UpdateError> {
    use std::os::windows::process::CommandExt;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
    std::process::Command::new(path)
        .args(["/S", "/UPDATE", "/R"])
        .creation_flags(CREATE_NEW_PROCESS_GROUP)
        .spawn()
        .map(|_| ())
        .map_err(|error| {
            UpdateError::new(
                "installFailed",
                format!("Could not start the installer: {error}"),
            )
        })
}

#[cfg(not(target_os = "windows"))]
fn launch_windows_installer(_path: &Path) -> Result<(), UpdateError> {
    Err(UpdateError::code("unsupportedInstall"))
}

fn schedule_exit(app: &AppHandle) {
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(400)).await;
        handle.exit(0);
    });
}

async fn perform_install(
    app: &AppHandle,
    downloaded: &DownloadedUpdate,
) -> Result<(), UpdateError> {
    verify_downloaded_file(&downloaded.path, &downloaded.sha256, downloaded.size).await?;
    match downloaded.kind {
        InstallKind::AppImage => {
            let target = install_appimage(&downloaded.path).await?;
            launch_relaunch(&target, true)?;
            schedule_exit(app);
            Ok(())
        }
        InstallKind::Deb | InstallKind::Rpm | InstallKind::Pacman => {
            let relaunch = std::env::current_exe().map_err(|error| {
                UpdateError::new(
                    "installFailed",
                    format!("Could not locate AniPing executable: {error}"),
                )
            })?;
            let spec = build_install_command(downloaded.kind, &downloaded.path, &program_exists)
                .ok_or_else(|| {
                    UpdateError::new(
                        "authorizationUnavailable",
                        "No supported package manager or polkit helper is available",
                    )
                })?;
            run_install_command(&spec).await?;
            launch_relaunch(&relaunch, false)?;
            schedule_exit(app);
            Ok(())
        }
        InstallKind::WindowsNsis => {
            launch_windows_installer(&downloaded.path)?;
            schedule_exit(app);
            Ok(())
        }
        InstallKind::Development | InstallKind::Unsupported => {
            Err(UpdateError::code("unsupportedInstall"))
        }
    }
}

#[cfg(test)]
mod tests {
    use std::ffi::OsStr;

    use super::*;

    fn context(kind: InstallKind) -> UpdateContext {
        UpdateContext {
            current_version: "0.2.1".to_owned(),
            os: if kind == InstallKind::WindowsNsis {
                "windows".to_owned()
            } else {
                "linux".to_owned()
            },
            arch: "x86_64".to_owned(),
            install_kind: kind,
            can_install: installable_kind(kind),
            releases_url: RELEASES_PAGE_URL.to_owned(),
        }
    }

    fn sha(character: char) -> String {
        character.to_string().repeat(64)
    }

    fn manifest(version: &str, kind: InstallKind) -> serde_json::Value {
        let (key, name) = match kind {
            InstallKind::WindowsNsis => ("windows-x86_64-nsis", "AniPing_0.2.2_x64-setup.exe"),
            InstallKind::AppImage => ("linux-x86_64-appimage", "AniPing_0.2.2_amd64.AppImage"),
            InstallKind::Deb => ("linux-x86_64-deb", "AniPing_0.2.2_amd64.deb"),
            InstallKind::Rpm => ("linux-x86_64-rpm", "AniPing-0.2.2-1.x86_64.rpm"),
            InstallKind::Pacman => (
                "linux-x86_64-pacman",
                "aniping-bin-0.2.2-1-x86_64.pkg.tar.zst",
            ),
            _ => ("linux-x86_64-appimage", "AniPing_0.2.2_amd64.AppImage"),
        };
        let tag = format!("v{version}");
        serde_json::json!({
            "schema": 1,
            "version": version,
            "tag": tag,
            "notes": "  Changes  ",
            "releaseUrl": format!("{RELEASE_PAGE_PREFIX}{tag}"),
            "assets": {
                key: {
                    "name": name,
                    "url": format!("{RELEASE_DOWNLOAD_PREFIX}{tag}/{name}"),
                    "size": 1024,
                    "sha256": sha('a')
                }
            }
        })
    }

    fn parse_manifest(value: serde_json::Value, kind: InstallKind) -> ResolvedUpdate {
        let body = serde_json::to_vec(&value).expect("serialize manifest");
        resolve_manifest(
            &Version::parse("0.2.1").expect("current version"),
            &context(kind),
            &body,
        )
        .expect("valid manifest")
    }

    #[test]
    fn resolves_newer_manifest_assets_for_each_install_kind() {
        for (kind, name) in [
            (InstallKind::WindowsNsis, "AniPing_0.2.2_x64-setup.exe"),
            (InstallKind::AppImage, "AniPing_0.2.2_amd64.AppImage"),
            (InstallKind::Deb, "AniPing_0.2.2_amd64.deb"),
            (InstallKind::Rpm, "AniPing-0.2.2-1.x86_64.rpm"),
            (
                InstallKind::Pacman,
                "aniping-bin-0.2.2-1-x86_64.pkg.tar.zst",
            ),
        ] {
            let resolved = parse_manifest(manifest("0.2.2", kind), kind);
            assert!(resolved.check.available);
            assert_eq!(resolved.check.latest_version, "0.2.2");
            assert_eq!(resolved.check.current_version, "0.2.1");
            assert_eq!(resolved.check.notes, "  Changes  ");
            assert!(resolved.check.can_install);
            assert_eq!(
                resolved
                    .check
                    .asset
                    .as_ref()
                    .map(|asset| asset.name.as_str()),
                Some(name)
            );
            assert_eq!(
                resolved
                    .download
                    .as_ref()
                    .map(|asset| asset.sha256.as_str()),
                Some(sha('a').as_str())
            );
        }
    }

    #[test]
    fn reports_up_to_date_for_same_or_older_manifest_versions() {
        let same = parse_manifest(manifest("0.2.1", InstallKind::Deb), InstallKind::Deb);
        assert!(!same.check.available);
        assert!(!same.check.can_install);
        assert!(same.download.is_none());

        let older = parse_manifest(manifest("0.2.0", InstallKind::Deb), InstallKind::Deb);
        assert!(!older.check.available);
    }

    #[test]
    fn rejects_malformed_or_untrusted_manifests() {
        let invalid_sha = {
            let mut value = manifest("0.2.2", InstallKind::Deb);
            value["assets"]["linux-x86_64-deb"]["sha256"] = "abc".into();
            value
        };
        assert_eq!(
            resolve_manifest(
                &Version::parse("0.2.1").expect("version"),
                &context(InstallKind::Deb),
                &serde_json::to_vec(&invalid_sha).expect("json")
            )
            .err()
            .map(|error| error.code),
            Some("invalidResponse".to_owned())
        );

        let invalid_url = {
            let mut value = manifest("0.2.2", InstallKind::Deb);
            value["assets"]["linux-x86_64-deb"]["url"] =
                "https://example.com/AniPing_0.2.2_amd64.deb".into();
            value
        };
        assert!(
            resolve_manifest(
                &Version::parse("0.2.1").expect("version"),
                &context(InstallKind::Deb),
                &serde_json::to_vec(&invalid_url).expect("json")
            )
            .is_err()
        );

        let wrong_tag = {
            let mut value = manifest("0.2.2", InstallKind::Deb);
            value["tag"] = "v0.2.3".into();
            value
        };
        assert!(
            resolve_manifest(
                &Version::parse("0.2.1").expect("version"),
                &context(InstallKind::Deb),
                &serde_json::to_vec(&wrong_tag).expect("json")
            )
            .is_err()
        );

        let unsupported_schema = {
            let mut value = manifest("0.2.2", InstallKind::Deb);
            value["schema"] = 2.into();
            value
        };
        assert!(
            resolve_manifest(
                &Version::parse("0.2.1").expect("version"),
                &context(InstallKind::Deb),
                &serde_json::to_vec(&unsupported_schema).expect("json")
            )
            .is_err()
        );
    }

    #[test]
    fn falls_back_to_github_release_without_manifest_checksum() {
        let release = serde_json::json!({
            "tag_name": "v0.2.2",
            "body": "Release notes",
            "assets": [{
                "name": "AniPing_0.2.2_amd64.AppImage",
                "browser_download_url": format!("{RELEASE_DOWNLOAD_PREFIX}v0.2.2/AniPing_0.2.2_amd64.AppImage"),
                "size": 2048
            }]
        });
        let resolved = resolve_github_release(
            &Version::parse("0.2.1").expect("version"),
            &context(InstallKind::AppImage),
            &serde_json::to_vec(&release).expect("json"),
        )
        .expect("release");
        assert!(resolved.check.available);
        assert_eq!(resolved.check.notes, "Release notes");
        assert!(!resolved.check.can_install);
        assert_eq!(
            resolved
                .check
                .asset
                .as_ref()
                .and_then(|asset| asset.sha256.clone()),
            None
        );
        assert!(resolved.download.is_none());

        let with_digest = serde_json::json!({
            "tag_name": "v0.2.2",
            "assets": [{
                "name": "AniPing_0.2.2_amd64.AppImage",
                "browser_download_url": format!("{RELEASE_DOWNLOAD_PREFIX}v0.2.2/AniPing_0.2.2_amd64.AppImage"),
                "size": 2048,
                "digest": format!("sha256:{}", sha('b'))
            }]
        });
        let resolved = resolve_github_release(
            &Version::parse("0.2.1").expect("version"),
            &context(InstallKind::AppImage),
            &serde_json::to_vec(&with_digest).expect("json"),
        )
        .expect("release");
        assert!(resolved.check.can_install);
        assert!(resolved.download.is_some());
    }

    #[test]
    fn only_allows_https_github_and_release_asset_hosts() {
        for url in [
            MANIFEST_URL,
            RELEASE_API_URL,
            "https://github.com/codebyallan/aniping/releases/download/v0.2.2/AniPing.AppImage",
            "https://objects.githubusercontent.com/github-production-release-asset/1?x=1",
            "https://release-assets.githubusercontent.com/file",
        ] {
            assert!(
                is_allowed_update_url_str(url),
                "expected {url} to be allowed"
            );
        }
        for url in [
            "http://github.com/codebyallan/aniping/releases/latest",
            "https://github.com/another/repo/releases/latest",
            "https://api.github.com/repos/another/repo/releases/latest",
            "https://github.com/codebyallan/aniping.evil/releases/latest",
            "https://user:pass@github.com/codebyallan/aniping/releases/latest",
            "https://github.com:444/codebyallan/aniping/releases/latest",
            "https://example.com/codebyallan/aniping/releases/latest",
            "javascript:alert(1)",
        ] {
            assert!(
                !is_allowed_update_url_str(url),
                "expected {url} to be blocked"
            );
        }
    }

    #[test]
    fn validates_asset_names_sizes_and_checksums() {
        assert_eq!(normalize_sha256(&sha('A')), Some(sha('a')));
        assert_eq!(normalize_sha256("abc"), None);
        assert_eq!(
            parse_github_digest(&format!("sha256:{}", sha('c'))),
            Some(sha('c'))
        );
        assert_eq!(parse_github_digest(&format!("sha512:{}", sha('c'))), None);
        assert!(safe_asset_name("AniPing-0.2.2-1.x86_64.rpm"));
        assert!(!safe_asset_name("../update.rpm"));
        assert!(!safe_asset_name(".hidden.rpm"));
        assert!(!safe_asset_name("update file.rpm"));
        assert!(asset_name_matches_key(
            "linux-x86_64-appimage",
            "AniPing_0.2.2_amd64.AppImage"
        ));
        assert!(!asset_name_matches_key(
            "linux-x86_64-appimage",
            "AniPing_0.2.2_amd64.deb"
        ));
        assert!(!asset_name_matches_key(
            "windows-x86_64-nsis",
            "unrelated-setup.exe"
        ));
        assert!(asset_name_matches_key(
            "windows-x86_64-nsis",
            "AniPing_0.2.2_x64-setup.exe"
        ));
        assert!(
            validate_asset_fields(
                "v0.2.2",
                "linux-x86_64-deb",
                "AniPing_0.2.2_amd64.deb",
                &format!("{RELEASE_DOWNLOAD_PREFIX}v0.2.2/AniPing_0.2.2_amd64.deb"),
                1024,
                &sha('d')
            )
            .is_ok()
        );
        assert!(
            validate_asset_fields(
                "v0.2.2",
                "linux-x86_64-deb",
                "AniPing_0.2.2_amd64.deb",
                &format!("{RELEASE_DOWNLOAD_PREFIX}v0.2.2/AniPing_0.2.2_amd64.deb"),
                0,
                &sha('d')
            )
            .is_err()
        );
    }

    #[test]
    fn builds_privileged_install_commands_without_a_shell() {
        let path = Path::new("/tmp/updates/AniPing-0.2.2-1.x86_64.rpm");
        let available = |programs: &'static [&'static str]| {
            move |candidate: &str| programs.contains(&candidate)
        };

        let apt = build_install_command(
            InstallKind::Deb,
            Path::new("/tmp/updates/AniPing_0.2.2_amd64.deb"),
            &available(&["/usr/bin/pkexec", "/usr/bin/env", "/usr/bin/apt-get"]),
        )
        .expect("apt command");
        assert_eq!(apt.program, "/usr/bin/pkexec");
        assert_eq!(
            apt.args,
            vec![
                "/usr/bin/env",
                "DEBIAN_FRONTEND=noninteractive",
                "/usr/bin/apt-get",
                "install",
                "-y",
                "--no-install-recommends",
                "/tmp/updates/AniPing_0.2.2_amd64.deb",
            ]
            .into_iter()
            .map(OsString::from)
            .collect::<Vec<_>>()
        );

        let dpkg = build_install_command(
            InstallKind::Deb,
            Path::new("/tmp/updates/AniPing_0.2.2_amd64.deb"),
            &available(&["/usr/bin/pkexec", "/usr/bin/env", "/usr/bin/dpkg"]),
        )
        .expect("dpkg command");
        assert!(
            dpkg.args
                .iter()
                .any(|arg| arg == OsStr::new("/usr/bin/dpkg"))
        );

        let dnf = build_install_command(
            InstallKind::Rpm,
            path,
            &available(&["/usr/bin/pkexec", "/usr/bin/dnf"]),
        )
        .expect("dnf command");
        assert_eq!(
            dnf.args,
            vec![
                "/usr/bin/dnf",
                "install",
                "-y",
                path.to_string_lossy().as_ref()
            ]
            .into_iter()
            .map(OsString::from)
            .collect::<Vec<_>>()
        );

        let zypper = build_install_command(
            InstallKind::Rpm,
            path,
            &available(&["/usr/bin/pkexec", "/usr/bin/zypper"]),
        )
        .expect("zypper command");
        assert!(
            zypper
                .args
                .iter()
                .any(|arg| arg == OsStr::new("--allow-unsigned-rpm"))
        );

        let rpm = build_install_command(
            InstallKind::Rpm,
            path,
            &available(&["/usr/bin/pkexec", "/usr/bin/rpm"]),
        )
        .expect("rpm command");
        assert_eq!(rpm.args.get(1), Some(&OsString::from("-U")));

        let pacman = build_install_command(
            InstallKind::Pacman,
            Path::new("/tmp/updates/aniping-bin-0.2.2-1-x86_64.pkg.tar.zst"),
            &available(&["/usr/bin/pkexec", "/usr/bin/pacman"]),
        )
        .expect("pacman command");
        assert_eq!(
            pacman.args,
            vec![
                "/usr/bin/pacman",
                "-U",
                "--noconfirm",
                "/tmp/updates/aniping-bin-0.2.2-1-x86_64.pkg.tar.zst",
            ]
            .into_iter()
            .map(OsString::from)
            .collect::<Vec<_>>()
        );

        assert!(
            build_install_command(InstallKind::Rpm, path, &available(&["/usr/bin/rpm"])).is_none()
        );
        assert!(
            build_install_command(InstallKind::Pacman, path, &available(&["/usr/bin/pkexec"]))
                .is_none()
        );
    }

    #[cfg(unix)]
    #[test]
    fn defers_relaunch_until_the_current_process_exits() {
        let args = vec![
            OsString::from("--hidden"),
            OsString::from("value with spaces"),
        ];
        let spec = build_relaunch_command("/bin/sh", Path::new("/usr/bin/aniping"), &args, 4242);

        assert_eq!(spec.program, "/bin/sh");
        assert_eq!(
            spec.args,
            vec![
                OsString::from("-c"),
                OsString::from(
                    "while kill -0 \"$1\" 2>/dev/null; do sleep 0.1; done; shift; exec \"$@\"",
                ),
                OsString::from("sh"),
                OsString::from("4242"),
                OsString::from("/usr/bin/aniping"),
                OsString::from("--hidden"),
                OsString::from("value with spaces"),
            ]
        );
    }

    #[test]
    fn sanitizes_notes_and_encodes_hashes() {
        assert_eq!(sanitize_notes("a\0b"), "ab");
        let long = "x".repeat(MAX_NOTES_CHARS + 5);
        assert_eq!(sanitize_notes(&long).chars().count(), MAX_NOTES_CHARS);
        let digest = Sha256::digest(b"abc");
        assert_eq!(
            hex_encode(&digest),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[tokio::test]
    async fn verifies_downloaded_files_before_installation() {
        let directory = std::env::temp_dir().join(format!(
            "aniping-updater-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .expect("epoch")
                .as_nanos()
        ));
        std::fs::create_dir_all(&directory).expect("temp directory");
        let file = directory.join("update.bin");
        std::fs::write(&file, b"hello update").expect("write test file");
        let size = 12;
        let digest = hex_encode(&Sha256::digest(b"hello update"));

        assert!(verify_downloaded_file(&file, &digest, size).await.is_ok());
        assert_eq!(
            verify_downloaded_file(&file, &sha('f'), size)
                .await
                .err()
                .map(|error| error.code),
            Some("checksumMismatch".to_owned())
        );
        assert_eq!(
            verify_downloaded_file(&file, &digest, size + 1)
                .await
                .err()
                .map(|error| error.code),
            Some("checksumMismatch".to_owned())
        );
        let _ = std::fs::remove_dir_all(&directory);
    }

    #[test]
    fn clears_an_invalid_download_but_keeps_it_after_authorization_failures() {
        assert!(install_failure_invalidates_download(&UpdateError::code(
            "noDownloadedUpdate"
        )));
        assert!(install_failure_invalidates_download(&UpdateError::code(
            "checksumMismatch"
        )));
        assert!(!install_failure_invalidates_download(&UpdateError::code(
            "permissionDenied"
        )));
        assert!(!install_failure_invalidates_download(&UpdateError::code(
            "authorizationCancelled"
        )));
    }

    #[test]
    fn resolves_asset_keys_only_for_supported_targets() {
        assert_eq!(
            asset_key("windows", "x86_64", InstallKind::WindowsNsis),
            Some("windows-x86_64-nsis")
        );
        assert_eq!(
            asset_key("linux", "x86_64", InstallKind::Pacman),
            Some("linux-x86_64-pacman")
        );
        assert_eq!(asset_key("linux", "aarch64", InstallKind::Deb), None);
        assert_eq!(asset_key("windows", "x86_64", InstallKind::AppImage), None);
        assert_eq!(asset_key("linux", "x86_64", InstallKind::Development), None);
    }
}
