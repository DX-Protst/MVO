use std::path::Path;

use rusqlite::Connection;

use crate::db::{asset_tag_map, list_assets, list_tag_groups, list_tags};
use crate::error::AppResult;
use crate::models::{AssetDto, WorkspaceInfo, WorkspaceSnapshot};
use crate::timeline::{assign_lanes, LaneInput, PHOTO_LANE_WINDOW_MS};

pub fn thumbnail_path(workspace: &Path, asset_id: &str) -> std::path::PathBuf {
    workspace
        .join(".mvo")
        .join("cache")
        .join("thumbs")
        .join(format!("{asset_id}.jpg"))
}

pub fn build_snapshot(
    conn: &Connection,
    workspace: &Path,
    info: &WorkspaceInfo,
) -> AppResult<WorkspaceSnapshot> {
    let assets = list_assets(conn)?;
    let tag_groups = list_tag_groups(conn)?;
    let tags = list_tags(conn)?;
    let mut tags_by_asset = asset_tag_map(conn)?;

    let lane_inputs: Vec<LaneInput> = assets
        .iter()
        .filter_map(|asset| {
            if asset.status != "ready" {
                return None;
            }
            let start = asset.capture_time_ms?;
            if asset.media_type == "photo" {
                // Photos stay point markers visually, but reserve a short
                // collision window so burst/nearby photos spread across lanes
                // instead of piling up on top of each other.
                return Some(LaneInput {
                    id: asset.id.clone(),
                    start_ms: start,
                    end_ms: start.saturating_add(PHOTO_LANE_WINDOW_MS),
                });
            }
            let duration = asset.duration_ms?;
            if duration <= 0 {
                return None;
            }
            Some(LaneInput {
                id: asset.id.clone(),
                start_ms: start,
                end_ms: start.saturating_add(duration),
            })
        })
        .collect();
    let (lane_map, lane_count) = assign_lanes(&lane_inputs);

    let mut dtos = Vec::with_capacity(assets.len());
    for asset in &assets {
        let (name, folder) = match asset.rel_path.rsplit_once('/') {
            Some((folder, name)) => (name.to_string(), folder.to_string()),
            None => (asset.rel_path.clone(), String::new()),
        };
        dtos.push(AssetDto {
            id: asset.id.clone(),
            fingerprint: asset.fingerprint.clone(),
            relative_path: asset.rel_path.clone(),
            name,
            folder,
            file_size: asset.file_size,
            capture_time_ms: asset.capture_time_ms,
            capture_time_raw: asset.capture_time_raw.clone(),
            time_source: asset.time_source.clone(),
            timezone_inferred: asset.timezone_inferred,
            time_offset_minutes: asset.time_offset_minutes,
            duration_ms: asset.duration_ms,
            width: asset.width,
            height: asset.height,
            video_codec: asset.video_codec.clone(),
            media_type: asset.media_type.clone(),
            is_favorite: asset.is_favorite,
            description: asset.description.clone(),
            description_source: asset.description_source.clone(),
            description_updated_at_ms: asset.description_updated_at_ms,
            status: asset.status.clone(),
            error: asset.error.clone(),
            thumbnail_available: thumbnail_path(workspace, &asset.id).is_file(),
            tag_ids: tags_by_asset.remove(&asset.id).unwrap_or_default(),
            lane_index: lane_map.get(&asset.id).copied(),
            updated_at_ms: asset.updated_at_ms,
        });
    }

    Ok(WorkspaceSnapshot {
        workspace: info.clone(),
        assets: dtos,
        tag_groups,
        tags,
        lane_count,
    })
}
