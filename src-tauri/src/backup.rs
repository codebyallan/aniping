use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::PathBuf;

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use sqlx::{Row, SqlitePool};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_sql::{DbInstances, DbPool};
use time::OffsetDateTime;
use time::format_description::well_known::Rfc3339;

use crate::migrations::DATABASE_URL;
use crate::scheduler;
use crate::url_guard;

/// The same ceiling as the frontend. Checked before parsing and before writing.
pub const MAX_BACKUP_BYTES: usize = 5 * 1024 * 1024;
pub const MAX_BACKUP_ANIME: usize = 500;
pub const MAX_BACKUP_NOTIFICATIONS: usize = 5000;
pub const MAX_BACKUP_SERIES_GROUPS: usize = 500;
pub const MAX_BACKUP_DISMISSED: usize = 500;

const BACKUP_APP: &str = "aniping";
const LEGACY_BACKUP_APP: &str = "animetrack";
const OLDEST_BACKUP_VERSION: u32 = 1;
const BACKUP_VERSION: u32 = 14;
const OTHER_PLATFORM_DEFAULT_VERSION: u32 = 5;
const LANGUAGES: [&str; 2] = ["en-US", "pt-BR"];
const NOTIFICATION_DELAYS: [i64; 5] = [0, 60, 180, 360, 1440];

const STATUSES: [&str; 5] = [
    "FINISHED",
    "RELEASING",
    "NOT_YET_RELEASED",
    "CANCELLED",
    "HIATUS",
];
const FORMATS: [&str; 10] = [
    "TV", "TV_SHORT", "MOVIE", "SPECIAL", "OVA", "ONA", "MUSIC", "MANGA", "NOVEL", "ONE_SHOT",
];
const PLATFORMS: [&str; 11] = [
    "Crunchyroll",
    "Netflix",
    "Prime Video",
    "Disney+",
    "HIDIVE",
    "Hulu",
    "Max",
    "YouTube",
    "Bilibili",
    "Anime Onegai",
    "Other platforms",
];

const SELECT_ANIME_SQL: &str = "
  SELECT id, title_romaji, title_english, title_native, cover_url, cover_color, banner_url,
    synopsis, status, format, season_year, total_episodes, duration_minutes, average_score,
    genres, site_url, next_episode_number, next_episode_airing_at, streaming_episodes, platform_links,
    manual_watch_url, manual_watch_label, is_following, is_favorite, notifications_muted,
    notification_delay_minutes, last_watched_episode, followed_at, followed_at_episode, updated_at,
    completed_at, completion_source, completion_manual_override
  FROM anime
  ORDER BY id
";

const SELECT_NOTIFICATIONS_SQL: &str = "
  SELECT anime_id, episode_number, notified_at, delivered, delivery_status, is_read, is_hidden
  FROM episode_notifications
  ORDER BY anime_id, episode_number
";

const SELECT_DISMISSED_RECOMMENDATIONS_SQL: &str = "
  SELECT anime_id, title_romaji, title_english, dismissed_at
  FROM dismissed_recommendations
  ORDER BY anime_id
";

const SELECT_SERIES_GROUPS_SQL: &str = "
  SELECT g.id, g.name, g.grouping_mode, m.anime_id
  FROM series_groups g
  JOIN series_group_members m ON m.group_id = g.id
  ORDER BY g.id, m.position
";

const INSERT_ANIME_SQL: &str = "
  INSERT INTO anime (
    id, title_romaji, title_english, title_native, cover_url, cover_color, banner_url,
    synopsis, status, format, season_year, total_episodes, duration_minutes, average_score,
    genres, site_url, next_episode_number, next_episode_airing_at, streaming_episodes, platform_links,
    manual_watch_url, manual_watch_label, is_following, is_favorite, notifications_muted,
    notification_delay_minutes, last_watched_episode, followed_at, followed_at_episode, updated_at,
    completed_at, completion_source, completion_manual_override
  ) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20,
    $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, $33
  )
";

const INSERT_NOTIFICATION_SQL: &str = "
  INSERT INTO episode_notifications (
    anime_id, episode_number, notified_at, delivered, delivery_status, is_read, is_hidden
  ) VALUES ($1, $2, $3, $4, $5, $6, $7)
";

const INSERT_DISMISSED_RECOMMENDATION_SQL: &str = "
  INSERT INTO dismissed_recommendations (anime_id, title_romaji, title_english, dismissed_at)
  VALUES ($1, $2, $3, $4)
";

const INSERT_SETTING_SQL: &str = "
  INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, $3)
";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BackupFile {
    pub app: String,
    pub version: u32,
    pub exported_at: String,
    pub anime: Vec<BackupAnime>,
    pub notifications: Vec<BackupNotification>,
    #[serde(default)]
    pub series_groups: Vec<BackupSeriesGroup>,
    #[serde(default)]
    pub dismissed_recommendations: Vec<BackupDismissedRecommendation>,
    pub settings: BackupSettings,
}

fn default_language() -> String {
    "en-US".to_owned()
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BackupAnime {
    pub id: i64,
    pub title_romaji: String,
    pub title_english: Option<String>,
    pub title_native: Option<String>,
    pub cover_url: Option<String>,
    pub cover_color: Option<String>,
    pub banner_url: Option<String>,
    pub synopsis: String,
    pub status: String,
    pub format: Option<String>,
    pub season_year: Option<i64>,
    pub total_episodes: Option<i64>,
    pub duration_minutes: Option<i64>,
    pub average_score: Option<i64>,
    pub genres: Vec<String>,
    pub site_url: String,
    pub next_episode_number: Option<i64>,
    pub next_episode_airing_at: Option<i64>,
    pub streaming_episodes: Vec<BackupStreamingEpisode>,
    #[serde(default)]
    pub platform_links: Vec<BackupPlatformLink>,
    pub manual_watch_url: Option<String>,
    #[serde(default)]
    pub manual_watch_label: Option<String>,
    pub is_following: bool,
    #[serde(default)]
    pub is_favorite: bool,
    #[serde(default)]
    pub notifications_muted: bool,
    #[serde(default)]
    pub notification_delay_minutes: Option<i64>,
    #[serde(default)]
    pub last_watched_episode: i64,
    pub followed_at: i64,
    pub followed_at_episode: Option<i64>,
    pub updated_at: i64,
    #[serde(default)]
    pub completed_at: Option<i64>,
    #[serde(default)]
    pub completion_source: Option<String>,
    #[serde(default)]
    pub completion_manual_override: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BackupPlatformLink {
    pub site: String,
    pub url: String,
    pub language: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BackupStreamingEpisode {
    pub title: String,
    pub url: String,
    pub site: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BackupDismissedRecommendation {
    pub anime_id: i64,
    pub title_romaji: String,
    pub title_english: Option<String>,
    pub dismissed_at: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BackupSeriesGroup {
    pub id: String,
    pub name: String,
    pub grouping_mode: String,
    pub anime_ids: Vec<i64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BackupNotification {
    pub anime_id: i64,
    pub episode_number: i64,
    pub notified_at: i64,
    pub delivered: u8,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub delivery_status: Option<String>,
    #[serde(default)]
    pub is_read: bool,
    #[serde(default)]
    pub is_hidden: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct BackupSettings {
    #[serde(default = "default_language")]
    pub language: String,
    pub notifications_enabled: bool,
    #[serde(default)]
    pub notify_only_favorites: bool,
    #[serde(default)]
    pub notification_delay_minutes: i64,
    pub check_interval_minutes: i64,
    pub preferred_platforms: Vec<String>,
    pub start_with_system: bool,
    #[serde(default)]
    pub auto_update: bool,
}

impl BackupFile {
    /// Re-validates everything the frontend already checked. The Rust host never
    /// trusts imported JSON, even when it comes from our own WebView.
    pub fn validate(&self) -> Result<(), String> {
        let valid_app = match self.version {
            1 => self.app == LEGACY_BACKUP_APP,
            2..=BACKUP_VERSION => self.app == BACKUP_APP || self.app == LEGACY_BACKUP_APP,
            _ => false,
        };
        if !valid_app {
            return Err("Backup does not belong to AniPing".to_owned());
        }
        if !(OLDEST_BACKUP_VERSION..=BACKUP_VERSION).contains(&self.version) {
            return Err("Unsupported backup version".to_owned());
        }
        validate_text(&self.exported_at, 64, "exportedAt")?;
        if self.anime.len() > MAX_BACKUP_ANIME {
            return Err("Backup has too many anime".to_owned());
        }
        if self.notifications.len() > MAX_BACKUP_NOTIFICATIONS {
            return Err("Backup has too many notifications".to_owned());
        }
        if self.series_groups.len() > MAX_BACKUP_SERIES_GROUPS {
            return Err("Backup has too many series groups".to_owned());
        }
        if self.dismissed_recommendations.len() > MAX_BACKUP_DISMISSED {
            return Err("Backup has too many dismissed recommendations".to_owned());
        }

        let mut anime_ids = HashSet::with_capacity(self.anime.len());
        for anime in &self.anime {
            anime.validate()?;
            if !anime_ids.insert(anime.id) {
                return Err("Backup has duplicate anime ids".to_owned());
            }
        }

        let mut group_ids = HashSet::with_capacity(self.series_groups.len());
        let mut grouped_anime_ids = HashSet::new();
        for group in &self.series_groups {
            let valid_member_count = match group.grouping_mode.as_str() {
                "automatic" => (2..=MAX_BACKUP_ANIME).contains(&group.anime_ids.len()),
                "manual" => (1..=MAX_BACKUP_ANIME).contains(&group.anime_ids.len()),
                _ => false,
            };
            if group.id.trim().is_empty()
                || group.id.chars().count() > 200
                || group.name.trim().is_empty()
                || group.name.chars().count() > 300
                || !valid_member_count
                || !group_ids.insert(&group.id)
            {
                return Err("Backup has invalid series group data".to_owned());
            }
            validate_text(&group.id, 200, "seriesGroup.id")?;
            validate_required_text(&group.name, 300, "seriesGroup.name")?;
            for anime_id in &group.anime_ids {
                if !anime_ids.contains(anime_id) || !grouped_anime_ids.insert(*anime_id) {
                    return Err("Backup has invalid series group membership".to_owned());
                }
            }
        }

        let mut notification_keys = HashSet::with_capacity(self.notifications.len());
        for notification in &self.notifications {
            notification.validate()?;
            if !anime_ids.contains(&notification.anime_id) {
                return Err("Notification references an anime outside the backup".to_owned());
            }
            if !notification_keys.insert((notification.anime_id, notification.episode_number)) {
                return Err("Backup has duplicate notification rows".to_owned());
            }
        }

        let mut dismissed_ids = HashSet::with_capacity(self.dismissed_recommendations.len());
        for dismissed in &self.dismissed_recommendations {
            dismissed.validate()?;
            if !dismissed_ids.insert(dismissed.anime_id) {
                return Err("Backup has duplicate dismissed recommendations".to_owned());
            }
        }

        self.settings.validate()
    }
}

impl BackupDismissedRecommendation {
    fn validate(&self) -> Result<(), String> {
        if self.anime_id <= 0 {
            return Err("Dismissed recommendation anime id must be positive".to_owned());
        }
        validate_required_text(&self.title_romaji, 300, "dismissed.titleRomaji")?;
        validate_optional_text(self.title_english.as_deref(), 300, "dismissed.titleEnglish")?;
        validate_nonnegative(self.dismissed_at, "dismissed.dismissedAt")
    }
}

impl BackupAnime {
    fn validate(&self) -> Result<(), String> {
        if self.id <= 0 {
            return Err("Anime id must be positive".to_owned());
        }
        validate_required_text(&self.title_romaji, 300, "titleRomaji")?;
        validate_optional_text(self.title_english.as_deref(), 300, "titleEnglish")?;
        validate_optional_text(self.title_native.as_deref(), 300, "titleNative")?;
        validate_optional_url(self.cover_url.as_deref(), "coverUrl")?;
        validate_optional_color(self.cover_color.as_deref())?;
        validate_optional_url(self.banner_url.as_deref(), "bannerUrl")?;
        validate_text(&self.synopsis, 20_000, "synopsis")?;
        if !STATUSES.contains(&self.status.as_str()) {
            return Err("Anime status is invalid".to_owned());
        }
        if let Some(format) = self.format.as_deref()
            && !FORMATS.contains(&format)
        {
            return Err("Anime format is invalid".to_owned());
        }
        validate_optional_range(self.season_year, 1900, 2200, "seasonYear")?;
        validate_optional_range(self.total_episodes, 0, 20_000, "totalEpisodes")?;
        validate_optional_range(self.duration_minutes, 0, 2000, "durationMinutes")?;
        validate_optional_range(self.average_score, 0, 100, "averageScore")?;
        if self.genres.len() > 50 {
            return Err("Anime has too many genres".to_owned());
        }
        for genre in &self.genres {
            validate_required_text(genre, 60, "genre")?;
        }
        validate_url(&self.site_url, "siteUrl")?;
        validate_optional_positive(self.next_episode_number, "nextEpisodeNumber")?;
        validate_optional_nonnegative(self.next_episode_airing_at, "nextEpisodeAiringAt")?;
        if self.streaming_episodes.len() > 500 {
            return Err("Anime has too many streaming episodes".to_owned());
        }
        for episode in &self.streaming_episodes {
            episode.validate()?;
        }
        if self.platform_links.len() > 100 {
            return Err("Anime has too many platform links".to_owned());
        }
        for link in &self.platform_links {
            link.validate()?;
        }
        validate_optional_url(self.manual_watch_url.as_deref(), "manualWatchUrl")?;
        if let Some(label) = self.manual_watch_label.as_deref() {
            validate_required_text(label, 80, "manualWatchLabel")?;
        }
        if self.is_favorite && !self.is_following {
            return Err("Unfollowed anime cannot be favorited".to_owned());
        }
        if let Some(delay) = self.notification_delay_minutes
            && !NOTIFICATION_DELAYS.contains(&delay)
        {
            return Err("Anime notification delay is invalid".to_owned());
        }
        validate_nonnegative(self.last_watched_episode, "lastWatchedEpisode")?;
        if self.last_watched_episode > 20_000 {
            return Err("lastWatchedEpisode is out of range".to_owned());
        }
        validate_nonnegative(self.followed_at, "followedAt")?;
        validate_optional_nonnegative(self.followed_at_episode, "followedAtEpisode")?;
        validate_nonnegative(self.updated_at, "updatedAt")?;
        validate_optional_nonnegative(self.completed_at, "completedAt")?;
        if let Some(source) = self.completion_source.as_deref()
            && !["auto", "manual"].contains(&source)
        {
            return Err("Anime completion source is invalid".to_owned());
        }
        if self.completed_at.is_some() != self.completion_source.is_some() {
            return Err("Anime completion state is inconsistent".to_owned());
        }
        if self.completed_at.is_some() && self.completion_manual_override {
            return Err("Completed anime cannot have a manual override".to_owned());
        }
        if self.completed_at.is_some() && !self.is_following {
            return Err("Unfollowed anime cannot be completed".to_owned());
        }
        Ok(())
    }
}

impl BackupStreamingEpisode {
    fn validate(&self) -> Result<(), String> {
        validate_text(&self.title, 400, "streamingEpisode.title")?;
        validate_text(&self.site, 80, "streamingEpisode.site")?;
        validate_url(&self.url, "streamingEpisode.url")
    }
}

impl BackupPlatformLink {
    fn validate(&self) -> Result<(), String> {
        validate_required_text(&self.site, 120, "platformLink.site")?;
        validate_url(&self.url, "platformLink.url")?;
        validate_optional_text(self.language.as_deref(), 80, "platformLink.language")
    }
}

impl BackupNotification {
    fn validate(&self) -> Result<(), String> {
        if self.anime_id <= 0 {
            return Err("Notification anime id must be positive".to_owned());
        }
        if self.episode_number <= 0 {
            return Err("Notification episode number must be positive".to_owned());
        }
        validate_nonnegative(self.notified_at, "notifiedAt")?;
        if self.delivered > 1 {
            return Err("Notification delivered flag is invalid".to_owned());
        }
        let delivery_status = self.delivery_status();
        if !["pending", "delivered", "failed", "skipped", "unknown"].contains(&delivery_status) {
            return Err("Notification delivery status is invalid".to_owned());
        }
        if self.delivery_status.is_some()
            && (delivery_status == "delivered") != (self.delivered == 1)
        {
            return Err("Notification delivery status does not match delivered flag".to_owned());
        }
        Ok(())
    }

    fn delivery_status(&self) -> &str {
        self.delivery_status
            .as_deref()
            .unwrap_or(if self.delivered == 1 {
                "unknown"
            } else {
                "skipped"
            })
    }

    fn delivered_flag(&self) -> u8 {
        u8::from(self.delivery_status() == "delivered")
    }
}

impl BackupSettings {
    fn validate(&self) -> Result<(), String> {
        if !LANGUAGES.contains(&self.language.as_str()) {
            return Err("App language is invalid".to_owned());
        }
        if self.preferred_platforms.len() > PLATFORMS.len() {
            return Err("Too many preferred platforms".to_owned());
        }
        let mut seen = HashSet::new();
        for platform in &self.preferred_platforms {
            if !PLATFORMS.contains(&platform.as_str()) {
                return Err("Preferred platform is invalid".to_owned());
            }
            if !seen.insert(platform) {
                return Err("Preferred platforms contain duplicates".to_owned());
            }
        }
        if !NOTIFICATION_DELAYS.contains(&self.notification_delay_minutes) {
            return Err("Notification delay is invalid".to_owned());
        }
        let minutes = u64::try_from(self.check_interval_minutes)
            .map_err(|_| "Check interval is invalid".to_owned())?;
        scheduler::validate_check_interval(minutes).map_err(str::to_owned)?;
        Ok(())
    }
}

fn validate_text(value: &str, max_chars: usize, field: &str) -> Result<(), String> {
    if value.chars().count() > max_chars {
        return Err(format!("{field} is too long"));
    }
    if value.chars().any(|character| character == '\0') {
        return Err(format!("{field} contains invalid characters"));
    }
    Ok(())
}

fn validate_required_text(value: &str, max_chars: usize, field: &str) -> Result<(), String> {
    validate_text(value, max_chars, field)?;
    if value.trim().is_empty() {
        return Err(format!("{field} must not be empty"));
    }
    Ok(())
}

fn validate_optional_text(
    value: Option<&str>,
    max_chars: usize,
    field: &str,
) -> Result<(), String> {
    match value {
        Some(value) => validate_text(value, max_chars, field),
        None => Ok(()),
    }
}

fn validate_url(value: &str, field: &str) -> Result<(), String> {
    url_guard::validate_external_url(value)
        .map(|_| ())
        .map_err(|reason| format!("{field}: {reason}"))
}

fn validate_optional_url(value: Option<&str>, field: &str) -> Result<(), String> {
    match value {
        Some(value) => validate_url(value, field),
        None => Ok(()),
    }
}

fn validate_optional_color(value: Option<&str>) -> Result<(), String> {
    let Some(color) = value else {
        return Ok(());
    };
    let bytes = color.as_bytes();
    if bytes.len() == 7 && bytes[0] == b'#' && bytes[1..].iter().all(u8::is_ascii_hexdigit) {
        Ok(())
    } else {
        Err("coverColor is invalid".to_owned())
    }
}

fn validate_nonnegative(value: i64, field: &str) -> Result<(), String> {
    if value < 0 {
        return Err(format!("{field} must not be negative"));
    }
    Ok(())
}

fn validate_optional_nonnegative(value: Option<i64>, field: &str) -> Result<(), String> {
    match value {
        Some(value) => validate_nonnegative(value, field),
        None => Ok(()),
    }
}

fn validate_optional_positive(value: Option<i64>, field: &str) -> Result<(), String> {
    match value {
        Some(value) if value <= 0 => Err(format!("{field} must be positive")),
        Some(_) | None => Ok(()),
    }
}

fn validate_optional_range(
    value: Option<i64>,
    min: i64,
    max: i64,
    field: &str,
) -> Result<(), String> {
    match value {
        Some(value) if value < min || value > max => Err(format!("{field} is out of range")),
        Some(_) | None => Ok(()),
    }
}

fn db_error(error: sqlx::Error) -> String {
    eprintln!("Backup database error: {error}");
    "Backup database operation failed".to_owned()
}

fn row_error(error: sqlx::Error) -> String {
    eprintln!("Backup row read error: {error}");
    "Backup data is invalid".to_owned()
}

async fn sqlite_pool(app: &AppHandle) -> Result<SqlitePool, String> {
    let instances = app.state::<DbInstances>();
    let guard = instances.0.read().await;
    match guard.get(DATABASE_URL) {
        Some(DbPool::Sqlite(pool)) => Ok(pool.clone()),
        None => Err("Database is not loaded".to_owned()),
    }
}

fn parse_backup_json(raw: &str) -> Result<BackupFile, String> {
    if raw.len() > MAX_BACKUP_BYTES {
        return Err("Backup file is too large".to_owned());
    }
    let backup: BackupFile =
        serde_json::from_str(raw).map_err(|_| "Backup format is invalid".to_owned())?;
    backup.validate()?;
    Ok(backup)
}

async fn export_from_pool(pool: &SqlitePool) -> Result<BackupFile, String> {
    let rows = sqlx::query(SELECT_ANIME_SQL)
        .fetch_all(pool)
        .await
        .map_err(db_error)?;

    let mut anime = Vec::with_capacity(rows.len());
    for row in rows {
        let genres_raw: String = row.try_get("genres").map_err(row_error)?;
        let genres: Vec<String> = serde_json::from_str(&genres_raw)
            .map_err(|_| "Stored genres are invalid".to_owned())?;
        let streaming_raw: String = row.try_get("streaming_episodes").map_err(row_error)?;
        let streaming_episodes: Vec<BackupStreamingEpisode> = serde_json::from_str(&streaming_raw)
            .map_err(|_| "Stored streaming episodes are invalid".to_owned())?;
        let platform_links_raw: String = row.try_get("platform_links").map_err(row_error)?;
        let platform_links: Vec<BackupPlatformLink> = serde_json::from_str(&platform_links_raw)
            .map_err(|_| "Stored platform links are invalid".to_owned())?;
        let is_following: i64 = row.try_get("is_following").map_err(row_error)?;
        let is_favorite: i64 = row.try_get("is_favorite").map_err(row_error)?;
        let notifications_muted: i64 = row.try_get("notifications_muted").map_err(row_error)?;
        let notification_delay_minutes: Option<i64> = row
            .try_get("notification_delay_minutes")
            .map_err(row_error)?;

        anime.push(BackupAnime {
            id: row.try_get("id").map_err(row_error)?,
            title_romaji: row.try_get("title_romaji").map_err(row_error)?,
            title_english: row.try_get("title_english").map_err(row_error)?,
            title_native: row.try_get("title_native").map_err(row_error)?,
            cover_url: row.try_get("cover_url").map_err(row_error)?,
            cover_color: row.try_get("cover_color").map_err(row_error)?,
            banner_url: row.try_get("banner_url").map_err(row_error)?,
            synopsis: row.try_get("synopsis").map_err(row_error)?,
            status: row.try_get("status").map_err(row_error)?,
            format: row.try_get("format").map_err(row_error)?,
            season_year: row.try_get("season_year").map_err(row_error)?,
            total_episodes: row.try_get("total_episodes").map_err(row_error)?,
            duration_minutes: row.try_get("duration_minutes").map_err(row_error)?,
            average_score: row.try_get("average_score").map_err(row_error)?,
            genres,
            site_url: row.try_get("site_url").map_err(row_error)?,
            next_episode_number: row.try_get("next_episode_number").map_err(row_error)?,
            next_episode_airing_at: row.try_get("next_episode_airing_at").map_err(row_error)?,
            streaming_episodes,
            platform_links,
            manual_watch_url: row.try_get("manual_watch_url").map_err(row_error)?,
            manual_watch_label: row.try_get("manual_watch_label").map_err(row_error)?,
            is_following: is_following != 0,
            is_favorite: is_favorite != 0 && is_following != 0,
            notifications_muted: notifications_muted != 0,
            notification_delay_minutes,
            last_watched_episode: row.try_get("last_watched_episode").map_err(row_error)?,
            followed_at: row.try_get("followed_at").map_err(row_error)?,
            followed_at_episode: row.try_get("followed_at_episode").map_err(row_error)?,
            updated_at: row.try_get("updated_at").map_err(row_error)?,
            completed_at: row.try_get("completed_at").map_err(row_error)?,
            completion_source: row.try_get("completion_source").map_err(row_error)?,
            completion_manual_override: row
                .try_get::<i64, _>("completion_manual_override")
                .map_err(row_error)?
                != 0,
        });
    }

    let notification_rows = sqlx::query(SELECT_NOTIFICATIONS_SQL)
        .fetch_all(pool)
        .await
        .map_err(db_error)?;
    let mut notifications = Vec::with_capacity(notification_rows.len());
    for row in notification_rows {
        let delivered: i64 = row.try_get("delivered").map_err(row_error)?;
        let delivery_status: String = row.try_get("delivery_status").map_err(row_error)?;
        notifications.push(BackupNotification {
            anime_id: row.try_get("anime_id").map_err(row_error)?,
            episode_number: row.try_get("episode_number").map_err(row_error)?,
            notified_at: row.try_get("notified_at").map_err(row_error)?,
            delivered: u8::from(delivered != 0),
            delivery_status: Some(delivery_status),
            is_read: row.try_get::<i64, _>("is_read").map_err(row_error)? != 0,
            is_hidden: row.try_get::<i64, _>("is_hidden").map_err(row_error)? != 0,
        });
    }

    let dismissed_rows = sqlx::query(SELECT_DISMISSED_RECOMMENDATIONS_SQL)
        .fetch_all(pool)
        .await
        .map_err(db_error)?;
    let mut dismissed_recommendations = Vec::with_capacity(dismissed_rows.len());
    for row in dismissed_rows {
        dismissed_recommendations.push(BackupDismissedRecommendation {
            anime_id: row.try_get("anime_id").map_err(row_error)?,
            title_romaji: row.try_get("title_romaji").map_err(row_error)?,
            title_english: row.try_get("title_english").map_err(row_error)?,
            dismissed_at: row.try_get("dismissed_at").map_err(row_error)?,
        });
    }

    let group_rows = sqlx::query(SELECT_SERIES_GROUPS_SQL)
        .fetch_all(pool)
        .await
        .map_err(db_error)?;
    let mut series_groups: Vec<BackupSeriesGroup> = Vec::new();
    for row in group_rows {
        let id: String = row.try_get("id").map_err(row_error)?;
        let name: String = row.try_get("name").map_err(row_error)?;
        let grouping_mode: String = row.try_get("grouping_mode").map_err(row_error)?;
        let anime_id: i64 = row.try_get("anime_id").map_err(row_error)?;
        if let Some(group) = series_groups.last_mut().filter(|group| group.id == id) {
            if group.name != name || group.grouping_mode != grouping_mode {
                return Err("Stored series group metadata is inconsistent".to_owned());
            }
            group.anime_ids.push(anime_id);
        } else {
            series_groups.push(BackupSeriesGroup {
                id,
                name,
                grouping_mode,
                anime_ids: vec![anime_id],
            });
        }
    }

    let exported_at = OffsetDateTime::now_utc()
        .format(&Rfc3339)
        .map_err(|_| "Could not format backup timestamp".to_owned())?;

    Ok(BackupFile {
        app: BACKUP_APP.to_owned(),
        version: BACKUP_VERSION,
        exported_at,
        anime,
        notifications,
        series_groups,
        dismissed_recommendations,
        settings: export_settings(pool).await?,
    })
}

async fn export_settings(pool: &SqlitePool) -> Result<BackupSettings, String> {
    let rows = sqlx::query("SELECT key, value FROM settings")
        .fetch_all(pool)
        .await
        .map_err(db_error)?;
    let mut values = HashMap::with_capacity(rows.len());
    for row in rows {
        let key: String = row.try_get("key").map_err(row_error)?;
        let value: String = row.try_get("value").map_err(row_error)?;
        values.insert(key, value);
    }

    let language = parse_setting(&values, "language", default_language());
    let notifications_enabled = parse_setting(&values, "notifications_enabled", true);
    let notify_only_favorites = parse_setting(&values, "notify_only_favorites", false);
    let stored_notification_delay = parse_setting(&values, "notification_delay_minutes", 0_i64);
    let notification_delay_minutes = if NOTIFICATION_DELAYS.contains(&stored_notification_delay) {
        stored_notification_delay
    } else {
        0
    };
    let check_interval_minutes = parse_setting(&values, "check_interval_minutes", 60_i64);
    let preferred_platforms = parse_setting(
        &values,
        "preferred_platforms",
        vec![
            "Crunchyroll".to_owned(),
            "Netflix".to_owned(),
            "Other platforms".to_owned(),
        ],
    );
    let start_with_system = parse_setting(&values, "start_with_system", false);
    let auto_update = parse_setting(&values, "auto_update", false);

    let valid_interval = u64::try_from(check_interval_minutes)
        .ok()
        .filter(|minutes| scheduler::validate_check_interval(*minutes).is_ok())
        .unwrap_or(60);
    let mut seen = HashSet::new();
    let valid_platforms: Vec<String> = preferred_platforms
        .into_iter()
        .filter(|platform| PLATFORMS.contains(&platform.as_str()))
        .filter(|platform| seen.insert(platform.clone()))
        .take(PLATFORMS.len())
        .collect();

    Ok(BackupSettings {
        language: if LANGUAGES.contains(&language.as_str()) {
            language
        } else {
            default_language()
        },
        notifications_enabled,
        notify_only_favorites,
        notification_delay_minutes,
        check_interval_minutes: i64::try_from(valid_interval).unwrap_or(60),
        preferred_platforms: valid_platforms,
        start_with_system,
        auto_update,
    })
}

fn parse_setting<T: DeserializeOwned>(
    values: &HashMap<String, String>,
    key: &str,
    fallback: T,
) -> T {
    values
        .get(key)
        .and_then(|raw| serde_json::from_str(raw).ok())
        .unwrap_or(fallback)
}

async fn import_into_pool(pool: &SqlitePool, backup: &BackupFile) -> Result<(), String> {
    let mut transaction = pool.begin().await.map_err(db_error)?;
    let mut preferred_platforms = backup.settings.preferred_platforms.clone();
    if backup.version < OTHER_PLATFORM_DEFAULT_VERSION
        && !preferred_platforms.is_empty()
        && !preferred_platforms
            .iter()
            .any(|platform| platform == "Other platforms")
    {
        preferred_platforms.push("Other platforms".to_owned());
    }

    sqlx::query("DELETE FROM episode_notifications")
        .execute(&mut *transaction)
        .await
        .map_err(db_error)?;
    sqlx::query("DELETE FROM series_groups")
        .execute(&mut *transaction)
        .await
        .map_err(db_error)?;
    sqlx::query("DELETE FROM anime")
        .execute(&mut *transaction)
        .await
        .map_err(db_error)?;
    sqlx::query("DELETE FROM settings")
        .execute(&mut *transaction)
        .await
        .map_err(db_error)?;
    sqlx::query("DELETE FROM dismissed_recommendations")
        .execute(&mut *transaction)
        .await
        .map_err(db_error)?;
    sqlx::query("DELETE FROM recommendation_cache")
        .execute(&mut *transaction)
        .await
        .map_err(db_error)?;

    for anime in &backup.anime {
        let genres = serde_json::to_string(&anime.genres)
            .map_err(|_| "Could not encode anime genres".to_owned())?;
        let streaming_episodes = serde_json::to_string(&anime.streaming_episodes)
            .map_err(|_| "Could not encode streaming episodes".to_owned())?;
        let platform_links = serde_json::to_string(&anime.platform_links)
            .map_err(|_| "Could not encode platform links".to_owned())?;
        sqlx::query(INSERT_ANIME_SQL)
            .bind(anime.id)
            .bind(anime.title_romaji.as_str())
            .bind(anime.title_english.as_deref())
            .bind(anime.title_native.as_deref())
            .bind(anime.cover_url.as_deref())
            .bind(anime.cover_color.as_deref())
            .bind(anime.banner_url.as_deref())
            .bind(anime.synopsis.as_str())
            .bind(anime.status.as_str())
            .bind(anime.format.as_deref())
            .bind(anime.season_year)
            .bind(anime.total_episodes)
            .bind(anime.duration_minutes)
            .bind(anime.average_score)
            .bind(genres)
            .bind(anime.site_url.as_str())
            .bind(anime.next_episode_number)
            .bind(anime.next_episode_airing_at)
            .bind(streaming_episodes)
            .bind(platform_links)
            .bind(anime.manual_watch_url.as_deref())
            .bind(anime.manual_watch_label.as_deref())
            .bind(i64::from(anime.is_following))
            .bind(i64::from(anime.is_favorite && anime.is_following))
            .bind(i64::from(anime.notifications_muted))
            .bind(anime.notification_delay_minutes)
            .bind(anime.last_watched_episode)
            .bind(anime.followed_at)
            .bind(anime.followed_at_episode)
            .bind(anime.updated_at)
            .bind(anime.completed_at)
            .bind(anime.completion_source.as_deref())
            .bind(i64::from(anime.completion_manual_override))
            .execute(&mut *transaction)
            .await
            .map_err(db_error)?;
    }

    let group_updated_at = OffsetDateTime::now_utc().unix_timestamp();
    for group in &backup.series_groups {
        sqlx::query(
            "INSERT INTO series_groups (id, name, grouping_mode, updated_at) VALUES (?, ?, ?, ?)",
        )
        .bind(group.id.as_str())
        .bind(group.name.as_str())
        .bind(group.grouping_mode.as_str())
        .bind(group_updated_at)
        .execute(&mut *transaction)
        .await
        .map_err(db_error)?;
        for (position, anime_id) in group.anime_ids.iter().enumerate() {
            let position = i64::try_from(position)
                .map_err(|_| "Series group position is out of range".to_owned())?;
            sqlx::query(
                "INSERT INTO series_group_members (group_id, anime_id, position) VALUES (?, ?, ?)",
            )
            .bind(group.id.as_str())
            .bind(anime_id)
            .bind(position)
            .execute(&mut *transaction)
            .await
            .map_err(db_error)?;
        }
    }

    for notification in &backup.notifications {
        sqlx::query(INSERT_NOTIFICATION_SQL)
            .bind(notification.anime_id)
            .bind(notification.episode_number)
            .bind(notification.notified_at)
            .bind(i64::from(notification.delivered_flag()))
            .bind(notification.delivery_status())
            .bind(i64::from(notification.is_read))
            .bind(i64::from(notification.is_hidden))
            .execute(&mut *transaction)
            .await
            .map_err(db_error)?;
    }

    for dismissed in &backup.dismissed_recommendations {
        sqlx::query(INSERT_DISMISSED_RECOMMENDATION_SQL)
            .bind(dismissed.anime_id)
            .bind(dismissed.title_romaji.as_str())
            .bind(dismissed.title_english.as_deref())
            .bind(dismissed.dismissed_at)
            .execute(&mut *transaction)
            .await
            .map_err(db_error)?;
    }

    let settings = [
        (
            "language",
            serde_json::to_string(&backup.settings.language)
                .map_err(|_| "Could not encode settings".to_owned())?,
        ),
        (
            "notifications_enabled",
            serde_json::to_string(&backup.settings.notifications_enabled)
                .map_err(|_| "Could not encode settings".to_owned())?,
        ),
        (
            "notify_only_favorites",
            serde_json::to_string(&backup.settings.notify_only_favorites)
                .map_err(|_| "Could not encode settings".to_owned())?,
        ),
        (
            "notification_delay_minutes",
            serde_json::to_string(&backup.settings.notification_delay_minutes)
                .map_err(|_| "Could not encode settings".to_owned())?,
        ),
        (
            "check_interval_minutes",
            serde_json::to_string(&backup.settings.check_interval_minutes)
                .map_err(|_| "Could not encode settings".to_owned())?,
        ),
        (
            "preferred_platforms",
            serde_json::to_string(&preferred_platforms)
                .map_err(|_| "Could not encode settings".to_owned())?,
        ),
        (
            "start_with_system",
            serde_json::to_string(&backup.settings.start_with_system)
                .map_err(|_| "Could not encode settings".to_owned())?,
        ),
        (
            "auto_update",
            serde_json::to_string(&backup.settings.auto_update)
                .map_err(|_| "Could not encode settings".to_owned())?,
        ),
    ];
    let updated_at = OffsetDateTime::now_utc().unix_timestamp();
    for (key, value) in settings {
        sqlx::query(INSERT_SETTING_SQL)
            .bind(key)
            .bind(value)
            .bind(updated_at)
            .execute(&mut *transaction)
            .await
            .map_err(db_error)?;
    }

    transaction.commit().await.map_err(db_error)
}

fn backup_directory(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|path| path.join("backups"))
        .map_err(|_| "Could not resolve the backup directory".to_owned())
}

fn backup_filename() -> Result<String, String> {
    let timestamp = OffsetDateTime::now_utc()
        .format(&Rfc3339)
        .map_err(|_| "Could not format backup timestamp".to_owned())?;
    Ok(format!(
        "aniping-backup-{}.json",
        timestamp.replace(':', "-")
    ))
}

/// Writes a validated backup to `<app config dir>/backups/` and returns the path.
#[tauri::command]
pub async fn export_backup(app: AppHandle) -> Result<String, String> {
    let pool = sqlite_pool(&app).await?;
    let backup = export_from_pool(&pool).await?;
    backup.validate()?;

    let directory = backup_directory(&app)?;
    fs::create_dir_all(&directory).map_err(|error| {
        eprintln!("Failed to create backup directory: {error}");
        "Could not create the backup directory".to_owned()
    })?;
    restrict_directory_permissions(&directory);

    let filename = backup_filename()?;
    let path = directory.join(&filename);
    let temporary = directory.join(format!(".{filename}.tmp"));
    let json =
        serde_json::to_vec_pretty(&backup).map_err(|_| "Could not encode the backup".to_owned())?;

    write_private_file(&temporary, &json)?;
    fs::rename(&temporary, &path).map_err(|error| {
        let _ = fs::remove_file(&temporary);
        eprintln!("Failed to finalize backup file: {error}");
        "Could not finalize the backup file".to_owned()
    })?;

    Ok(path.to_string_lossy().into_owned())
}

/// Opens the app-owned backup directory in the system file manager. The
/// WebView never gets direct opener permissions and cannot choose the path.
#[tauri::command]
pub fn open_backup_directory(app: AppHandle) -> Result<(), String> {
    let directory = backup_directory(&app)?;
    fs::create_dir_all(&directory).map_err(|error| {
        eprintln!("Failed to create backup directory: {error}");
        "Could not create the backup directory".to_owned()
    })?;
    restrict_directory_permissions(&directory);

    app.opener()
        .open_path(directory.to_string_lossy().into_owned(), None::<&str>)
        .map_err(|error| {
            eprintln!("Failed to open backup directory: {error}");
            "Could not open the backup directory".to_owned()
        })
}

/// Replaces the database contents with a validated backup inside one transaction.
#[tauri::command]
pub async fn import_backup(app: AppHandle, backup_json: String) -> Result<(), String> {
    let backup = parse_backup_json(&backup_json)?;
    let pool = sqlite_pool(&app).await?;
    import_into_pool(&pool, &backup).await
}

#[cfg(unix)]
fn open_private_file(path: &std::path::Path) -> std::io::Result<fs::File> {
    use std::os::unix::fs::OpenOptionsExt;

    fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(path)
}

#[cfg(not(unix))]
fn open_private_file(path: &std::path::Path) -> std::io::Result<fs::File> {
    // Windows relies on per-user %APPDATA% ACLs; keep create_new to avoid clobbering.
    fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
}

fn write_private_file(path: &std::path::Path, bytes: &[u8]) -> Result<(), String> {
    use std::io::Write;

    let mut file = open_private_file(path).map_err(|error| {
        eprintln!("Failed to create backup file: {error}");
        "Could not write the backup file".to_owned()
    })?;
    file.write_all(bytes).map_err(|error| {
        let _ = fs::remove_file(path);
        eprintln!("Failed to write backup file: {error}");
        "Could not write the backup file".to_owned()
    })?;
    Ok(())
}

#[cfg(unix)]
fn restrict_directory_permissions(path: &std::path::Path) {
    use std::os::unix::fs::PermissionsExt;
    if let Err(error) = fs::set_permissions(path, fs::Permissions::from_mode(0o700)) {
        eprintln!("Failed to restrict backup directory permissions: {error}");
    }
}

#[cfg(not(unix))]
fn restrict_directory_permissions(_path: &std::path::Path) {}

#[cfg(test)]
mod tests {
    use super::{
        BACKUP_APP, BACKUP_VERSION, BackupAnime, BackupDismissedRecommendation, BackupFile,
        BackupNotification, BackupPlatformLink, BackupSeriesGroup, BackupSettings,
        BackupStreamingEpisode, LEGACY_BACKUP_APP, MAX_BACKUP_BYTES, backup_filename,
        export_from_pool, import_into_pool, parse_backup_json, write_private_file,
    };
    use sqlx::SqlitePool;
    use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};

    async fn memory_pool() -> SqlitePool {
        let options = SqliteConnectOptions::new().in_memory(true);
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(options)
            .await
            .expect("in-memory sqlite pool");
        sqlx::raw_sql(include_str!("../migrations/0001_initial.sql"))
            .execute(&pool)
            .await
            .expect("initial schema");
        sqlx::raw_sql(include_str!(
            "../migrations/0002_notification_history_index.sql"
        ))
        .execute(&pool)
        .await
        .expect("notification index");
        sqlx::raw_sql(include_str!(
            "../migrations/0003_notification_delivery_status.sql"
        ))
        .execute(&pool)
        .await
        .expect("notification delivery status");
        sqlx::raw_sql(include_str!("../migrations/0004_add_platform_links.sql"))
            .execute(&pool)
            .await
            .expect("platform links");
        sqlx::raw_sql(include_str!(
            "../migrations/0005_notification_read_hidden_state.sql"
        ))
        .execute(&pool)
        .await
        .expect("notification read and hidden state");
        sqlx::raw_sql(include_str!(
            "../migrations/0006_add_other_platform_default.sql"
        ))
        .execute(&pool)
        .await
        .expect("other platform default");
        sqlx::raw_sql(include_str!("../migrations/0007_add_favorite_anime.sql"))
            .execute(&pool)
            .await
            .expect("favorite anime");
        sqlx::raw_sql(include_str!("../migrations/0008_add_notification_mute.sql"))
            .execute(&pool)
            .await
            .expect("notification mute flag");
        sqlx::raw_sql(include_str!(
            "../migrations/0009_add_notification_delay.sql"
        ))
        .execute(&pool)
        .await
        .expect("notification delay");
        sqlx::raw_sql(include_str!("../migrations/0010_add_watched_episode.sql"))
            .execute(&pool)
            .await
            .expect("watched episode");
        sqlx::raw_sql(include_str!(
            "../migrations/0011_add_manual_watch_label.sql"
        ))
        .execute(&pool)
        .await
        .expect("manual watch label");
        sqlx::raw_sql(include_str!("../migrations/0012_add_recommendations.sql"))
            .execute(&pool)
            .await
            .expect("recommendations");
        sqlx::raw_sql(include_str!("../migrations/0013_add_completed_anime.sql"))
            .execute(&pool)
            .await
            .expect("completed anime");
        sqlx::raw_sql(include_str!("../migrations/0014_add_series_groups.sql"))
            .execute(&pool)
            .await
            .expect("series groups");
        pool
    }

    fn sample_backup() -> BackupFile {
        BackupFile {
            app: BACKUP_APP.to_owned(),
            version: BACKUP_VERSION,
            exported_at: "2026-12-21T18:00:00Z".to_owned(),
            anime: vec![BackupAnime {
                id: 21,
                title_romaji: "ONE PIECE".to_owned(),
                title_english: Some("One Piece".to_owned()),
                title_native: Some("ワンピース".to_owned()),
                cover_url: Some(
                    "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/21.jpg"
                        .to_owned(),
                ),
                cover_color: Some("#e4a15c".to_owned()),
                banner_url: None,
                synopsis: "A pirate adventure.".to_owned(),
                status: "RELEASING".to_owned(),
                format: Some("TV".to_owned()),
                season_year: Some(1999),
                total_episodes: None,
                duration_minutes: Some(24),
                average_score: Some(88),
                genres: vec!["Action".to_owned()],
                site_url: "https://anilist.co/anime/21".to_owned(),
                next_episode_number: Some(1182),
                next_episode_airing_at: Some(1_900_000_000),
                streaming_episodes: vec![BackupStreamingEpisode {
                    title: "Episode 1181".to_owned(),
                    url: "https://www.crunchyroll.com/watch/example".to_owned(),
                    site: "Crunchyroll".to_owned(),
                }],
                platform_links: vec![BackupPlatformLink {
                    site: "Crunchyroll".to_owned(),
                    url: "https://www.crunchyroll.com/series/example".to_owned(),
                    language: Some("English".to_owned()),
                }],
                manual_watch_url: Some("https://example.com/watch".to_owned()),
                manual_watch_label: Some("Animesonline".to_owned()),
                is_following: true,
                is_favorite: true,
                notifications_muted: false,
                notification_delay_minutes: Some(360),
                last_watched_episode: 1179,
                followed_at: 1_700_000_000,
                followed_at_episode: Some(1181),
                updated_at: 1_700_000_000,
                completed_at: None,
                completion_source: None,
                completion_manual_override: false,
            }],
            notifications: vec![
                BackupNotification {
                    anime_id: 21,
                    episode_number: 1179,
                    notified_at: 1_699_999_000,
                    delivered: 0,
                    delivery_status: Some("skipped".to_owned()),
                    is_read: false,
                    is_hidden: false,
                },
                BackupNotification {
                    anime_id: 21,
                    episode_number: 1180,
                    notified_at: 1_700_000_000,
                    delivered: 0,
                    delivery_status: Some("failed".to_owned()),
                    is_read: false,
                    is_hidden: false,
                },
                BackupNotification {
                    anime_id: 21,
                    episode_number: 1181,
                    notified_at: 1_700_000_100,
                    delivered: 1,
                    delivery_status: Some("delivered".to_owned()),
                    is_read: true,
                    is_hidden: true,
                },
            ],
            series_groups: vec![BackupSeriesGroup {
                id: "manual:21".to_owned(),
                name: "One Piece".to_owned(),
                grouping_mode: "manual".to_owned(),
                anime_ids: vec![21],
            }],
            dismissed_recommendations: vec![BackupDismissedRecommendation {
                anime_id: 154587,
                title_romaji: "Sousou no Frieren".to_owned(),
                title_english: Some("Frieren: Beyond Journey's End".to_owned()),
                dismissed_at: 1_700_000_200,
            }],
            settings: BackupSettings {
                language: "en-US".to_owned(),
                notifications_enabled: true,
                notify_only_favorites: false,
                notification_delay_minutes: 1440,
                check_interval_minutes: 60,
                preferred_platforms: vec![
                    "Crunchyroll".to_owned(),
                    "Netflix".to_owned(),
                    "Other platforms".to_owned(),
                ],
                start_with_system: false,
                auto_update: false,
            },
        }
    }

    #[test]
    fn validates_a_well_formed_backup() {
        sample_backup().validate().expect("valid backup");
    }

    #[test]
    fn validates_series_group_membership_and_mode() {
        let mut backup = sample_backup();
        backup.series_groups[0].anime_ids.push(999);
        assert!(backup.validate().is_err());

        let mut backup = sample_backup();
        backup.series_groups[0].grouping_mode = "automatic".to_owned();
        assert!(backup.validate().is_err());

        let mut backup = sample_backup();
        let duplicate = backup.series_groups[0].clone();
        backup.series_groups.push(duplicate);
        assert!(backup.validate().is_err());
    }

    #[test]
    fn defaults_legacy_backup_language_and_rejects_unknown_language() {
        let mut legacy = serde_json::to_value(sample_backup()).expect("serialize backup");
        legacy["app"] = LEGACY_BACKUP_APP.into();
        legacy["version"] = 1.into();
        legacy["settings"]
            .as_object_mut()
            .expect("settings object")
            .remove("language");
        let parsed: BackupFile = serde_json::from_value(legacy).expect("legacy backup");
        assert_eq!(parsed.settings.language, "en-US");

        let mut invalid = sample_backup();
        invalid.settings.language = "fr-FR".to_owned();
        assert!(invalid.validate().is_err());
    }

    #[test]
    fn defaults_mute_and_favorites_only_for_old_backups() {
        let mut legacy = serde_json::to_value(sample_backup()).expect("serialize backup");
        legacy["version"] = 6.into();
        legacy["anime"][0]
            .as_object_mut()
            .expect("anime object")
            .remove("notificationsMuted");
        legacy["settings"]
            .as_object_mut()
            .expect("settings object")
            .remove("notify_only_favorites");
        legacy["anime"][0]
            .as_object_mut()
            .expect("anime object")
            .remove("notificationDelayMinutes");
        legacy["anime"][0]
            .as_object_mut()
            .expect("anime object")
            .remove("lastWatchedEpisode");
        legacy["settings"]
            .as_object_mut()
            .expect("settings object")
            .remove("notification_delay_minutes");

        let parsed: BackupFile = serde_json::from_value(legacy).expect("version six backup");
        parsed.validate().expect("version six backup remains valid");
        assert!(!parsed.anime[0].notifications_muted);
        assert!(!parsed.settings.notify_only_favorites);
        assert_eq!(parsed.anime[0].notification_delay_minutes, None);
        assert_eq!(parsed.anime[0].last_watched_episode, 0);
        assert_eq!(parsed.settings.notification_delay_minutes, 0);

        let mut version_seven = sample_backup();
        version_seven.version = 7;
        version_seven
            .validate()
            .expect("version seven backup remains valid");
        let exported = serde_json::to_value(&version_seven).expect("serialize version seven");
        assert_eq!(
            exported["settings"]["notification_delay_minutes"],
            serde_json::json!(1440)
        );
        assert_eq!(
            exported["anime"][0]["notificationDelayMinutes"],
            serde_json::json!(360)
        );
    }

    #[test]
    fn rejects_invalid_watched_progress() {
        let mut backup = sample_backup();
        backup.anime[0].last_watched_episode = -1;
        assert!(backup.validate().is_err());

        let mut backup = sample_backup();
        backup.anime[0].last_watched_episode = 20_001;
        assert!(backup.validate().is_err());
    }

    #[test]
    fn rejects_invalid_notification_delays() {
        let mut backup = sample_backup();
        backup.settings.notification_delay_minutes = 45;
        assert!(backup.validate().is_err());

        let mut backup = sample_backup();
        backup.anime[0].notification_delay_minutes = Some(90);
        assert!(backup.validate().is_err());
    }

    #[tokio::test]
    async fn round_trips_mute_and_favorites_only_in_current_backups() {
        let pool = memory_pool().await;
        let mut backup = sample_backup();
        backup.anime[0].notifications_muted = true;
        backup.settings.notify_only_favorites = true;
        backup.settings.auto_update = true;
        backup.validate().expect("valid backup");

        import_into_pool(&pool, &backup).await.expect("import");
        let exported = export_from_pool(&pool).await.expect("export");
        assert!(exported.anime[0].notifications_muted);
        assert!(exported.settings.notify_only_favorites);
        assert_eq!(exported.anime[0].notification_delay_minutes, Some(360));
        assert_eq!(exported.anime[0].last_watched_episode, 1179);
        assert_eq!(exported.settings.notification_delay_minutes, 1440);
        assert!(exported.settings.auto_update);
        assert_eq!(
            exported.anime[0].manual_watch_label.as_deref(),
            Some("Animesonline")
        );
        assert_eq!(exported.series_groups, backup.series_groups);
    }

    #[tokio::test]
    async fn round_trips_automatic_group_order_and_imports_old_backups_without_groups() {
        let pool = memory_pool().await;
        let mut backup = sample_backup();
        let mut second_anime = backup.anime[0].clone();
        second_anime.id = 22;
        second_anime.title_romaji = "One Piece: Second Season".to_owned();
        second_anime.title_english = Some("One Piece: Second Season".to_owned());
        backup.anime.push(second_anime);
        backup.series_groups = vec![BackupSeriesGroup {
            id: "auto:21".to_owned(),
            name: "One Piece".to_owned(),
            grouping_mode: "automatic".to_owned(),
            anime_ids: vec![22, 21],
        }];

        import_into_pool(&pool, &backup)
            .await
            .expect("import grouped backup");
        let exported = export_from_pool(&pool)
            .await
            .expect("export grouped backup");
        assert_eq!(exported.series_groups, backup.series_groups);

        let mut legacy_json = serde_json::to_value(sample_backup()).expect("serialize backup");
        legacy_json["version"] = 13.into();
        legacy_json
            .as_object_mut()
            .expect("backup object")
            .remove("seriesGroups");
        let legacy: BackupFile =
            serde_json::from_value(legacy_json).expect("version thirteen backup");
        legacy.validate().expect("legacy backup remains valid");
        assert!(legacy.series_groups.is_empty());

        import_into_pool(&pool, &legacy)
            .await
            .expect("import legacy backup");
        let exported_legacy = export_from_pool(&pool)
            .await
            .expect("export after legacy import");
        assert!(exported_legacy.series_groups.is_empty());
    }

    #[test]
    fn defaults_manual_watch_label_in_version_nine_backups_and_preserves_it_in_version_ten() {
        let mut legacy = serde_json::to_value(sample_backup()).expect("serialize backup");
        legacy["version"] = 9.into();
        legacy["anime"][0]
            .as_object_mut()
            .expect("anime object")
            .remove("manualWatchLabel");
        let parsed: BackupFile = serde_json::from_value(legacy).expect("version nine backup");
        parsed
            .validate()
            .expect("version nine backup remains valid");
        assert_eq!(parsed.anime[0].manual_watch_label, None);

        let current = sample_backup();
        current.validate().expect("version ten backup");
        let serialized = serde_json::to_value(&current).expect("serialize current backup");
        assert_eq!(
            serialized["anime"][0]["manualWatchLabel"],
            serde_json::json!("Animesonline")
        );
    }

    #[test]
    fn defaults_auto_update_in_version_ten_backups_and_preserves_it_in_version_eleven() {
        let mut legacy = serde_json::to_value(sample_backup()).expect("serialize backup");
        legacy["version"] = 10.into();
        legacy["settings"]
            .as_object_mut()
            .expect("settings object")
            .remove("auto_update");
        let parsed: BackupFile = serde_json::from_value(legacy).expect("version ten backup");
        parsed.validate().expect("version ten backup remains valid");
        assert!(!parsed.settings.auto_update);

        let mut current = sample_backup();
        current.settings.auto_update = true;
        current.validate().expect("version eleven backup");
        let serialized = serde_json::to_value(&current).expect("serialize current backup");
        assert_eq!(
            serialized["settings"]["auto_update"],
            serde_json::json!(true)
        );
    }

    #[test]
    fn rejects_invalid_manual_watch_labels() {
        let mut empty = sample_backup();
        empty.anime[0].manual_watch_label = Some("   ".to_owned());
        assert!(empty.validate().is_err());

        let mut too_long = sample_backup();
        too_long.anime[0].manual_watch_label = Some("a".repeat(81));
        assert!(too_long.validate().is_err());
    }

    #[tokio::test]
    async fn imports_version_eight_backup_without_watched_progress() {
        let pool = memory_pool().await;
        let mut legacy = serde_json::to_value(sample_backup()).expect("serialize backup");
        legacy["version"] = 8.into();
        legacy["anime"][0]
            .as_object_mut()
            .expect("anime object")
            .remove("lastWatchedEpisode");

        let parsed: BackupFile = serde_json::from_value(legacy).expect("version eight backup");
        parsed
            .validate()
            .expect("version eight backup remains valid");
        assert_eq!(parsed.anime[0].last_watched_episode, 0);

        import_into_pool(&pool, &parsed)
            .await
            .expect("import version eight backup");
        let exported = export_from_pool(&pool).await.expect("export");
        assert_eq!(exported.anime[0].last_watched_episode, 0);
    }

    #[test]
    fn imports_legacy_notification_rows_without_delivery_status() {
        let mut legacy = serde_json::to_value(sample_backup()).expect("serialize backup");
        legacy["app"] = LEGACY_BACKUP_APP.into();
        legacy["version"] = 1.into();
        let anime = legacy["anime"][0].as_object_mut().expect("anime object");
        anime.remove("platformLinks");
        anime.remove("isFavorite");
        anime.remove("notificationsMuted");
        for notification in legacy["notifications"]
            .as_array_mut()
            .expect("notifications array")
        {
            let object = notification.as_object_mut().expect("notification object");
            object.remove("deliveryStatus");
            object.remove("isRead");
            object.remove("isHidden");
        }
        legacy["settings"]
            .as_object_mut()
            .expect("settings object")
            .remove("notify_only_favorites");
        legacy["anime"][0]
            .as_object_mut()
            .expect("anime object")
            .remove("notificationDelayMinutes");
        legacy["settings"]
            .as_object_mut()
            .expect("settings object")
            .remove("notification_delay_minutes");

        let parsed: BackupFile = serde_json::from_value(legacy).expect("legacy backup");
        parsed.validate().expect("legacy rows remain valid");
        assert_eq!(parsed.anime[0].notification_delay_minutes, None);
        assert_eq!(parsed.settings.notification_delay_minutes, 0);
        assert_eq!(parsed.notifications[0].delivery_status(), "skipped");
        assert_eq!(parsed.notifications[0].delivered_flag(), 0);
        assert_eq!(parsed.notifications[2].delivery_status(), "unknown");
        assert!(
            parsed
                .notifications
                .iter()
                .all(|notification| !notification.is_read && !notification.is_hidden)
        );
        assert!(parsed.anime[0].platform_links.is_empty());
        assert!(!parsed.anime[0].is_favorite);
        assert!(!parsed.anime[0].notifications_muted);
        assert!(!parsed.settings.notify_only_favorites);
    }

    #[test]
    fn imports_version_two_backups_without_platform_links() {
        let mut legacy = serde_json::to_value(sample_backup()).expect("serialize backup");
        legacy["version"] = 2.into();
        let anime = legacy["anime"][0].as_object_mut().expect("anime object");
        anime.remove("platformLinks");
        anime.remove("isFavorite");
        anime.remove("notificationDelayMinutes");
        legacy["settings"]
            .as_object_mut()
            .expect("settings object")
            .remove("notification_delay_minutes");

        let parsed: BackupFile = serde_json::from_value(legacy).expect("version two backup");
        parsed.validate().expect("version two backup remains valid");
        assert!(parsed.anime[0].platform_links.is_empty());
        assert!(!parsed.anime[0].is_favorite);
        assert_eq!(parsed.anime[0].notification_delay_minutes, None);
        assert_eq!(parsed.settings.notification_delay_minutes, 0);
    }

    #[tokio::test]
    async fn imports_version_five_backup_without_favorites_and_preserves_platform_choices() {
        let pool = memory_pool().await;
        let mut legacy = serde_json::to_value(sample_backup()).expect("serialize backup");
        legacy["version"] = 5.into();
        legacy["anime"][0]
            .as_object_mut()
            .expect("anime object")
            .remove("isFavorite");
        legacy["settings"]["preferred_platforms"] = serde_json::json!(["Netflix"]);
        legacy["anime"][0]
            .as_object_mut()
            .expect("anime object")
            .remove("notificationDelayMinutes");
        legacy["settings"]
            .as_object_mut()
            .expect("settings object")
            .remove("notification_delay_minutes");

        let parsed: BackupFile = serde_json::from_value(legacy).expect("version five backup");
        parsed
            .validate()
            .expect("version five backup remains valid");
        assert!(!parsed.anime[0].is_favorite);
        assert_eq!(parsed.anime[0].notification_delay_minutes, None);
        assert_eq!(parsed.settings.notification_delay_minutes, 0);

        import_into_pool(&pool, &parsed)
            .await
            .expect("import version five backup");
        let exported = export_from_pool(&pool).await.expect("export");
        assert!(!exported.anime[0].is_favorite);
        assert_eq!(exported.settings.preferred_platforms, vec!["Netflix"]);
    }

    #[test]
    fn rejects_wrong_app_version_urls_and_duplicates() {
        let mut backup = sample_backup();
        backup.app = "other".to_owned();
        assert!(backup.validate().is_err());

        let mut backup = sample_backup();
        backup.version = 15;
        assert!(backup.validate().is_err());

        let mut backup = sample_backup();
        backup.anime[0].is_following = false;
        backup.anime[0].is_favorite = true;
        assert!(backup.validate().is_err());

        let mut backup = sample_backup();
        backup.anime[0].site_url = "http://anilist.co/anime/21".to_owned();
        assert!(backup.validate().is_err());

        let mut backup = sample_backup();
        backup.anime[0].manual_watch_url = Some("javascript:alert(1)".to_owned());
        assert!(backup.validate().is_err());

        let mut backup = sample_backup();
        backup.anime[0].platform_links[0].url =
            "http://www.crunchyroll.com/series/example".to_owned();
        assert!(backup.validate().is_err());

        let mut backup = sample_backup();
        let duplicate_anime = backup.anime[0].clone();
        backup.anime.push(duplicate_anime);
        assert!(backup.validate().is_err());

        let mut backup = sample_backup();
        let duplicate_notification = backup.notifications[0].clone();
        backup.notifications.push(duplicate_notification);
        assert!(backup.validate().is_err());

        let mut backup = sample_backup();
        backup.notifications[0].anime_id = 999;
        assert!(backup.validate().is_err());

        let mut backup = sample_backup();
        backup.settings.preferred_platforms = vec!["Unknown".to_owned()];
        assert!(backup.validate().is_err());
    }

    #[test]
    fn rejects_oversized_or_malformed_json() {
        let oversized = "x".repeat(MAX_BACKUP_BYTES + 1);
        assert!(parse_backup_json(&oversized).is_err());
        assert!(parse_backup_json("{not-json").is_err());
        assert!(parse_backup_json(r#"{"app":"aniping"}"#).is_err());
    }

    #[tokio::test]
    async fn imports_and_exports_a_backup() {
        let pool = memory_pool().await;
        let backup = sample_backup();

        import_into_pool(&pool, &backup).await.expect("import");
        let exported = export_from_pool(&pool).await.expect("export");

        assert_eq!(exported.anime, backup.anime);
        assert_eq!(exported.notifications, backup.notifications);
        assert_eq!(
            exported.dismissed_recommendations,
            backup.dismissed_recommendations
        );
        assert_eq!(exported.settings, backup.settings);
    }

    #[test]
    fn defaults_dismissed_recommendations_in_version_eleven_backups_and_preserves_them_in_version_twelve()
     {
        let mut legacy = serde_json::to_value(sample_backup()).expect("serialize backup");
        legacy["version"] = 11.into();
        legacy
            .as_object_mut()
            .expect("backup object")
            .remove("dismissedRecommendations");
        let parsed: BackupFile = serde_json::from_value(legacy).expect("version eleven backup");
        parsed
            .validate()
            .expect("version eleven backup remains valid");
        assert!(parsed.dismissed_recommendations.is_empty());

        let current = sample_backup();
        current.validate().expect("version twelve backup");
        let serialized = serde_json::to_value(&current).expect("serialize current backup");
        assert_eq!(
            serialized["dismissedRecommendations"][0]["animeId"],
            serde_json::json!(154587)
        );
    }

    #[test]
    fn rejects_invalid_dismissed_recommendations() {
        let mut empty_title = sample_backup();
        empty_title.dismissed_recommendations[0].title_romaji = "   ".to_owned();
        assert!(empty_title.validate().is_err());

        let mut negative_time = sample_backup();
        negative_time.dismissed_recommendations[0].dismissed_at = -1;
        assert!(negative_time.validate().is_err());

        let mut duplicate = sample_backup();
        let repeated = duplicate.dismissed_recommendations[0].clone();
        duplicate.dismissed_recommendations.push(repeated);
        assert!(duplicate.validate().is_err());
    }

    #[tokio::test]
    async fn round_trips_dismissed_recommendations_and_omits_the_cache() {
        let pool = memory_pool().await;
        let backup = sample_backup();
        backup.validate().expect("valid backup");

        import_into_pool(&pool, &backup).await.expect("import");
        sqlx::query(
            "INSERT INTO recommendation_cache (id, payload, updated_at) VALUES (1, '{}', 10)",
        )
        .execute(&pool)
        .await
        .expect("seed cache");

        let exported = export_from_pool(&pool).await.expect("export");
        assert_eq!(
            exported.dismissed_recommendations,
            backup.dismissed_recommendations
        );
        let serialized = serde_json::to_value(&exported).expect("serialize export");
        assert!(serialized.get("cache").is_none());
        assert!(serialized.get("recommendationCache").is_none());

        let mut cleared = sample_backup();
        cleared.dismissed_recommendations.clear();
        import_into_pool(&pool, &cleared)
            .await
            .expect("import without dismissals");
        let dismissed_count: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM dismissed_recommendations")
                .fetch_one(&pool)
                .await
                .expect("count dismissals");
        assert_eq!(dismissed_count, 0);
        let cache_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM recommendation_cache")
            .fetch_one(&pool)
            .await
            .expect("count cache rows");
        assert_eq!(cache_count, 0);
    }

    #[tokio::test]
    async fn importing_legacy_backup_does_not_assume_old_enabled_notifications_were_delivered() {
        let pool = memory_pool().await;
        let mut legacy = serde_json::to_value(sample_backup()).expect("serialize backup");
        legacy["app"] = LEGACY_BACKUP_APP.into();
        legacy["version"] = 1.into();
        let anime = legacy["anime"][0].as_object_mut().expect("anime object");
        anime.remove("platformLinks");
        anime.remove("isFavorite");
        anime.remove("notificationDelayMinutes");
        for notification in legacy["notifications"]
            .as_array_mut()
            .expect("notifications array")
        {
            let object = notification.as_object_mut().expect("notification object");
            object.remove("deliveryStatus");
            object.remove("isRead");
            object.remove("isHidden");
        }
        legacy["settings"]
            .as_object_mut()
            .expect("settings object")
            .remove("notification_delay_minutes");
        let backup: BackupFile = serde_json::from_value(legacy).expect("legacy backup");

        import_into_pool(&pool, &backup)
            .await
            .expect("legacy import");
        let exported = export_from_pool(&pool).await.expect("export migrated rows");
        assert!(exported.anime[0].platform_links.is_empty());
        assert!(!exported.anime[0].is_favorite);
        assert_eq!(exported.anime[0].notification_delay_minutes, None);
        assert_eq!(exported.settings.notification_delay_minutes, 0);

        assert_eq!(
            exported
                .notifications
                .iter()
                .map(|notification| notification.delivery_status.as_deref())
                .collect::<Vec<_>>(),
            vec![Some("skipped"), Some("skipped"), Some("unknown")]
        );
        assert!(
            exported
                .settings
                .preferred_platforms
                .contains(&"Other platforms".to_owned())
        );
        assert!(
            exported
                .notifications
                .iter()
                .all(|notification| notification.delivered == 0)
        );
        assert!(
            exported
                .notifications
                .iter()
                .all(|notification| !notification.is_read && !notification.is_hidden)
        );
    }

    #[tokio::test]
    async fn import_rolls_back_on_a_database_error() {
        let pool = memory_pool().await;
        sqlx::query(
            "INSERT INTO anime (id, title_romaji, status, site_url, followed_at, updated_at) \
             VALUES (1, 'Cowboy Bebop', 'FINISHED', 'https://anilist.co/anime/1', 10, 10)",
        )
        .execute(&pool)
        .await
        .expect("seed anime");

        let mut invalid = sample_backup();
        let duplicate_anime = invalid.anime[0].clone();
        invalid.anime.push(duplicate_anime);
        assert!(
            import_into_pool(&pool, &invalid).await.is_err(),
            "duplicate primary key must fail"
        );

        let title: String = sqlx::query_scalar("SELECT title_romaji FROM anime WHERE id = 1")
            .fetch_one(&pool)
            .await
            .expect("seed row still present");
        assert_eq!(title, "Cowboy Bebop");
        let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM anime")
            .fetch_one(&pool)
            .await
            .expect("count anime");
        assert_eq!(count, 1, "partial import must be rolled back");
    }

    #[test]
    fn backup_filename_avoids_windows_reserved_characters() {
        let name = backup_filename().expect("backup filename");
        assert!(name.starts_with("aniping-backup-"));
        assert!(name.ends_with(".json"));
        for reserved in ['<', '>', ':', '"', '/', '\\', '|', '?', '*'] {
            assert!(
                !name.contains(reserved),
                "filename {name} must not contain {reserved}"
            );
        }
    }

    #[test]
    fn defaults_completion_state_in_version_twelve_backups() {
        let mut legacy = serde_json::to_value(sample_backup()).expect("serialize backup");
        legacy["version"] = 12.into();
        let anime = legacy["anime"][0].as_object_mut().expect("anime object");
        anime.remove("completedAt");
        anime.remove("completionSource");
        anime.remove("completionManualOverride");
        let parsed: BackupFile = serde_json::from_value(legacy).expect("version twelve backup");
        parsed
            .validate()
            .expect("version twelve backup remains valid");
        assert_eq!(parsed.anime[0].completed_at, None);
        assert_eq!(parsed.anime[0].completion_source, None);
        assert!(!parsed.anime[0].completion_manual_override);
    }

    #[tokio::test]
    async fn round_trips_completion_state() {
        let pool = memory_pool().await;
        let mut backup = sample_backup();
        backup.anime[0].completed_at = Some(1_700_000_500);
        backup.anime[0].completion_source = Some("manual".to_owned());
        backup.anime[0].completion_manual_override = false;
        backup.validate().expect("valid completed backup");

        import_into_pool(&pool, &backup).await.expect("import");
        let exported = export_from_pool(&pool).await.expect("export");
        assert_eq!(exported.anime[0].completed_at, Some(1_700_000_500));
        assert_eq!(
            exported.anime[0].completion_source.as_deref(),
            Some("manual")
        );
        assert!(!exported.anime[0].completion_manual_override);

        let mut removed = sample_backup();
        removed.anime[0].completion_manual_override = true;
        removed.validate().expect("valid manually removed backup");
        import_into_pool(&pool, &removed).await.expect("import");
        let exported = export_from_pool(&pool).await.expect("export");
        assert_eq!(exported.anime[0].completed_at, None);
        assert_eq!(exported.anime[0].completion_source, None);
        assert!(exported.anime[0].completion_manual_override);
    }

    #[test]
    fn rejects_invalid_completion_state() {
        let mut invalid_source = sample_backup();
        invalid_source.anime[0].completed_at = Some(10);
        invalid_source.anime[0].completion_source = Some("unknown".to_owned());
        assert!(invalid_source.validate().is_err());

        let mut missing_source = sample_backup();
        missing_source.anime[0].completed_at = Some(10);
        assert!(missing_source.validate().is_err());

        let mut override_while_completed = sample_backup();
        override_while_completed.anime[0].completed_at = Some(10);
        override_while_completed.anime[0].completion_source = Some("auto".to_owned());
        override_while_completed.anime[0].completion_manual_override = true;
        assert!(override_while_completed.validate().is_err());

        let mut unfollowed = sample_backup();
        unfollowed.anime[0].is_following = false;
        unfollowed.anime[0].is_favorite = false;
        unfollowed.anime[0].completed_at = Some(10);
        unfollowed.anime[0].completion_source = Some("auto".to_owned());
        assert!(unfollowed.validate().is_err());
    }

    #[test]
    fn write_private_file_creates_new_file_and_refuses_overwrite() {
        let unique = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .expect("system clock is after unix epoch")
            .as_nanos();
        let path = std::env::temp_dir().join(format!(
            "aniping-private-file-{}-{unique}.json",
            std::process::id()
        ));

        write_private_file(&path, b"initial").expect("write new file");
        assert_eq!(
            std::fs::read_to_string(&path).expect("read new file"),
            "initial"
        );
        assert!(
            write_private_file(&path, b"overwrite").is_err(),
            "existing file must not be overwritten"
        );
        assert_eq!(
            std::fs::read_to_string(&path).expect("read original content"),
            "initial"
        );

        let _ = std::fs::remove_file(&path);
    }
}
