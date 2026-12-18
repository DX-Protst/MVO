use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use chrono::Local;
use rusqlite::{params, Connection, OptionalExtension, Row};
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::models::{
    CreateTagGroupInput, CreateTagInput, TagDto, TagGroupDto, UpdateAssetTagsInput,
    UpdateTagGroupInput, UpdateTagInput,
};

pub const CURRENT_SCHEMA_VERSION: i64 = 3;

const SCHEMA_V1: &str = r#"
CREATE TABLE IF NOT EXISTS meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tag_groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    color TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tags (
    id TEXT PRIMARY KEY,
    group_id TEXT REFERENCES tag_groups(id) ON DELETE SET NULL,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE,
    color TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tags_group ON tags(group_id);

CREATE TABLE IF NOT EXISTS assets (
    id TEXT PRIMARY KEY,
    rel_path TEXT NOT NULL UNIQUE,
    fingerprint TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    file_mtime_ms INTEGER NOT NULL,
    capture_time_ms INTEGER,
    capture_time_raw TEXT,
    time_source TEXT NOT NULL,
    timezone_inferred INTEGER NOT NULL DEFAULT 0,
    time_offset_minutes INTEGER,
    duration_ms INTEGER,
    width INTEGER,
    height INTEGER,
    video_codec TEXT,
    status TEXT NOT NULL,
    error TEXT,
    updated_at_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_assets_status ON assets(status);

CREATE TABLE IF NOT EXISTS asset_tags (
    asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (asset_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_asset_tags_tag ON asset_tags(tag_id);
"#;

const MIGRATION_V2: &str = r#"
ALTER TABLE assets ADD COLUMN media_type TEXT NOT NULL DEFAULT 'video';
ALTER TABLE assets ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_assets_media_type ON assets(media_type);
"#;

pub const MIGRATION_V3: &str = r#"
ALTER TABLE assets ADD COLUMN description TEXT NOT NULL DEFAULT '';
ALTER TABLE assets ADD COLUMN description_source TEXT NOT NULL DEFAULT 'none';
ALTER TABLE assets ADD COLUMN description_updated_at_ms INTEGER;
"#;

#[derive(Debug, Clone)]
pub struct AssetRow {
    pub id: String,
    pub rel_path: String,
    pub fingerprint: String,
    pub file_size: i64,
    pub file_mtime_ms: i64,
    pub capture_time_ms: Option<i64>,
    pub capture_time_raw: Option<String>,
    pub time_source: String,
    pub timezone_inferred: bool,
    pub time_offset_minutes: Option<i32>,
    pub duration_ms: Option<i64>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub video_codec: Option<String>,
    pub media_type: String,
    pub is_favorite: bool,
    pub description: String,
    pub description_source: String,
    pub description_updated_at_ms: Option<i64>,
    pub status: String,
    pub error: Option<String>,
    pub updated_at_ms: i64,
}

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as i64
}

pub fn open_connection(db_path: &Path) -> AppResult<Connection> {
    let existed = db_path.exists();
    let mut conn = Connection::open(db_path)?;
    conn.busy_timeout(Duration::from_secs(3))?;
    conn.execute_batch(
        "PRAGMA foreign_keys = ON; PRAGMA journal_mode = DELETE; PRAGMA synchronous = FULL;",
    )?;

    let version: i64 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    if version > CURRENT_SCHEMA_VERSION {
        return Err(AppError::message(format!(
            "工作区由更新版本的镜序创建（数据结构版本 {version}），当前版本无法安全打开。"
        )));
    }

    if version < CURRENT_SCHEMA_VERSION {
        if existed && version > 0 {
            backup_before_migration(&conn, db_path)?;
        }
        if version < 1 {
            let tx = conn.transaction()?;
            tx.execute_batch(SCHEMA_V1)?;
            tx.pragma_update(None, "user_version", 1)?;
            tx.commit()?;
        }
        if version < 2 {
            let tx = conn.transaction()?;
            tx.execute_batch(MIGRATION_V2)?;
            tx.pragma_update(None, "user_version", 2)?;
            tx.commit()?;
        }
        if version < 3 {
            let tx = conn.transaction()?;
            tx.execute_batch(MIGRATION_V3)?;
            tx.pragma_update(None, "user_version", 3)?;
            tx.commit()?;
        }
    }

    Ok(conn)
}

fn backup_before_migration(conn: &Connection, db_path: &Path) -> AppResult<()> {
    let backup_dir = db_path
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .join("backups");
    std::fs::create_dir_all(&backup_dir)?;
    let name = format!(
        "workspace-before-migration-{}.db",
        Local::now().format("%Y%m%d-%H%M%S")
    );
    let backup_path = backup_dir.join(name);
    conn.execute(
        "VACUUM INTO ?1",
        params![backup_path.to_string_lossy().to_string()],
    )?;
    Ok(())
}

pub fn get_meta(conn: &Connection, key: &str) -> AppResult<Option<String>> {
    Ok(conn
        .query_row(
            "SELECT value FROM meta WHERE key = ?1",
            params![key],
            |row| row.get(0),
        )
        .optional()?)
}

pub fn set_meta(conn: &Connection, key: &str, value: &str) -> AppResult<()> {
    conn.execute(
        "INSERT INTO meta (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

fn asset_from_row(row: &Row<'_>) -> rusqlite::Result<AssetRow> {
    Ok(AssetRow {
        id: row.get(0)?,
        rel_path: row.get(1)?,
        fingerprint: row.get(2)?,
        file_size: row.get(3)?,
        file_mtime_ms: row.get(4)?,
        capture_time_ms: row.get(5)?,
        capture_time_raw: row.get(6)?,
        time_source: row.get(7)?,
        timezone_inferred: row.get::<_, i64>(8)? != 0,
        time_offset_minutes: row.get(9)?,
        duration_ms: row.get(10)?,
        width: row.get(11)?,
        height: row.get(12)?,
        video_codec: row.get(13)?,
        media_type: row.get(14)?,
        is_favorite: row.get::<_, i64>(15)? != 0,
        status: row.get(16)?,
        error: row.get(17)?,
        updated_at_ms: row.get(18)?,
        description: row.get(19)?,
        description_source: row.get(20)?,
        description_updated_at_ms: row.get(21)?,
    })
}

pub fn list_assets(conn: &Connection) -> AppResult<Vec<AssetRow>> {
    let mut stmt = conn.prepare(
        "SELECT id, rel_path, fingerprint, file_size, file_mtime_ms, capture_time_ms,
                capture_time_raw, time_source, timezone_inferred, time_offset_minutes,
                duration_ms, width, height, video_codec, media_type, is_favorite, status,
                error, updated_at_ms
                , description, description_source, description_updated_at_ms
         FROM assets ORDER BY rel_path",
    )?;
    let rows = stmt
        .query_map([], asset_from_row)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

pub fn get_asset(conn: &Connection, id: &str) -> AppResult<Option<AssetRow>> {
    Ok(conn
        .query_row(
            "SELECT id, rel_path, fingerprint, file_size, file_mtime_ms, capture_time_ms,
                    capture_time_raw, time_source, timezone_inferred, time_offset_minutes,
                    duration_ms, width, height, video_codec, media_type, is_favorite, status,
                    error, updated_at_ms, description, description_source, description_updated_at_ms
             FROM assets WHERE id = ?1",
            params![id],
            asset_from_row,
        )
        .optional()?)
}

pub fn upsert_asset(conn: &Connection, asset: &AssetRow) -> AppResult<()> {
    conn.execute(
        "INSERT INTO assets (
            id, rel_path, fingerprint, file_size, file_mtime_ms, capture_time_ms,
            capture_time_raw, time_source, timezone_inferred, time_offset_minutes,
            duration_ms, width, height, video_codec, media_type, is_favorite, status,
            error, updated_at_ms
         ) VALUES (
            ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19
         )
         ON CONFLICT(id) DO UPDATE SET
            rel_path = excluded.rel_path,
            fingerprint = excluded.fingerprint,
            file_size = excluded.file_size,
            file_mtime_ms = excluded.file_mtime_ms,
            capture_time_ms = excluded.capture_time_ms,
            capture_time_raw = excluded.capture_time_raw,
            time_source = excluded.time_source,
            timezone_inferred = excluded.timezone_inferred,
            time_offset_minutes = excluded.time_offset_minutes,
            duration_ms = excluded.duration_ms,
            width = excluded.width,
            height = excluded.height,
            video_codec = excluded.video_codec,
            media_type = excluded.media_type,
            status = excluded.status,
            error = excluded.error,
            updated_at_ms = excluded.updated_at_ms",
        params![
            asset.id,
            asset.rel_path,
            asset.fingerprint,
            asset.file_size,
            asset.file_mtime_ms,
            asset.capture_time_ms,
            asset.capture_time_raw,
            asset.time_source,
            if asset.timezone_inferred { 1 } else { 0 },
            asset.time_offset_minutes,
            asset.duration_ms,
            asset.width,
            asset.height,
            asset.video_codec,
            asset.media_type,
            if asset.is_favorite { 1 } else { 0 },
            asset.status,
            asset.error,
            asset.updated_at_ms,
        ],
    )?;
    Ok(())
}

pub fn mark_asset_missing(conn: &Connection, id: &str, now: i64) -> AppResult<()> {
    conn.execute(
        "UPDATE assets SET status = 'missing', error = NULL, updated_at_ms = ?2 WHERE id = ?1",
        params![id, now],
    )?;
    Ok(())
}

pub fn bump_asset_updated_at(conn: &Connection, id: &str, now: i64) -> AppResult<()> {
    conn.execute(
        "UPDATE assets SET updated_at_ms = ?2 WHERE id = ?1",
        params![id, now],
    )?;
    Ok(())
}

pub fn set_asset_description(
    conn: &Connection,
    id: &str,
    description: &str,
    source: &str,
    now: i64,
) -> AppResult<()> {
    let changed = conn.execute(
        "UPDATE assets SET description = ?2, description_source = ?3, description_updated_at_ms = ?4
         WHERE id = ?1",
        params![id, description, source, now],
    )?;
    if changed == 0 {
        return Err(AppError::message("要编辑描述的素材已不存在，请刷新项目。"));
    }
    Ok(())
}

pub fn set_asset_favorite(
    conn: &Connection,
    id: &str,
    favorite: bool,
    _now: i64,
) -> AppResult<()> {
    let changed = conn.execute(
        "UPDATE assets SET is_favorite = ?2 WHERE id = ?1",
        params![id, if favorite { 1 } else { 0 }],
    )?;
    if changed == 0 {
        return Err(AppError::message("要收藏的素材已不存在，请刷新项目。"));
    }
    Ok(())
}

pub fn update_asset_rel_path(
    conn: &Connection,
    id: &str,
    rel_path: &str,
    now: i64,
) -> AppResult<()> {
    let changed = conn.execute(
        "UPDATE assets SET rel_path = ?2, updated_at_ms = ?3 WHERE id = ?1",
        params![id, rel_path, now],
    )?;
    if changed == 0 {
        return Err(AppError::message("要重命名的素材已不存在，请刷新项目。"));
    }
    Ok(())
}

pub fn asset_tag_map(conn: &Connection) -> AppResult<HashMap<String, Vec<String>>> {
    let mut stmt = conn.prepare("SELECT asset_id, tag_id FROM asset_tags ORDER BY tag_id")?;
    let mut map: HashMap<String, Vec<String>> = HashMap::new();
    let rows = stmt.query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))?;
    for row in rows {
        let (asset_id, tag_id) = row?;
        map.entry(asset_id).or_default().push(tag_id);
    }
    Ok(map)
}

#[cfg(test)]
pub fn count_assets(conn: &Connection) -> AppResult<i64> {
    Ok(conn.query_row("SELECT COUNT(*) FROM assets", [], |row| row.get(0))?)
}

pub fn list_tag_groups(conn: &Connection) -> AppResult<Vec<TagGroupDto>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, color, created_at_ms FROM tag_groups
         ORDER BY sort_order, created_at_ms, name COLLATE NOCASE",
    )?;
    let rows = stmt
        .query_map([], |row| {
            Ok(TagGroupDto {
                id: row.get(0)?,
                name: row.get(1)?,
                color: row.get(2)?,
                created_at_ms: row.get(3)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

pub fn list_tags(conn: &Connection) -> AppResult<Vec<TagDto>> {
    let mut stmt = conn.prepare(
        "SELECT id, group_id, name, color, created_at_ms FROM tags
         ORDER BY sort_order, created_at_ms, name COLLATE NOCASE",
    )?;
    let rows = stmt
        .query_map([], |row| {
            Ok(TagDto {
                id: row.get(0)?,
                group_id: row.get(1)?,
                name: row.get(2)?,
                color: row.get(3)?,
                created_at_ms: row.get(4)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

fn validate_name(name: &str, kind: &str) -> AppResult<String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(AppError::message(format!("{kind}名称不能为空。")));
    }
    if trimmed.chars().count() > 40 {
        return Err(AppError::message(format!("{kind}名称最多 40 个字符。")));
    }
    if trimmed.chars().any(|c| c.is_control()) {
        return Err(AppError::message(format!("{kind}名称包含不可控字符。")));
    }
    Ok(trimmed.to_string())
}

pub fn normalize_color(color: &str) -> AppResult<String> {
    let value = color.trim();
    if value.len() == 7
        && value.starts_with('#')
        && value[1..].chars().all(|c| c.is_ascii_hexdigit())
    {
        Ok(value.to_ascii_lowercase())
    } else {
        Err(AppError::message("颜色必须是形如 #0D9488 的十六进制值。"))
    }
}

fn next_sort_order(conn: &Connection, table: &str) -> AppResult<i64> {
    // `table` is only ever one of the two literals selected by this module.
    let sql = match table {
        "tag_groups" => "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM tag_groups",
        "tags" => "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM tags",
        _ => return Err(AppError::message("未知的排序目标。")),
    };
    Ok(conn.query_row(sql, [], |row| row.get(0))?)
}

pub fn create_tag_group(conn: &Connection, input: &CreateTagGroupInput) -> AppResult<()> {
    let name = validate_name(&input.name, "标签组")?;
    let color = normalize_color(&input.color)?;
    let exists: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM tag_groups WHERE name = ?1 COLLATE NOCASE",
            params![name],
            |row| row.get(0),
        )
        .optional()?;
    if exists.is_some() {
        return Err(AppError::message("已经有同名的标签组。"));
    }
    conn.execute(
        "INSERT INTO tag_groups (id, name, color, sort_order, created_at_ms)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![
            Uuid::new_v4().to_string(),
            name,
            color,
            next_sort_order(conn, "tag_groups")?,
            now_ms()
        ],
    )?;
    Ok(())
}

pub fn update_tag_group(conn: &Connection, input: &UpdateTagGroupInput) -> AppResult<()> {
    let name = validate_name(&input.name, "标签组")?;
    let color = normalize_color(&input.color)?;
    let duplicate: Option<String> = conn
        .query_row(
            "SELECT id FROM tag_groups WHERE name = ?1 COLLATE NOCASE AND id <> ?2",
            params![name, input.id],
            |row| row.get(0),
        )
        .optional()?;
    if duplicate.is_some() {
        return Err(AppError::message("已经有同名的标签组。"));
    }
    let changed = conn.execute(
        "UPDATE tag_groups SET name = ?1, color = ?2 WHERE id = ?3",
        params![name, color, input.id],
    )?;
    if changed == 0 {
        return Err(AppError::message("要修改的标签组不存在。"));
    }
    Ok(())
}

pub fn delete_tag_group(conn: &Connection, id: &str) -> AppResult<()> {
    let changed = conn.execute("DELETE FROM tag_groups WHERE id = ?1", params![id])?;
    if changed == 0 {
        return Err(AppError::message("要删除的标签组不存在。"));
    }
    Ok(())
}

pub fn create_tag(conn: &Connection, input: &CreateTagInput) -> AppResult<()> {
    let name = validate_name(&input.name, "标签")?;
    let color = normalize_color(&input.color)?;
    if let Some(group_id) = &input.group_id {
        let exists: Option<i64> = conn
            .query_row(
                "SELECT 1 FROM tag_groups WHERE id = ?1",
                params![group_id],
                |row| row.get(0),
            )
            .optional()?;
        if exists.is_none() {
            return Err(AppError::message("所选标签组不存在。"));
        }
    }
    let exists: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM tags WHERE name = ?1 COLLATE NOCASE",
            params![name],
            |row| row.get(0),
        )
        .optional()?;
    if exists.is_some() {
        return Err(AppError::message("已经有同名的标签。"));
    }
    conn.execute(
        "INSERT INTO tags (id, group_id, name, color, sort_order, created_at_ms)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            Uuid::new_v4().to_string(),
            input.group_id,
            name,
            color,
            next_sort_order(conn, "tags")?,
            now_ms()
        ],
    )?;
    Ok(())
}

pub fn update_tag(conn: &Connection, input: &UpdateTagInput) -> AppResult<()> {
    let name = validate_name(&input.name, "标签")?;
    let color = normalize_color(&input.color)?;
    if let Some(group_id) = &input.group_id {
        let exists: Option<i64> = conn
            .query_row(
                "SELECT 1 FROM tag_groups WHERE id = ?1",
                params![group_id],
                |row| row.get(0),
            )
            .optional()?;
        if exists.is_none() {
            return Err(AppError::message("所选标签组不存在。"));
        }
    }
    let duplicate: Option<String> = conn
        .query_row(
            "SELECT id FROM tags WHERE name = ?1 COLLATE NOCASE AND id <> ?2",
            params![name, input.id],
            |row| row.get(0),
        )
        .optional()?;
    if duplicate.is_some() {
        return Err(AppError::message("已经有同名的标签。"));
    }
    let changed = conn.execute(
        "UPDATE tags SET name = ?1, color = ?2, group_id = ?3 WHERE id = ?4",
        params![name, color, input.group_id, input.id],
    )?;
    if changed == 0 {
        return Err(AppError::message("要修改的标签不存在。"));
    }
    Ok(())
}

pub fn delete_tag(conn: &Connection, id: &str) -> AppResult<()> {
    let changed = conn.execute("DELETE FROM tags WHERE id = ?1", params![id])?;
    if changed == 0 {
        return Err(AppError::message("要删除的标签不存在。"));
    }
    Ok(())
}

pub fn update_asset_tags(conn: &mut Connection, input: &UpdateAssetTagsInput) -> AppResult<()> {
    let asset_ids: HashSet<String> = input.asset_ids.iter().cloned().collect();
    if asset_ids.is_empty() {
        return Err(AppError::message("请先选择至少一个素材。"));
    }
    let add_ids: HashSet<String> = input.add_tag_ids.iter().cloned().collect();
    let remove_ids: HashSet<String> = input.remove_tag_ids.iter().cloned().collect();

    for id in asset_ids.iter() {
        let exists: Option<i64> = conn
            .query_row("SELECT 1 FROM assets WHERE id = ?1", params![id], |row| {
                row.get(0)
            })
            .optional()?;
        if exists.is_none() {
            return Err(AppError::message("所选的素材已不存在，请刷新项目。"));
        }
    }
    for id in add_ids.iter().chain(remove_ids.iter()) {
        let exists: Option<i64> = conn
            .query_row("SELECT 1 FROM tags WHERE id = ?1", params![id], |row| {
                row.get(0)
            })
            .optional()?;
        if exists.is_none() {
            return Err(AppError::message("所选的标签已不存在，请刷新项目。"));
        }
    }

    let tx = conn.transaction()?;
    {
        let mut remove_stmt =
            tx.prepare("DELETE FROM asset_tags WHERE asset_id = ?1 AND tag_id = ?2")?;
        let mut add_stmt = tx.prepare(
            "INSERT INTO asset_tags (asset_id, tag_id) VALUES (?1, ?2)
             ON CONFLICT(asset_id, tag_id) DO NOTHING",
        )?;
        for asset_id in &asset_ids {
            for tag_id in &remove_ids {
                remove_stmt.execute(params![asset_id, tag_id])?;
            }
            for tag_id in &add_ids {
                add_stmt.execute(params![asset_id, tag_id])?;
            }
        }
    }
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    fn memory_db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "PRAGMA foreign_keys = ON; PRAGMA journal_mode = MEMORY; PRAGMA synchronous = OFF;",
        )
        .unwrap();
        conn.execute_batch(SCHEMA_V1).unwrap();
        conn.execute_batch(MIGRATION_V2).unwrap();
        conn.execute_batch(MIGRATION_V3).unwrap();
        conn
    }

    fn add_asset(conn: &Connection, id: &str) {
        let now = now_ms();
        upsert_asset(
            conn,
            &AssetRow {
                id: id.to_string(),
                rel_path: format!("clip-{id}.mp4"),
                fingerprint: "fp".into(),
                file_size: 10,
                file_mtime_ms: 1,
                capture_time_ms: Some(1),
                capture_time_raw: None,
                time_source: "file_created".into(),
                timezone_inferred: false,
                time_offset_minutes: None,
                duration_ms: Some(1000),
                width: None,
                height: None,
                video_codec: None,
                media_type: "video".into(),
                is_favorite: false,
                description: String::new(),
                description_source: "none".into(),
                description_updated_at_ms: None,
                status: "ready".into(),
                error: None,
                updated_at_ms: now,
            },
        )
        .unwrap();
    }

    #[test]
    fn tag_crud_and_case_insensitive_unique_names() {
        let conn = memory_db();
        let group = CreateTagGroupInput {
            name: "画面".into(),
            color: "#0D9488".into(),
        };
        create_tag_group(&conn, &group).unwrap();
        assert!(create_tag_group(&conn, &group).is_err());
        let gid: String = conn
            .query_row("SELECT id FROM tag_groups", [], |r| r.get(0))
            .unwrap();
        create_tag(
            &conn,
            &CreateTagInput {
                name: "Scenery".into(),
                color: "#0D9488".into(),
                group_id: Some(gid.clone()),
            },
        )
        .unwrap();
        assert!(create_tag(
            &conn,
            &CreateTagInput {
                name: "scenery".into(),
                color: "#0D9488".into(),
                group_id: Some(gid),
            },
        )
        .is_err());
        let tag = list_tags(&conn).unwrap().remove(0);
        update_tag(
            &conn,
            &UpdateTagInput {
                id: tag.id.clone(),
                name: "风景".into(),
                color: "#00897b".into(),
                group_id: None,
            },
        )
        .unwrap();
        assert_eq!(list_tags(&conn).unwrap()[0].name, "风景");
        assert_eq!(list_tags(&conn).unwrap()[0].group_id, None);
        delete_tag(&conn, &tag.id).unwrap();
        assert!(list_tags(&conn).unwrap().is_empty());
    }

    #[test]
    fn deleting_a_group_keeps_its_tags_ungrouped() {
        let conn = memory_db();
        create_tag_group(
            &conn,
            &CreateTagGroupInput {
                name: "人物".into(),
                color: "#0D9488".into(),
            },
        )
        .unwrap();
        let gid: String = conn
            .query_row("SELECT id FROM tag_groups", [], |r| r.get(0))
            .unwrap();
        create_tag(
            &conn,
            &CreateTagInput {
                name: "朋友".into(),
                color: "#0D9488".into(),
                group_id: Some(gid.clone()),
            },
        )
        .unwrap();
        delete_tag_group(&conn, &gid).unwrap();
        let tag = list_tags(&conn).unwrap().remove(0);
        assert_eq!(tag.group_id, None);
        assert_eq!(tag.name, "朋友");
    }

    #[test]
    fn batch_tagging_is_additive_and_removal_does_not_delete_assets() {
        let mut conn = memory_db();
        add_asset(&conn, "a");
        add_asset(&conn, "b");
        create_tag(
            &conn,
            &CreateTagInput {
                name: "景色".into(),
                color: "#0D9488".into(),
                group_id: None,
            },
        )
        .unwrap();
        create_tag(
            &conn,
            &CreateTagInput {
                name: "人物".into(),
                color: "#0D9488".into(),
                group_id: None,
            },
        )
        .unwrap();
        let ids: HashMap<String, String> = list_tags(&conn)
            .unwrap()
            .into_iter()
            .map(|tag| (tag.name, tag.id))
            .collect();
        update_asset_tags(
            &mut conn,
            &UpdateAssetTagsInput {
                asset_ids: vec!["a".into(), "b".into()],
                add_tag_ids: vec![ids["景色"].clone()],
                remove_tag_ids: vec![],
            },
        )
        .unwrap();
        update_asset_tags(
            &mut conn,
            &UpdateAssetTagsInput {
                asset_ids: vec!["a".into()],
                add_tag_ids: vec![ids["人物"].clone()],
                remove_tag_ids: vec![],
            },
        )
        .unwrap();
        let map = asset_tag_map(&conn).unwrap();
        assert_eq!(map["a"].len(), 2);
        assert_eq!(map["b"], vec![ids["景色"].clone()]);
        update_asset_tags(
            &mut conn,
            &UpdateAssetTagsInput {
                asset_ids: vec!["a".into()],
                add_tag_ids: vec![],
                remove_tag_ids: vec![ids["景色"].clone()],
            },
        )
        .unwrap();
        assert_eq!(asset_tag_map(&conn).unwrap()["a"], vec![ids["人物"].clone()]);
        assert_eq!(count_assets(&conn).unwrap(), 2);
    }

    #[test]
    fn deleting_a_tag_keeps_assets_and_other_tags() {
        let mut conn = memory_db();
        add_asset(&conn, "a");
        for name in ["景色", "人物"] {
            create_tag(
                &conn,
                &CreateTagInput {
                    name: name.into(),
                    color: "#0D9488".into(),
                    group_id: None,
                },
            )
            .unwrap();
        }
        let tags = list_tags(&conn).unwrap();
        update_asset_tags(
            &mut conn,
            &UpdateAssetTagsInput {
                asset_ids: vec!["a".into()],
                add_tag_ids: tags.iter().map(|tag| tag.id.clone()).collect(),
                remove_tag_ids: vec![],
            },
        )
        .unwrap();
        delete_tag(&conn, &tags[0].id).unwrap();
        assert_eq!(count_assets(&conn).unwrap(), 1);
        assert_eq!(asset_tag_map(&conn).unwrap()["a"].len(), 1);
    }

    #[test]
    fn favorites_and_renamed_paths_round_trip_without_losing_tags() {
        let conn = memory_db();
        add_asset(&conn, "a");
        set_asset_favorite(&conn, "a", true, now_ms()).unwrap();
        assert!(get_asset(&conn, "a").unwrap().unwrap().is_favorite);
        update_asset_rel_path(&conn, "a", "folder/renamed.mp4", now_ms()).unwrap();
        let asset = get_asset(&conn, "a").unwrap().unwrap();
        assert_eq!(asset.rel_path, "folder/renamed.mp4");
        assert!(asset.is_favorite);
        set_asset_favorite(&conn, "a", false, now_ms()).unwrap();
        assert!(!get_asset(&conn, "a").unwrap().unwrap().is_favorite);
    }

    #[test]
    fn descriptions_survive_scanner_upserts_and_can_be_cleared() {
        let conn = memory_db();
        add_asset(&conn, "a");
        set_asset_description(&conn, "a", "海边日落，孩童奔跑", "manual", 10).unwrap();
        let mut asset = get_asset(&conn, "a").unwrap().unwrap();
        assert_eq!(asset.description, "海边日落，孩童奔跑");
        assert_eq!(asset.description_source, "manual");
        assert_eq!(asset.description_updated_at_ms, Some(10));
        asset.file_size = 20;
        asset.updated_at_ms = 20;
        upsert_asset(&conn, &asset).unwrap();
        let after_scan = get_asset(&conn, "a").unwrap().unwrap();
        assert_eq!(after_scan.file_size, 20);
        assert_eq!(after_scan.description, "海边日落，孩童奔跑");
        set_asset_description(&conn, "a", "", "none", 30).unwrap();
        let cleared = get_asset(&conn, "a").unwrap().unwrap();
        assert!(cleared.description.is_empty());
        assert_eq!(cleared.description_source, "none");
    }

    #[test]
    fn version_one_workspace_migrates_assets_as_videos_without_favorites() {
        let dir = std::env::temp_dir().join(format!("mvo-migration-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let db_path = dir.join("workspace.db3");
        {
            let conn = Connection::open(&db_path).unwrap();
            conn.execute_batch(SCHEMA_V1).unwrap();
            conn.execute(
                "INSERT INTO assets (
                    id, rel_path, fingerprint, file_size, file_mtime_ms, capture_time_ms,
                    time_source, duration_ms, status, updated_at_ms
                 ) VALUES ('legacy', 'legacy.mp4', 'fp', 10, 1, 1, 'embedded', 1000, 'ready', 1)",
                [],
            )
            .unwrap();
            conn.pragma_update(None, "user_version", 1).unwrap();
        }
        let conn = open_connection(&db_path).unwrap();
        let version: i64 = conn.query_row("PRAGMA user_version", [], |row| row.get(0)).unwrap();
        assert_eq!(version, 3);
        let asset = get_asset(&conn, "legacy").unwrap().unwrap();
        assert_eq!(asset.media_type, "video");
        assert!(!asset.is_favorite);
        assert!(dir.join("backups").is_dir());
        drop(conn);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
