use tauri_plugin_sql::{Migration, MigrationKind};

/// Connection string used by both the frontend SQL client and the Rust commands.
pub const DATABASE_URL: &str = "sqlite:aniping.db";

/// Ordered schema migrations. SQL lives in `src-tauri/migrations/`.
pub fn migrations() -> Vec<Migration> {
    vec![
        Migration {
            version: 1,
            description: "create initial schema",
            sql: include_str!("../migrations/0001_initial.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "add notification history index",
            sql: include_str!("../migrations/0002_notification_history_index.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "track notification delivery status",
            sql: include_str!("../migrations/0003_notification_delivery_status.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 4,
            description: "store AniList streaming platform links",
            sql: include_str!("../migrations/0004_add_platform_links.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "persist notification read and hidden state",
            sql: include_str!("../migrations/0005_notification_read_hidden_state.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 6,
            description: "enable unknown streaming platforms by default",
            sql: include_str!("../migrations/0006_add_other_platform_default.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 7,
            description: "add favorite flag to anime",
            sql: include_str!("../migrations/0007_add_favorite_anime.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 8,
            description: "add per-anime notification mute flag",
            sql: include_str!("../migrations/0008_add_notification_mute.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 9,
            description: "add notification delay settings",
            sql: include_str!("../migrations/0009_add_notification_delay.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 10,
            description: "track last watched episode",
            sql: include_str!("../migrations/0010_add_watched_episode.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 11,
            description: "add manual watch link label",
            sql: include_str!("../migrations/0011_add_manual_watch_label.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 12,
            description: "add recommendation dismissals and cache",
            sql: include_str!("../migrations/0012_add_recommendations.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 13,
            description: "add completed anime state",
            sql: include_str!("../migrations/0013_add_completed_anime.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 14,
            description: "add automatic anime series groups",
            sql: include_str!("../migrations/0014_add_series_groups.sql"),
            kind: MigrationKind::Up,
        },
    ]
}

#[cfg(test)]
mod tests {
    use std::borrow::Cow;
    use std::path::PathBuf;
    use std::time::{SystemTime, UNIX_EPOCH};

    use sqlx::SqlSafeStr;
    use sqlx::migrate::{Migration as SqlxMigration, MigrationType, Migrator};
    use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
    use sqlx::{Row, SqlitePool};

    use super::migrations;

    /// Mirrors how tauri-plugin-sql turns `Migration` values into a sqlx migrator.
    fn test_migrator() -> Migrator {
        let items: Vec<SqlxMigration> = migrations()
            .into_iter()
            .map(|migration| {
                SqlxMigration::new(
                    migration.version,
                    Cow::Borrowed(migration.description),
                    MigrationType::ReversibleUp,
                    migration.sql.into_sql_str(),
                    false,
                )
            })
            .collect();

        Migrator {
            migrations: Cow::Owned(items),
            ..Migrator::DEFAULT
        }
    }

    async fn memory_pool() -> SqlitePool {
        SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .expect("in-memory sqlite pool")
    }

    async fn file_pool(path: &PathBuf) -> SqlitePool {
        let options = SqliteConnectOptions::new()
            .filename(path)
            .create_if_missing(true);
        SqlitePoolOptions::new()
            .max_connections(1)
            .connect_with(options)
            .await
            .expect("file sqlite pool")
    }

    #[tokio::test]
    async fn applies_all_migrations_and_creates_schema() {
        let pool = memory_pool().await;
        test_migrator().run(&pool).await.expect("migrations run");

        let versions: Vec<i64> =
            sqlx::query_scalar("SELECT version FROM _sqlx_migrations ORDER BY version")
                .fetch_all(&pool)
                .await
                .expect("migration versions");
        assert_eq!(
            versions,
            vec![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]
        );

        let mut tables: Vec<String> =
            sqlx::query_scalar("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
                .fetch_all(&pool)
                .await
                .expect("table names");
        tables.retain(|name| !name.starts_with("_sqlx") && !name.starts_with("sqlite_"));
        assert_eq!(
            tables,
            vec![
                "anime",
                "dismissed_recommendations",
                "episode_notifications",
                "recommendation_cache",
                "series_group_members",
                "series_groups",
                "settings",
            ]
        );

        let mut indexes: Vec<String> = sqlx::query_scalar(
            "SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%' ORDER BY name",
        )
        .fetch_all(&pool)
        .await
        .expect("index names");
        indexes.sort();
        assert_eq!(
            indexes,
            vec![
                "idx_anime_completed_at",
                "idx_anime_following_airing",
                "idx_anime_following_title",
                "idx_episode_notifications_anime",
                "idx_series_group_members_order",
            ]
        );
    }

    #[tokio::test]
    async fn series_group_migration_stores_ordered_anime_members() {
        let pool = memory_pool().await;
        test_migrator().run(&pool).await.expect("migrations run");

        sqlx::query(
            "INSERT INTO anime (id, title_romaji, status, site_url, followed_at, updated_at) \
             VALUES (21, 'Series', 'FINISHED', 'https://anilist.co/anime/21', 1000, 1000)",
        )
        .execute(&pool)
        .await
        .expect("insert anime");
        sqlx::query(
            "INSERT INTO series_groups (id, name, updated_at) VALUES ('auto:21', 'Series', 1000)",
        )
        .execute(&pool)
        .await
        .expect("insert group");
        sqlx::query(
            "INSERT INTO series_group_members (group_id, anime_id, position) VALUES ('auto:21', 21, 0)",
        )
        .execute(&pool)
        .await
        .expect("insert group member");

        let position: i64 = sqlx::query_scalar(
            "SELECT position FROM series_group_members WHERE group_id = 'auto:21' AND anime_id = 21",
        )
        .fetch_one(&pool)
        .await
        .expect("read group member position");
        assert_eq!(position, 0);

        let invalid_duplicate = sqlx::query(
            "INSERT INTO series_group_members (group_id, anime_id, position) VALUES ('auto:21', 21, 1)",
        )
        .execute(&pool)
        .await;
        assert!(
            invalid_duplicate.is_err(),
            "anime may belong to only one group"
        );
    }

    #[tokio::test]
    async fn enforces_constraints_and_duplicate_notification_guard() {
        let pool = memory_pool().await;
        test_migrator().run(&pool).await.expect("migrations run");

        let insert_anime = r#"
            INSERT INTO anime (id, title_romaji, synopsis, status, genres, site_url,
                streaming_episodes, is_following, followed_at, followed_at_episode, updated_at)
            VALUES (21, 'ONE PIECE', '', 'RELEASING', '[]', 'https://anilist.co/anime/21',
                '[]', 1, 1000, 1100, 1000)
        "#;
        sqlx::query(insert_anime)
            .execute(&pool)
            .await
            .expect("insert anime");

        let first = sqlx::query(
            "INSERT OR IGNORE INTO episode_notifications (anime_id, episode_number, notified_at, delivered) VALUES (21, 1101, 2000, 1)",
        )
        .execute(&pool)
        .await
        .expect("first claim");
        assert_eq!(first.rows_affected(), 1);

        sqlx::query(
            "UPDATE episode_notifications SET is_hidden = 1 WHERE anime_id = 21 AND episode_number = 1101",
        )
        .execute(&pool)
        .await
        .expect("hide notification");

        let duplicate = sqlx::query(
            "INSERT OR IGNORE INTO episode_notifications (anime_id, episode_number, notified_at, delivered) VALUES (21, 1101, 2001, 1)",
        )
        .execute(&pool)
        .await
        .expect("duplicate claim");
        assert_eq!(
            duplicate.rows_affected(),
            0,
            "hiding a notification must not allow the same episode to be claimed again"
        );
        let history_count: i64 =
            sqlx::query_scalar("SELECT COUNT(*) FROM episode_notifications WHERE anime_id = 21 AND episode_number = 1101")
                .fetch_one(&pool)
                .await
                .expect("hidden notification history remains");
        assert_eq!(history_count, 1);

        let invalid_id = sqlx::query(
            "INSERT INTO anime (id, title_romaji, status, site_url, followed_at, updated_at) VALUES (0, 'x', 'FINISHED', 'https://anilist.co/anime/0', 1, 1)",
        )
        .execute(&pool)
        .await;
        assert!(invalid_id.is_err(), "id must be positive");

        let invalid_flag = sqlx::query(
            "INSERT INTO anime (id, title_romaji, status, site_url, is_following, followed_at, updated_at) VALUES (5, 'x', 'FINISHED', 'https://anilist.co/anime/5', 2, 1, 1)",
        )
        .execute(&pool)
        .await;
        assert!(invalid_flag.is_err(), "is_following must be 0 or 1");

        sqlx::query("DELETE FROM anime WHERE id = 21")
            .execute(&pool)
            .await
            .expect("delete anime");
        let remaining: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM episode_notifications")
            .fetch_one(&pool)
            .await
            .expect("count notifications");
        assert_eq!(
            remaining, 0,
            "deleting an anime cascades to its notifications"
        );
    }

    #[tokio::test]
    async fn delivery_status_migration_preserves_legacy_notification_meaning() {
        let pool = memory_pool().await;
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
        sqlx::query(
            "INSERT INTO anime (id, title_romaji, status, site_url, followed_at, updated_at) \
             VALUES (21, 'ONE PIECE', 'RELEASING', 'https://anilist.co/anime/21', 1000, 1000)",
        )
        .execute(&pool)
        .await
        .expect("insert anime");
        sqlx::query(
            "INSERT INTO episode_notifications (anime_id, episode_number, notified_at, delivered) \
             VALUES (21, 1101, 2000, 1), (21, 1102, 2001, 0)",
        )
        .execute(&pool)
        .await
        .expect("insert legacy notifications");

        sqlx::raw_sql(include_str!(
            "../migrations/0003_notification_delivery_status.sql"
        ))
        .execute(&pool)
        .await
        .expect("delivery status migration");

        let statuses: Vec<String> = sqlx::query_scalar(
            "SELECT delivery_status FROM episode_notifications ORDER BY episode_number",
        )
        .fetch_all(&pool)
        .await
        .expect("read migrated statuses");
        assert_eq!(statuses, vec!["unknown", "skipped"]);
        let delivered: Vec<i64> = sqlx::query_scalar(
            "SELECT delivered FROM episode_notifications ORDER BY episode_number",
        )
        .fetch_all(&pool)
        .await
        .expect("read migrated delivery flags");
        assert_eq!(delivered, vec![0, 0]);
    }

    #[tokio::test]
    async fn platform_link_migration_preserves_existing_anime_with_empty_links() {
        let pool = memory_pool().await;
        for migration in [
            include_str!("../migrations/0001_initial.sql"),
            include_str!("../migrations/0002_notification_history_index.sql"),
            include_str!("../migrations/0003_notification_delivery_status.sql"),
        ] {
            sqlx::raw_sql(migration)
                .execute(&pool)
                .await
                .expect("legacy migrations");
        }
        sqlx::query(
            "INSERT INTO anime (id, title_romaji, status, site_url, followed_at, updated_at) \
             VALUES (21, 'ONE PIECE', 'RELEASING', 'https://anilist.co/anime/21', 1000, 1000)",
        )
        .execute(&pool)
        .await
        .expect("existing followed anime");

        sqlx::raw_sql(include_str!("../migrations/0004_add_platform_links.sql"))
            .execute(&pool)
            .await
            .expect("platform link migration");
        let links: String = sqlx::query_scalar("SELECT platform_links FROM anime WHERE id = 21")
            .fetch_one(&pool)
            .await
            .expect("migrated platform links");

        assert_eq!(links, "[]");
    }

    #[tokio::test]
    async fn notification_state_migration_defaults_existing_rows_to_unread_and_visible() {
        let pool = memory_pool().await;
        for migration in [
            include_str!("../migrations/0001_initial.sql"),
            include_str!("../migrations/0002_notification_history_index.sql"),
            include_str!("../migrations/0003_notification_delivery_status.sql"),
            include_str!("../migrations/0004_add_platform_links.sql"),
        ] {
            sqlx::raw_sql(migration)
                .execute(&pool)
                .await
                .expect("legacy migrations");
        }
        sqlx::query(
            "INSERT INTO anime (id, title_romaji, status, site_url, followed_at, updated_at) \
             VALUES (21, 'ONE PIECE', 'RELEASING', 'https://anilist.co/anime/21', 1000, 1000)",
        )
        .execute(&pool)
        .await
        .expect("insert anime");
        sqlx::query(
            "INSERT INTO episode_notifications (anime_id, episode_number, notified_at, delivered, delivery_status) \
             VALUES (21, 1, 2000, 1, 'delivered')",
        )
        .execute(&pool)
        .await
        .expect("insert notification");

        sqlx::raw_sql(include_str!(
            "../migrations/0005_notification_read_hidden_state.sql"
        ))
        .execute(&pool)
        .await
        .expect("notification state migration");

        let state: (i64, i64) =
            sqlx::query_as("SELECT is_read, is_hidden FROM episode_notifications")
                .fetch_one(&pool)
                .await
                .expect("read default state");
        assert_eq!(state, (0, 0));
    }

    #[tokio::test]
    async fn other_platform_migration_preserves_empty_and_existing_preferences() {
        let pool = memory_pool().await;
        sqlx::raw_sql(include_str!("../migrations/0001_initial.sql"))
            .execute(&pool)
            .await
            .expect("initial schema");
        for (key, value) in [
            ("preferred_platforms", r#"["Crunchyroll"]"#),
            ("empty_platforms", "[]"),
            ("already_migrated", r#"["Netflix","Other platforms"]"#),
            ("invalid_platforms", "not-json"),
        ] {
            sqlx::query("INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, 1)")
                .bind(key)
                .bind(value)
                .execute(&pool)
                .await
                .expect("insert legacy setting");
        }

        sqlx::raw_sql(include_str!(
            "../migrations/0006_add_other_platform_default.sql"
        ))
        .execute(&pool)
        .await
        .expect("other platform migration");

        let migrated: String =
            sqlx::query_scalar("SELECT value FROM settings WHERE key = 'preferred_platforms'")
                .fetch_one(&pool)
                .await
                .expect("read migrated platform settings");
        assert_eq!(migrated, r#"["Crunchyroll","Other platforms"]"#);

        let empty: String =
            sqlx::query_scalar("SELECT value FROM settings WHERE key = 'empty_platforms'")
                .fetch_one(&pool)
                .await
                .expect("read empty setting");
        assert_eq!(empty, "[]");

        let existing: String =
            sqlx::query_scalar("SELECT value FROM settings WHERE key = 'already_migrated'")
                .fetch_one(&pool)
                .await
                .expect("read existing setting");
        assert_eq!(existing, r#"["Netflix","Other platforms"]"#);

        let invalid: String =
            sqlx::query_scalar("SELECT value FROM settings WHERE key = 'invalid_platforms'")
                .fetch_one(&pool)
                .await
                .expect("read invalid setting");
        assert_eq!(invalid, "not-json");
    }

    #[tokio::test]
    async fn favorite_migration_defaults_existing_anime_to_not_favorite_and_enforces_flag() {
        let pool = memory_pool().await;
        for migration in [
            include_str!("../migrations/0001_initial.sql"),
            include_str!("../migrations/0002_notification_history_index.sql"),
            include_str!("../migrations/0003_notification_delivery_status.sql"),
            include_str!("../migrations/0004_add_platform_links.sql"),
            include_str!("../migrations/0005_notification_read_hidden_state.sql"),
            include_str!("../migrations/0006_add_other_platform_default.sql"),
        ] {
            sqlx::raw_sql(migration)
                .execute(&pool)
                .await
                .expect("legacy migrations");
        }
        sqlx::query(
            "INSERT INTO anime (id, title_romaji, status, site_url, followed_at, updated_at) \
             VALUES (21, 'ONE PIECE', 'RELEASING', 'https://anilist.co/anime/21', 1000, 1000)",
        )
        .execute(&pool)
        .await
        .expect("insert existing anime");

        sqlx::raw_sql(include_str!("../migrations/0007_add_favorite_anime.sql"))
            .execute(&pool)
            .await
            .expect("favorite migration");

        let is_favorite: i64 = sqlx::query_scalar("SELECT is_favorite FROM anime WHERE id = 21")
            .fetch_one(&pool)
            .await
            .expect("read migrated favorite flag");
        assert_eq!(is_favorite, 0);

        let invalid = sqlx::query("UPDATE anime SET is_favorite = 2 WHERE id = 21")
            .execute(&pool)
            .await;
        assert!(invalid.is_err(), "is_favorite must be 0 or 1");
    }

    #[tokio::test]
    async fn notification_mute_migration_defaults_existing_anime_to_unmuted_and_enforces_flag() {
        let pool = memory_pool().await;
        for migration in [
            include_str!("../migrations/0001_initial.sql"),
            include_str!("../migrations/0002_notification_history_index.sql"),
            include_str!("../migrations/0003_notification_delivery_status.sql"),
            include_str!("../migrations/0004_add_platform_links.sql"),
            include_str!("../migrations/0005_notification_read_hidden_state.sql"),
            include_str!("../migrations/0006_add_other_platform_default.sql"),
            include_str!("../migrations/0007_add_favorite_anime.sql"),
        ] {
            sqlx::raw_sql(migration)
                .execute(&pool)
                .await
                .expect("legacy migrations");
        }
        sqlx::query(
            "INSERT INTO anime (id, title_romaji, status, site_url, followed_at, updated_at) \
             VALUES (21, 'ONE PIECE', 'RELEASING', 'https://anilist.co/anime/21', 1000, 1000)",
        )
        .execute(&pool)
        .await
        .expect("insert existing anime");

        sqlx::raw_sql(include_str!("../migrations/0008_add_notification_mute.sql"))
            .execute(&pool)
            .await
            .expect("notification mute migration");

        let notifications_muted: i64 =
            sqlx::query_scalar("SELECT notifications_muted FROM anime WHERE id = 21")
                .fetch_one(&pool)
                .await
                .expect("read migrated mute flag");
        assert_eq!(notifications_muted, 0);

        let invalid = sqlx::query("UPDATE anime SET notifications_muted = 2 WHERE id = 21")
            .execute(&pool)
            .await;
        assert!(invalid.is_err(), "notifications_muted must be 0 or 1");
    }

    #[tokio::test]
    async fn notification_delay_migration_adds_defaults_and_backfills_pending_air_times() {
        let pool = memory_pool().await;
        for migration in [
            include_str!("../migrations/0001_initial.sql"),
            include_str!("../migrations/0002_notification_history_index.sql"),
            include_str!("../migrations/0003_notification_delivery_status.sql"),
            include_str!("../migrations/0004_add_platform_links.sql"),
            include_str!("../migrations/0005_notification_read_hidden_state.sql"),
            include_str!("../migrations/0006_add_other_platform_default.sql"),
            include_str!("../migrations/0007_add_favorite_anime.sql"),
            include_str!("../migrations/0008_add_notification_mute.sql"),
        ] {
            sqlx::raw_sql(migration)
                .execute(&pool)
                .await
                .expect("legacy migrations");
        }
        sqlx::query(
            "INSERT INTO anime (id, title_romaji, status, site_url, followed_at, updated_at) \
             VALUES (21, 'ONE PIECE', 'RELEASING', 'https://anilist.co/anime/21', 1000, 1000)",
        )
        .execute(&pool)
        .await
        .expect("insert existing anime");
        sqlx::query(
            "INSERT INTO episode_notifications \
                (anime_id, episode_number, notified_at, delivered, delivery_status, is_read, is_hidden) \
             VALUES (21, 1101, 2000, 0, 'pending', 0, 0), \
                    (21, 1102, 2001, 0, 'skipped', 0, 0)",
        )
        .execute(&pool)
        .await
        .expect("insert legacy notifications");

        sqlx::raw_sql(include_str!(
            "../migrations/0009_add_notification_delay.sql"
        ))
        .execute(&pool)
        .await
        .expect("notification delay migration");

        let anime_delay: Option<i64> =
            sqlx::query_scalar("SELECT notification_delay_minutes FROM anime WHERE id = 21")
                .fetch_one(&pool)
                .await
                .expect("read migrated delay");
        assert_eq!(anime_delay, None);

        let aired: Vec<Option<i64>> = sqlx::query_scalar(
            "SELECT aired_at FROM episode_notifications ORDER BY episode_number",
        )
        .fetch_all(&pool)
        .await
        .expect("read migrated air times");
        assert_eq!(aired, vec![Some(2000), None]);

        let pending: Vec<i64> = sqlx::query_scalar(
            "SELECT notified_at FROM episode_notifications WHERE delivery_status = 'pending'",
        )
        .fetch_all(&pool)
        .await
        .expect("pending history survives");
        assert_eq!(pending, vec![2000]);

        for delay in [0, 60, 180, 360, 1440] {
            sqlx::query("UPDATE anime SET notification_delay_minutes = ? WHERE id = 21")
                .bind(delay)
                .execute(&pool)
                .await
                .expect("accept supported delay");
        }
        sqlx::query("UPDATE anime SET notification_delay_minutes = NULL WHERE id = 21")
            .execute(&pool)
            .await
            .expect("accept default delay");
        let invalid = sqlx::query("UPDATE anime SET notification_delay_minutes = 45 WHERE id = 21")
            .execute(&pool)
            .await;
        assert!(
            invalid.is_err(),
            "notification delay must use a supported option"
        );
    }

    #[tokio::test]
    async fn watched_episode_migration_defaults_existing_anime_and_enforces_range() {
        let pool = memory_pool().await;
        for migration in [
            include_str!("../migrations/0001_initial.sql"),
            include_str!("../migrations/0002_notification_history_index.sql"),
            include_str!("../migrations/0003_notification_delivery_status.sql"),
            include_str!("../migrations/0004_add_platform_links.sql"),
            include_str!("../migrations/0005_notification_read_hidden_state.sql"),
            include_str!("../migrations/0006_add_other_platform_default.sql"),
            include_str!("../migrations/0007_add_favorite_anime.sql"),
            include_str!("../migrations/0008_add_notification_mute.sql"),
            include_str!("../migrations/0009_add_notification_delay.sql"),
        ] {
            sqlx::raw_sql(migration)
                .execute(&pool)
                .await
                .expect("legacy migrations");
        }
        sqlx::query(
            "INSERT INTO anime (id, title_romaji, status, site_url, followed_at, updated_at) \
             VALUES (21, 'ONE PIECE', 'RELEASING', 'https://anilist.co/anime/21', 1000, 1000)",
        )
        .execute(&pool)
        .await
        .expect("insert existing anime");

        sqlx::raw_sql(include_str!("../migrations/0010_add_watched_episode.sql"))
            .execute(&pool)
            .await
            .expect("watched episode migration");

        let last_watched_episode: i64 =
            sqlx::query_scalar("SELECT last_watched_episode FROM anime WHERE id = 21")
                .fetch_one(&pool)
                .await
                .expect("read migrated watched episode");
        assert_eq!(last_watched_episode, 0);

        for episode in [0, 12, 20_000] {
            sqlx::query("UPDATE anime SET last_watched_episode = ? WHERE id = 21")
                .bind(episode)
                .execute(&pool)
                .await
                .expect("accept valid watched episode");
        }
        for invalid in [-1, 20_001] {
            let result = sqlx::query("UPDATE anime SET last_watched_episode = ? WHERE id = 21")
                .bind(invalid)
                .execute(&pool)
                .await;
            assert!(result.is_err(), "watched episode must stay in range");
        }
    }

    #[tokio::test]
    async fn manual_watch_label_migration_defaults_existing_anime_and_enforces_length() {
        let pool = memory_pool().await;
        for migration in [
            include_str!("../migrations/0001_initial.sql"),
            include_str!("../migrations/0002_notification_history_index.sql"),
            include_str!("../migrations/0003_notification_delivery_status.sql"),
            include_str!("../migrations/0004_add_platform_links.sql"),
            include_str!("../migrations/0005_notification_read_hidden_state.sql"),
            include_str!("../migrations/0006_add_other_platform_default.sql"),
            include_str!("../migrations/0007_add_favorite_anime.sql"),
            include_str!("../migrations/0008_add_notification_mute.sql"),
            include_str!("../migrations/0009_add_notification_delay.sql"),
            include_str!("../migrations/0010_add_watched_episode.sql"),
        ] {
            sqlx::raw_sql(migration)
                .execute(&pool)
                .await
                .expect("legacy migrations");
        }
        sqlx::query(
            "INSERT INTO anime (id, title_romaji, status, site_url, followed_at, updated_at) \
             VALUES (21, 'ONE PIECE', 'RELEASING', 'https://anilist.co/anime/21', 1000, 1000)",
        )
        .execute(&pool)
        .await
        .expect("insert existing anime");

        sqlx::raw_sql(include_str!(
            "../migrations/0011_add_manual_watch_label.sql"
        ))
        .execute(&pool)
        .await
        .expect("manual watch label migration");

        let label: Option<String> =
            sqlx::query_scalar("SELECT manual_watch_label FROM anime WHERE id = 21")
                .fetch_one(&pool)
                .await
                .expect("read migrated manual watch label");
        assert_eq!(label, None);

        let long_valid = "A".repeat(80);
        let long_invalid = "A".repeat(81);
        for valid in ["Animesonline", long_valid.as_str()] {
            sqlx::query("UPDATE anime SET manual_watch_label = ? WHERE id = 21")
                .bind(valid)
                .execute(&pool)
                .await
                .expect("accept valid manual watch label");
        }
        for invalid in ["", "   ", long_invalid.as_str()] {
            let result = sqlx::query("UPDATE anime SET manual_watch_label = ? WHERE id = 21")
                .bind(invalid)
                .execute(&pool)
                .await;
            assert!(
                result.is_err(),
                "manual watch label must be 1 to 80 characters"
            );
        }
    }

    #[tokio::test]
    async fn recommendation_migration_adds_dismissals_and_single_row_cache() {
        let pool = memory_pool().await;
        for migration in [
            include_str!("../migrations/0001_initial.sql"),
            include_str!("../migrations/0002_notification_history_index.sql"),
            include_str!("../migrations/0003_notification_delivery_status.sql"),
            include_str!("../migrations/0004_add_platform_links.sql"),
            include_str!("../migrations/0005_notification_read_hidden_state.sql"),
            include_str!("../migrations/0006_add_other_platform_default.sql"),
            include_str!("../migrations/0007_add_favorite_anime.sql"),
            include_str!("../migrations/0008_add_notification_mute.sql"),
            include_str!("../migrations/0009_add_notification_delay.sql"),
            include_str!("../migrations/0010_add_watched_episode.sql"),
            include_str!("../migrations/0011_add_manual_watch_label.sql"),
        ] {
            sqlx::raw_sql(migration)
                .execute(&pool)
                .await
                .expect("legacy migrations");
        }
        sqlx::query(
            "INSERT INTO anime (id, title_romaji, status, site_url, followed_at, updated_at) \
             VALUES (21, 'ONE PIECE', 'RELEASING', 'https://anilist.co/anime/21', 1000, 1000)",
        )
        .execute(&pool)
        .await
        .expect("insert existing anime");

        sqlx::raw_sql(include_str!("../migrations/0012_add_recommendations.sql"))
            .execute(&pool)
            .await
            .expect("recommendation migration");

        let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM anime WHERE id = 21")
            .fetch_one(&pool)
            .await
            .expect("existing anime survives");
        assert_eq!(count, 1);

        sqlx::query(
            "INSERT INTO dismissed_recommendations (anime_id, title_romaji, title_english, dismissed_at) \
             VALUES (101, 'VINLAND SAGA', 'Vinland Saga', 1000)",
        )
        .execute(&pool)
        .await
        .expect("insert dismissed recommendation");
        let invalid_id = sqlx::query(
            "INSERT INTO dismissed_recommendations (anime_id, title_romaji, dismissed_at) \
             VALUES (0, 'x', 1000)",
        )
        .execute(&pool)
        .await;
        assert!(invalid_id.is_err(), "dismissed anime id must be positive");
        let invalid_title = sqlx::query(
            "INSERT INTO dismissed_recommendations (anime_id, title_romaji, dismissed_at) \
             VALUES (102, '   ', 1000)",
        )
        .execute(&pool)
        .await;
        assert!(invalid_title.is_err(), "dismissed title must not be blank");

        sqlx::query(
            "INSERT INTO recommendation_cache (id, payload, updated_at) VALUES (1, '{}', 1000)",
        )
        .execute(&pool)
        .await
        .expect("insert cache row");
        let duplicate_cache = sqlx::query(
            "INSERT INTO recommendation_cache (id, payload, updated_at) VALUES (2, '{}', 1000)",
        )
        .execute(&pool)
        .await;
        assert!(
            duplicate_cache.is_err(),
            "cache must only allow its singleton row"
        );
    }

    #[tokio::test]
    async fn completed_anime_migration_defaults_existing_anime_and_enforces_state() {
        let pool = memory_pool().await;
        for migration in [
            include_str!("../migrations/0001_initial.sql"),
            include_str!("../migrations/0002_notification_history_index.sql"),
            include_str!("../migrations/0003_notification_delivery_status.sql"),
            include_str!("../migrations/0004_add_platform_links.sql"),
            include_str!("../migrations/0005_notification_read_hidden_state.sql"),
            include_str!("../migrations/0006_add_other_platform_default.sql"),
            include_str!("../migrations/0007_add_favorite_anime.sql"),
            include_str!("../migrations/0008_add_notification_mute.sql"),
            include_str!("../migrations/0009_add_notification_delay.sql"),
            include_str!("../migrations/0010_add_watched_episode.sql"),
            include_str!("../migrations/0011_add_manual_watch_label.sql"),
            include_str!("../migrations/0012_add_recommendations.sql"),
        ] {
            sqlx::raw_sql(migration)
                .execute(&pool)
                .await
                .expect("legacy migrations");
        }
        sqlx::query(
            "INSERT INTO anime (id, title_romaji, status, site_url, followed_at, updated_at) \
             VALUES (21, 'ONE PIECE', 'RELEASING', 'https://anilist.co/anime/21', 1000, 1000)",
        )
        .execute(&pool)
        .await
        .expect("insert existing anime");

        sqlx::raw_sql(include_str!("../migrations/0013_add_completed_anime.sql"))
            .execute(&pool)
            .await
            .expect("completed anime migration");

        let state: (Option<i64>, Option<String>, i64) = sqlx::query_as(
            "SELECT completed_at, completion_source, completion_manual_override FROM anime WHERE id = 21",
        )
        .fetch_one(&pool)
        .await
        .expect("read migrated completion state");
        assert_eq!(state, (None, None, 0));

        sqlx::query(
            "UPDATE anime SET completed_at = 2000, completion_source = 'auto', completion_manual_override = 0 WHERE id = 21",
        )
        .execute(&pool)
        .await
        .expect("accept completed state");
        sqlx::query(
            "UPDATE anime SET completed_at = NULL, completion_source = NULL, completion_manual_override = 1 WHERE id = 21",
        )
        .execute(&pool)
        .await
        .expect("accept manual override state");

        for invalid in [
            "UPDATE anime SET completed_at = -1 WHERE id = 21",
            "UPDATE anime SET completion_source = 'other' WHERE id = 21",
            "UPDATE anime SET completion_manual_override = 2 WHERE id = 21",
        ] {
            let result = sqlx::query(invalid).execute(&pool).await;
            assert!(result.is_err(), "constraint must reject: {invalid}");
        }

        let index_count: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'index' AND name = 'idx_anime_completed_at'",
        )
        .fetch_one(&pool)
        .await
        .expect("completed index exists");
        assert_eq!(index_count, 1);
    }

    #[tokio::test]
    async fn data_and_migration_versions_survive_reconnect() {
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or_default();
        let path = std::env::temp_dir().join(format!(
            "aniping-migration-test-{}-{unique}.db",
            std::process::id()
        ));

        {
            let pool = file_pool(&path).await;
            test_migrator().run(&pool).await.expect("first run");
            sqlx::query(
                "INSERT INTO anime (id, title_romaji, status, site_url, followed_at, updated_at) VALUES (1, 'Cowboy Bebop', 'FINISHED', 'https://anilist.co/anime/1', 10, 10)",
            )
            .execute(&pool)
            .await
            .expect("insert anime");
            sqlx::query("INSERT INTO settings (key, value, updated_at) VALUES ('notifications_enabled', 'false', 10)")
                .execute(&pool)
                .await
                .expect("insert setting");
            sqlx::query(
                "INSERT INTO settings (key, value, updated_at) VALUES ('notification_delay_minutes', '360', 10)",
            )
            .execute(&pool)
            .await
            .expect("insert delay setting");
            sqlx::query("UPDATE anime SET notification_delay_minutes = 60 WHERE id = 1")
                .execute(&pool)
                .await
                .expect("set anime delay");
            pool.close().await;
        }

        {
            let pool = file_pool(&path).await;
            // Running migrations again must be a no-op, like a normal app restart.
            test_migrator().run(&pool).await.expect("second run");

            let title: String = sqlx::query("SELECT title_romaji FROM anime WHERE id = 1")
                .fetch_one(&pool)
                .await
                .expect("row survives restart")
                .get("title_romaji");
            assert_eq!(title, "Cowboy Bebop");

            let setting: String = sqlx::query_scalar(
                "SELECT value FROM settings WHERE key = 'notifications_enabled'",
            )
            .fetch_one(&pool)
            .await
            .expect("setting survives restart");
            assert_eq!(setting, "false");

            let delay: String = sqlx::query_scalar(
                "SELECT value FROM settings WHERE key = 'notification_delay_minutes'",
            )
            .fetch_one(&pool)
            .await
            .expect("delay setting survives restart");
            assert_eq!(delay, "360");

            let anime_delay: Option<i64> =
                sqlx::query_scalar("SELECT notification_delay_minutes FROM anime WHERE id = 1")
                    .fetch_one(&pool)
                    .await
                    .expect("anime delay survives restart");
            assert_eq!(anime_delay, Some(60));

            let applied: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM _sqlx_migrations")
                .fetch_one(&pool)
                .await
                .expect("count migrations");
            assert_eq!(applied, 14, "migrations are recorded once");
            pool.close().await;
        }

        let _ = std::fs::remove_file(&path);
    }
}
