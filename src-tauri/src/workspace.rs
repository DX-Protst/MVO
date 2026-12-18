use std::path::{Path, PathBuf};

use rusqlite::Connection;
use uuid::Uuid;

use crate::db::{get_meta, now_ms, open_connection, set_meta};
use crate::error::{AppError, AppResult};
use crate::models::WorkspaceInfo;

pub struct OpenedWorkspace {
    pub path: PathBuf,
    pub db_path: PathBuf,
    pub conn: Connection,
    pub info: WorkspaceInfo,
}

pub fn data_dir(workspace: &Path) -> PathBuf {
    workspace.join(".mvo")
}

pub fn db_path(workspace: &Path) -> PathBuf {
    data_dir(workspace).join("workspace.db3")
}

pub fn cache_dir(workspace: &Path) -> PathBuf {
    data_dir(workspace).join("cache")
}

pub fn is_workspace(path: &Path) -> bool {
    db_path(path).is_file()
}

fn clean_name(raw: &str) -> AppResult<String> {
    let name = raw.trim();
    if name.is_empty() {
        return Err(AppError::message("请给项目起一个名字。"));
    }
    if name.chars().count() > 80 {
        return Err(AppError::message("项目名称最多 80 个字符。"));
    }
    if name == "." || name == ".." {
        return Err(AppError::message("这个名称不能用作文件夹名。"));
    }
    if name
        .chars()
        .any(|c| c.is_control() || matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
    {
        return Err(AppError::message(
            "项目名称不能包含 / \\ : * ? \" < > | 等字符。",
        ));
    }
    if name.ends_with('.') || name.ends_with(' ') {
        return Err(AppError::message("项目名称不能以句点或空格结尾。"));
    }
    let stem = name.split('.').next().unwrap_or(name).to_ascii_uppercase();
    let reserved = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (stem.len() == 4
            && (stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.as_bytes()[3].is_ascii_digit());
    if reserved {
        return Err(AppError::message("这个名称是 Windows 保留名称，请换一个。"));
    }
    Ok(name.to_string())
}

fn ensure_cache_dirs(root: &Path) -> AppResult<()> {
    let data = data_dir(root);
    std::fs::create_dir_all(cache_dir(root).join("thumbs"))?;
    std::fs::create_dir_all(data.join("backups"))?;
    Ok(())
}

#[cfg(target_os = "windows")]
fn hide_data_dir(root: &Path) {
    // The dot prefix hides the directory on Unix. On Windows, also set the
    // hidden attribute without adding another runtime dependency.
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let _ = Command::new("attrib")
        .arg("+h")
        .arg(data_dir(root))
        .creation_flags(CREATE_NO_WINDOW)
        .status();
}

#[cfg(not(target_os = "windows"))]
fn hide_data_dir(_root: &Path) {}

pub fn workspace_info_from_conn(conn: &Connection, path: &Path) -> AppResult<WorkspaceInfo> {
    let id = get_meta(conn, "workspace_id")?
        .ok_or_else(|| AppError::message("这个文件夹缺少工作区标识，无法作为项目打开。"))?;
    let name = get_meta(conn, "name")?.unwrap_or_else(|| {
        path.file_name()
            .map(|name| name.to_string_lossy().to_string())
            .unwrap_or_else(|| "未命名项目".to_string())
    });
    let created_at_ms = get_meta(conn, "created_at_ms")?
        .and_then(|value| value.parse::<i64>().ok())
        .unwrap_or_else(now_ms);
    let last_scanned_at_ms = get_meta(conn, "last_scanned_at_ms")?
        .and_then(|value| value.parse::<i64>().ok());
    Ok(WorkspaceInfo {
        id,
        name,
        path: path.to_string_lossy().to_string(),
        created_at_ms,
        last_scanned_at_ms,
    })
}

pub fn check_workspace_path(path: &Path) -> AppResult<()> {
    if !path.is_dir() {
        return Err(AppError::message("找不到这个文件夹，它可能已被移动或所在磁盘未连接。"));
    }
    if !is_workspace(path) {
        return Err(AppError::message(
            "这个文件夹不是镜序工作区。请选择由镜序创建的项目文件夹。",
        ));
    }
    Ok(())
}

pub fn create_workspace(parent_dir: &str, raw_name: &str) -> AppResult<OpenedWorkspace> {
    let name = clean_name(raw_name)?;
    let parent = PathBuf::from(parent_dir);
    if !parent.is_dir() {
        return Err(AppError::message("所选的上级文件夹不存在，或所在磁盘未连接。"));
    }
    let parent = dunce::canonicalize(&parent)?;
    let target = parent.join(&name);

    if target.exists() {
        if !target.is_dir() {
            return Err(AppError::message("同名文件已经存在，请换一个项目名称。"));
        }
        if is_workspace(&target) || data_dir(&target).exists() {
            return Err(AppError::message(
                "这个文件夹已经是镜序工作区，请直接使用“打开工作区”。",
            ));
        }
        let mut entries = std::fs::read_dir(&target)?;
        if entries.next().is_some() {
            return Err(AppError::message(
                "同名文件夹已存在且不是空文件夹。请换一个名称，或打开已有项目。",
            ));
        }
    } else {
        std::fs::create_dir(&target)?;
    }

    ensure_cache_dirs(&target)?;
    let db_file = db_path(&target);
    let conn = open_connection(&db_file)?;
    let id = Uuid::new_v4().to_string();
    let now = now_ms();
    set_meta(&conn, "workspace_id", &id)?;
    set_meta(&conn, "name", &name)?;
    set_meta(&conn, "created_at_ms", &now.to_string())?;
    hide_data_dir(&target);
    let info = workspace_info_from_conn(&conn, &target)?;
    Ok(OpenedWorkspace {
        path: target,
        db_path: db_file,
        conn,
        info,
    })
}

pub fn open_workspace(raw_path: &str) -> AppResult<OpenedWorkspace> {
    let chosen = PathBuf::from(raw_path);
    if !chosen.is_dir() {
        return Err(AppError::message("找不到这个文件夹，它可能已被移动或所在磁盘未连接。"));
    }
    let path = dunce::canonicalize(&chosen)?;
    check_workspace_path(&path)?;
    ensure_cache_dirs(&path)?;
    let conn = open_connection(&db_path(&path))?;
    // A quick integrity check catches truncated files before the UI starts.
    let check: String = conn
        .query_row("PRAGMA quick_check(1)", [], |row| row.get(0))
        .unwrap_or_else(|_| "ok".to_string());
    if check != "ok" {
        return Err(AppError::message(
            "工作区数据库损坏，无法安全打开。请先备份项目文件夹，或从 .mvo/backups 恢复。",
        ));
    }
    let info = workspace_info_from_conn(&conn, &path)?;
    hide_data_dir(&path);
    Ok(OpenedWorkspace {
        db_path: db_path(&path),
        path,
        conn,
        info,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{self, AssetRow};
    use crate::models::{CreateTagGroupInput, CreateTagInput, UpdateAssetTagsInput};
    use crate::snapshot::build_snapshot;

    #[test]
    fn rejects_path_separators_and_reserved_names() {
        assert!(clean_name("旅行/第一天").is_err());
        assert!(clean_name("CON").is_err());
        assert!(clean_name("..").is_err());
        assert!(clean_name("Com1.backup").is_err());
        assert!(clean_name("项目.").is_err());
        assert_eq!(clean_name("  冰岛 2025  ").unwrap(), "冰岛 2025");
    }

    fn test_asset(id: &str, rel_path: &str, start_ms: i64, duration_ms: i64) -> AssetRow {
        AssetRow {
            id: id.to_string(),
            rel_path: rel_path.to_string(),
            fingerprint: format!("fp-{id}"),
            file_size: 100,
            file_mtime_ms: 10,
            capture_time_ms: Some(start_ms),
            capture_time_raw: None,
            time_source: "file_created".to_string(),
            timezone_inferred: false,
            time_offset_minutes: None,
            duration_ms: Some(duration_ms),
            width: Some(1280),
            height: Some(720),
            video_codec: Some("hevc".to_string()),
            media_type: "video".to_string(),
            is_favorite: false,
            description: String::new(),
            description_source: "none".to_string(),
            description_updated_at_ms: None,
            status: "ready".to_string(),
            error: None,
            updated_at_ms: 20,
        }
    }

    #[test]
    fn workspace_round_trip_keeps_tags_assets_and_lanes() {
        let parent = std::env::temp_dir().join(format!("jingxu-workspace-test-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&parent).unwrap();
        let mut opened = create_workspace(
            parent.to_string_lossy().as_ref(),
            "旅行素材",
        )
        .unwrap();
        let workspace_id = opened.info.id.clone();
        let workspace_path = opened.path.clone();
        assert!(is_workspace(&workspace_path));
        assert!(cache_dir(&workspace_path).join("thumbs").is_dir());

        db::create_tag_group(
            &opened.conn,
            &CreateTagGroupInput {
                name: "画面".into(),
                color: "#0D9488".into(),
            },
        )
        .unwrap();
        let group_id: String = opened
            .conn
            .query_row("SELECT id FROM tag_groups", [], |row| row.get(0))
            .unwrap();
        for name in ["景色", "人物"] {
            db::create_tag(
                &opened.conn,
                &CreateTagInput {
                    name: name.into(),
                    color: "#0D9488".into(),
                    group_id: Some(group_id.clone()),
                },
            )
            .unwrap();
        }
        for asset in [
            test_asset("asset-a", "Day 1/日出.mp4", 1_000_000, 60_000),
            test_asset("asset-b", "Day 1/机位二.mp4", 1_020_000, 80_000),
            test_asset("asset-c", "Day 2/村落.mp4", 2_000_000, 30_000),
        ] {
            db::upsert_asset(&opened.conn, &asset).unwrap();
        }
        let tags = db::list_tags(&opened.conn).unwrap();
        let scenery = tags.iter().find(|tag| tag.name == "景色").unwrap();
        db::update_asset_tags(
            &mut opened.conn,
            &UpdateAssetTagsInput {
                asset_ids: vec!["asset-a".into(), "asset-b".into()],
                add_tag_ids: vec![scenery.id.clone()],
                remove_tag_ids: vec![],
            },
        )
        .unwrap();
        let first_snapshot = build_snapshot(&opened.conn, &workspace_path, &opened.info).unwrap();
        assert_eq!(first_snapshot.lane_count, 2);
        let asset_a = first_snapshot
            .assets
            .iter()
            .find(|asset| asset.id == "asset-a")
            .unwrap();
        let asset_b = first_snapshot
            .assets
            .iter()
            .find(|asset| asset.id == "asset-b")
            .unwrap();
        assert_ne!(asset_a.lane_index, asset_b.lane_index);

        drop(opened);
        let reopened = open_workspace(&workspace_path.to_string_lossy()).unwrap();
        assert_eq!(reopened.info.id, workspace_id);
        assert_eq!(reopened.info.name, "旅行素材");
        assert_eq!(db::list_tags(&reopened.conn).unwrap().len(), 2);
        let snapshot = build_snapshot(&reopened.conn, &workspace_path, &reopened.info).unwrap();
        let restored = snapshot
            .assets
            .iter()
            .find(|asset| asset.id == "asset-a")
            .unwrap();
        assert_eq!(restored.tag_ids, vec![scenery.id.clone()]);
        assert_eq!(restored.duration_ms, Some(60_000));
        assert_eq!(snapshot.lane_count, 2);
        drop(reopened);
        std::fs::remove_dir_all(&parent).unwrap();
    }
}
