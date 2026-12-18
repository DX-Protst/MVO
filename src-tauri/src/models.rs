use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceInfo {
    pub id: String,
    pub name: String,
    pub path: String,
    pub created_at_ms: i64,
    pub last_scanned_at_ms: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TagGroupDto {
    pub id: String,
    pub name: String,
    pub color: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TagDto {
    pub id: String,
    pub group_id: Option<String>,
    pub name: String,
    pub color: String,
    pub created_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetDto {
    pub id: String,
    pub fingerprint: String,
    pub relative_path: String,
    pub name: String,
    pub folder: String,
    pub file_size: i64,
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
    pub thumbnail_available: bool,
    pub tag_ids: Vec<String>,
    pub lane_index: Option<usize>,
    pub updated_at_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSnapshot {
    pub workspace: WorkspaceInfo,
    pub assets: Vec<AssetDto>,
    pub tag_groups: Vec<TagGroupDto>,
    pub tags: Vec<TagDto>,
    pub lane_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanProgress {
    pub workspace_id: String,
    pub phase: String,
    pub processed: usize,
    pub total: usize,
    pub current_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentProjectDto {
    pub workspace_id: String,
    pub name: String,
    pub path: String,
    pub last_opened_at_ms: i64,
    pub asset_count: i64,
    pub available: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentProjectRecord {
    pub workspace_id: String,
    pub name: String,
    pub path: String,
    pub last_opened_at_ms: i64,
    #[serde(default)]
    pub asset_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceChangedEvent {
    pub workspace_id: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTagGroupInput {
    pub name: String,
    pub color: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTagGroupInput {
    pub id: String,
    pub name: String,
    pub color: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTagInput {
    pub name: String,
    pub color: String,
    pub group_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTagInput {
    pub id: String,
    pub name: String,
    pub color: String,
    pub group_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAssetTagsInput {
    pub asset_ids: Vec<String>,
    pub add_tag_ids: Vec<String>,
    pub remove_tag_ids: Vec<String>,
}
