use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};

use crate::db::now_ms;
use crate::models::{RecentProjectDto, RecentProjectRecord, WorkspaceInfo};
use crate::workspace::is_workspace;

fn recent_file(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map(|dir| dir.join("recent-projects.json"))
        .map_err(|error| format!("无法定位应用数据目录：{error}"))
}

fn read_records(app: &AppHandle) -> Result<Vec<RecentProjectRecord>, String> {
    let path = recent_file(app)?;
    if !path.is_file() {
        return Ok(Vec::new());
    }
    let content = std::fs::read_to_string(&path)
        .map_err(|error| format!("无法读取最近项目：{error}"))?;
    Ok(serde_json::from_str(&content).unwrap_or_default())
}

fn write_records(app: &AppHandle, records: &[RecentProjectRecord]) -> Result<(), String> {
    let path = recent_file(app)?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|error| format!("无法创建应用数据目录：{error}"))?;
    }
    let json = serde_json::to_string_pretty(records)
        .map_err(|error| format!("无法保存最近项目：{error}"))?;
    let temporary = path.with_extension("json.tmp");
    std::fs::write(&temporary, json)
        .map_err(|error| format!("无法保存最近项目：{error}"))?;
    std::fs::rename(&temporary, &path)
        .map_err(|error| format!("无法保存最近项目：{error}"))?;
    Ok(())
}

pub fn list_recent_projects(app: &AppHandle) -> Result<Vec<RecentProjectDto>, String> {
    let mut records = read_records(app)?;
    records.sort_by(|a, b| b.last_opened_at_ms.cmp(&a.last_opened_at_ms));
    Ok(records
        .into_iter()
        .map(|record| RecentProjectDto {
            available: is_workspace(Path::new(&record.path)),
            workspace_id: record.workspace_id,
            name: record.name,
            path: record.path,
            last_opened_at_ms: record.last_opened_at_ms,
            asset_count: record.asset_count,
        })
        .collect())
}

pub fn touch_recent(
    app: &AppHandle,
    workspace: &WorkspaceInfo,
    asset_count: i64,
) -> Result<(), String> {
    let mut records = read_records(app)?;
    records.retain(|record| record.workspace_id != workspace.id);
    records.push(RecentProjectRecord {
        workspace_id: workspace.id.clone(),
        name: workspace.name.clone(),
        path: workspace.path.clone(),
        last_opened_at_ms: now_ms(),
        asset_count,
    });
    records.sort_by(|a, b| b.last_opened_at_ms.cmp(&a.last_opened_at_ms));
    records.truncate(12);
    write_records(app, &records)
}

pub fn forget_recent(app: &AppHandle, path: &str) -> Result<(), String> {
    let mut records = read_records(app)?;
    let normalised = Path::new(path)
        .to_string_lossy()
        .replace('\\', "/")
        .to_lowercase();
    records.retain(|record| {
        record.path.replace('\\', "/").to_lowercase() != normalised
    });
    write_records(app, &records)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recent_records_round_trip_json() {
        let records = vec![RecentProjectRecord {
            workspace_id: "a".into(),
            name: "冰岛".into(),
            path: "D:/旅行/冰岛".into(),
            last_opened_at_ms: 123,
            asset_count: 42,
        }];
        let json = serde_json::to_string(&records).unwrap();
        let parsed: Vec<RecentProjectRecord> = serde_json::from_str(&json).unwrap();
        assert_eq!(parsed[0].asset_count, 42);
        assert_eq!(parsed[0].name, "冰岛");
    }
}
