use std::collections::HashSet;

use serde::Deserialize;
use sqlx::SqlitePool;
use tauri::AppHandle;
use tauri::Manager;
use tauri_plugin_sql::{DbInstances, DbPool};

use crate::migrations::DATABASE_URL;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AutomaticSeriesGroup {
    id: String,
    name: String,
    anime_ids: Vec<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StoredSeriesGroup {
    id: String,
    name: String,
    grouping_mode: String,
    anime_ids: Vec<i64>,
}

fn validate_groups(groups: &[AutomaticSeriesGroup], updated_at: i64) -> Result<(), String> {
    if updated_at < 0 || groups.len() > 500 {
        return Err("Series group data is out of range".to_owned());
    }

    let mut group_ids = HashSet::with_capacity(groups.len());
    let mut anime_ids = HashSet::new();
    for group in groups {
        if group.id.trim().is_empty()
            || group.id.chars().count() > 200
            || group.name.trim().is_empty()
            || group.name.chars().count() > 300
            || !(2..=500).contains(&group.anime_ids.len())
            || !group_ids.insert(&group.id)
        {
            return Err("Series group data is invalid".to_owned());
        }

        for anime_id in &group.anime_ids {
            if *anime_id <= 0 || !anime_ids.insert(*anime_id) {
                return Err("Series group membership is invalid".to_owned());
            }
        }
    }

    Ok(())
}

fn validate_stored_groups(groups: &[StoredSeriesGroup], updated_at: i64) -> Result<(), String> {
    if updated_at < 0 || groups.len() > 500 {
        return Err("Series group data is out of range".to_owned());
    }

    let mut group_ids = HashSet::with_capacity(groups.len());
    let mut anime_ids = HashSet::new();
    for group in groups {
        let valid_member_count = match group.grouping_mode.as_str() {
            "automatic" => (2..=500).contains(&group.anime_ids.len()),
            "manual" => (1..=500).contains(&group.anime_ids.len()),
            _ => false,
        };
        if group.id.trim().is_empty()
            || group.id.chars().count() > 200
            || group.name.trim().is_empty()
            || group.name.chars().count() > 300
            || !valid_member_count
            || !group_ids.insert(&group.id)
        {
            return Err("Series group data is invalid".to_owned());
        }

        for anime_id in &group.anime_ids {
            if *anime_id <= 0 || !anime_ids.insert(*anime_id) {
                return Err("Series group membership is invalid".to_owned());
            }
        }
    }

    Ok(())
}

async fn replace_automatic_groups(
    pool: &SqlitePool,
    groups: &[AutomaticSeriesGroup],
    updated_at: i64,
) -> Result<(), String> {
    validate_groups(groups, updated_at)?;
    let mut transaction = pool.begin().await.map_err(|error| {
        eprintln!("Failed to start series group transaction: {error}");
        "Could not update series groups".to_owned()
    })?;

    let result = async {
        sqlx::query("DELETE FROM series_groups WHERE grouping_mode = 'automatic'")
            .execute(&mut *transaction)
            .await
            .map_err(|error| {
                eprintln!("Failed to clear automatic series groups: {error}");
                "Could not update series groups".to_owned()
            })?;

        let manually_assigned: Vec<i64> = sqlx::query_scalar(
            "SELECT m.anime_id FROM series_group_members m \
             JOIN series_groups g ON g.id = m.group_id \
             WHERE g.grouping_mode = 'manual'",
        )
        .fetch_all(&mut *transaction)
        .await
        .map_err(|error| {
            eprintln!("Failed to read manual series group members: {error}");
            "Could not update series groups".to_owned()
        })?;
        let manually_assigned: HashSet<i64> = manually_assigned.into_iter().collect();

        for group in groups {
            let members: Vec<i64> = group
                .anime_ids
                .iter()
                .copied()
                .filter(|anime_id| !manually_assigned.contains(anime_id))
                .collect();
            if members.len() < 2 {
                continue;
            }
            sqlx::query(
                "INSERT INTO series_groups (id, name, grouping_mode, updated_at) \
                 VALUES (?, ?, 'automatic', ?)",
            )
            .bind(&group.id)
            .bind(&group.name)
            .bind(updated_at)
            .execute(&mut *transaction)
            .await
            .map_err(|error| {
                eprintln!("Failed to save automatic series group: {error}");
                "Could not update series groups".to_owned()
            })?;

            for (position, anime_id) in members.iter().enumerate() {
                sqlx::query(
                    "INSERT INTO series_group_members (group_id, anime_id, position) VALUES (?, ?, ?)",
                )
                .bind(&group.id)
                .bind(anime_id)
                .bind(position as i64)
                .execute(&mut *transaction)
                .await
                .map_err(|error| {
                    eprintln!("Failed to save automatic series group member: {error}");
                    "Could not update series groups".to_owned()
                })?;
            }
        }

        Ok::<(), String>(())
    }
    .await;

    if let Err(error) = result {
        if let Err(rollback_error) = transaction.rollback().await {
            eprintln!("Failed to roll back series group transaction: {rollback_error}");
        }
        return Err(error);
    }

    transaction.commit().await.map_err(|error| {
        eprintln!("Failed to commit series group transaction: {error}");
        "Could not update series groups".to_owned()
    })
}

async fn save_series_groups(
    pool: &SqlitePool,
    groups: &[StoredSeriesGroup],
    updated_at: i64,
) -> Result<(), String> {
    validate_stored_groups(groups, updated_at)?;
    let mut transaction = pool.begin().await.map_err(|error| {
        eprintln!("Failed to start manual series group transaction: {error}");
        "Could not update series groups".to_owned()
    })?;

    let result = async {
        sqlx::query("DELETE FROM series_groups")
            .execute(&mut *transaction)
            .await
            .map_err(|error| {
                eprintln!("Failed to clear series groups: {error}");
                "Could not update series groups".to_owned()
            })?;

        for group in groups {
            sqlx::query(
                "INSERT INTO series_groups (id, name, grouping_mode, updated_at) VALUES (?, ?, ?, ?)",
            )
            .bind(&group.id)
            .bind(&group.name)
            .bind(&group.grouping_mode)
            .bind(updated_at)
            .execute(&mut *transaction)
            .await
            .map_err(|error| {
                eprintln!("Failed to save series group: {error}");
                "Could not update series groups".to_owned()
            })?;

            for (position, anime_id) in group.anime_ids.iter().enumerate() {
                sqlx::query(
                    "INSERT INTO series_group_members (group_id, anime_id, position) VALUES (?, ?, ?)",
                )
                .bind(&group.id)
                .bind(anime_id)
                .bind(position as i64)
                .execute(&mut *transaction)
                .await
                .map_err(|error| {
                    eprintln!("Failed to save series group member: {error}");
                    "Could not update series groups".to_owned()
                })?;
            }
        }

        Ok::<(), String>(())
    }
    .await;

    if let Err(error) = result {
        if let Err(rollback_error) = transaction.rollback().await {
            eprintln!("Failed to roll back series group changes: {rollback_error}");
        }
        return Err(error);
    }

    transaction.commit().await.map_err(|error| {
        eprintln!("Failed to commit series group changes: {error}");
        "Could not update series groups".to_owned()
    })
}

#[tauri::command]
pub async fn replace_automatic_series_groups(
    app: AppHandle,
    groups: Vec<AutomaticSeriesGroup>,
    updated_at: i64,
) -> Result<(), String> {
    validate_groups(&groups, updated_at)?;
    let instances = app.state::<DbInstances>();
    let guard = instances.0.read().await;
    let pool = match guard.get(DATABASE_URL) {
        Some(DbPool::Sqlite(pool)) => pool,
        None => return Err("Database is not loaded".to_owned()),
    };

    replace_automatic_groups(pool, &groups, updated_at).await
}

#[tauri::command]
pub async fn replace_series_groups(
    app: AppHandle,
    groups: Vec<StoredSeriesGroup>,
    updated_at: i64,
) -> Result<(), String> {
    validate_stored_groups(&groups, updated_at)?;
    let instances = app.state::<DbInstances>();
    let guard = instances.0.read().await;
    let pool = match guard.get(DATABASE_URL) {
        Some(DbPool::Sqlite(pool)) => pool,
        None => return Err("Database is not loaded".to_owned()),
    };

    save_series_groups(pool, &groups, updated_at).await
}

#[cfg(test)]
mod tests {
    use sqlx::SqlitePool;
    use sqlx::sqlite::SqlitePoolOptions;

    use super::{
        AutomaticSeriesGroup, StoredSeriesGroup, replace_automatic_groups, save_series_groups,
    };
    use crate::migrations::migrations;

    fn test_migrator() -> sqlx::migrate::Migrator {
        use std::borrow::Cow;

        use sqlx::SqlSafeStr;
        use sqlx::migrate::{Migration as SqlxMigration, MigrationType, Migrator};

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

    async fn test_pool() -> SqlitePool {
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .expect("in-memory sqlite pool");
        test_migrator().run(&pool).await.expect("run migrations");
        for id in [21, 22, 23] {
            sqlx::query(
                "INSERT INTO anime (id, title_romaji, status, site_url, followed_at, updated_at) \
                 VALUES (?, 'Series', 'FINISHED', 'https://anilist.co/anime/21', 1000, 1000)",
            )
            .bind(id)
            .execute(&pool)
            .await
            .expect("insert anime");
        }
        pool
    }

    fn group(id: &str, anime_ids: Vec<i64>) -> AutomaticSeriesGroup {
        AutomaticSeriesGroup {
            id: id.to_owned(),
            name: "Series".to_owned(),
            anime_ids,
        }
    }

    fn stored_group(id: &str, grouping_mode: &str, anime_ids: Vec<i64>) -> StoredSeriesGroup {
        StoredSeriesGroup {
            id: id.to_owned(),
            name: "Series".to_owned(),
            grouping_mode: grouping_mode.to_owned(),
            anime_ids,
        }
    }

    #[tokio::test]
    async fn replaces_automatic_groups_without_touching_manual_groups() {
        let pool = test_pool().await;
        sqlx::query(
            "INSERT INTO series_groups (id, name, grouping_mode, updated_at) \
             VALUES ('manual:1', 'Custom', 'manual', 1)",
        )
        .execute(&pool)
        .await
        .expect("insert manual group");

        replace_automatic_groups(&pool, &[group("auto:21", vec![21, 22])], 2000)
            .await
            .expect("replace automatic groups");

        let groups: Vec<(String, String)> =
            sqlx::query_as("SELECT id, grouping_mode FROM series_groups ORDER BY id")
                .fetch_all(&pool)
                .await
                .expect("read groups");
        assert_eq!(
            groups,
            vec![
                ("auto:21".to_owned(), "automatic".to_owned()),
                ("manual:1".to_owned(), "manual".to_owned()),
            ]
        );
        let positions: Vec<(i64, i64)> = sqlx::query_as(
            "SELECT anime_id, position FROM series_group_members WHERE group_id = 'auto:21' ORDER BY position",
        )
        .fetch_all(&pool)
        .await
        .expect("read ordered members");
        assert_eq!(positions, vec![(21, 0), (22, 1)]);
    }

    #[tokio::test]
    async fn automatic_refresh_drops_groups_left_with_one_unassigned_member() {
        let pool = test_pool().await;
        sqlx::query(
            "INSERT INTO series_groups (id, name, grouping_mode, updated_at) \
             VALUES ('manual:1', 'Custom', 'manual', 1)",
        )
        .execute(&pool)
        .await
        .expect("insert manual group");
        sqlx::query(
            "INSERT INTO series_group_members (group_id, anime_id, position) VALUES ('manual:1', 21, 0)",
        )
        .execute(&pool)
        .await
        .expect("insert manual membership");
        replace_automatic_groups(&pool, &[group("auto:21", vec![22, 23])], 2000)
            .await
            .expect("seed existing automatic group");

        replace_automatic_groups(&pool, &[group("auto:22", vec![21, 22])], 3000)
            .await
            .expect("skip group reduced to one member");
        let groups: Vec<String> = sqlx::query_scalar("SELECT id FROM series_groups ORDER BY id")
            .fetch_all(&pool)
            .await
            .expect("read groups after refresh");
        assert_eq!(groups, vec!["manual:1"]);
    }

    #[tokio::test]
    async fn automatic_refresh_skips_members_with_manual_overrides() {
        let pool = test_pool().await;
        save_series_groups(
            &pool,
            &[stored_group("manual:solo:21", "manual", vec![21])],
            1000,
        )
        .await
        .expect("save standalone manual override");

        replace_automatic_groups(&pool, &[group("auto:21", vec![21, 22, 23])], 2000)
            .await
            .expect("save automatic group");

        let groups: Vec<(String, String, i64, i64)> = sqlx::query_as(
            "SELECT g.id, g.grouping_mode, m.anime_id, m.position \
             FROM series_groups g JOIN series_group_members m ON m.group_id = g.id \
             ORDER BY g.id, m.position",
        )
        .fetch_all(&pool)
        .await
        .expect("read groups after automatic refresh");
        assert_eq!(
            groups,
            vec![
                ("auto:21".to_owned(), "automatic".to_owned(), 22, 0),
                ("auto:21".to_owned(), "automatic".to_owned(), 23, 1),
                ("manual:solo:21".to_owned(), "manual".to_owned(), 21, 0),
            ]
        );
    }

    #[tokio::test]
    async fn manual_replacement_is_transactional_and_preserves_singleton_overrides() {
        let pool = test_pool().await;
        replace_automatic_groups(&pool, &[group("auto:21", vec![21, 22, 23])], 1000)
            .await
            .expect("seed automatic group");
        save_series_groups(
            &pool,
            &[
                stored_group("manual:21", "manual", vec![21, 22]),
                stored_group("manual:solo:23", "manual", vec![23]),
            ],
            2000,
        )
        .await
        .expect("replace with manual and standalone groups");

        let groups: Vec<(String, String, i64, i64)> = sqlx::query_as(
            "SELECT g.id, g.grouping_mode, m.anime_id, m.position \
             FROM series_groups g JOIN series_group_members m ON m.group_id = g.id \
             ORDER BY g.id, m.position",
        )
        .fetch_all(&pool)
        .await
        .expect("read manually edited groups");
        assert_eq!(
            groups,
            vec![
                ("manual:21".to_owned(), "manual".to_owned(), 21, 0),
                ("manual:21".to_owned(), "manual".to_owned(), 22, 1),
                ("manual:solo:23".to_owned(), "manual".to_owned(), 23, 0),
            ]
        );
    }
}
