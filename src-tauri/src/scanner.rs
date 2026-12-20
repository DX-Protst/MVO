use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Emitter, Manager};
use uuid::Uuid;
use walkdir::WalkDir;

use crate::db::{self, AssetRow};
use crate::error::AppResult;
use crate::media;
use crate::models::{ScanProgress, WorkspaceSnapshot};
use crate::recents;
use crate::snapshot::{build_snapshot, thumbnail_path};
use crate::AppState;

struct ScanGuard(Arc<AtomicBool>);

impl ScanGuard {
    fn try_acquire(flag: Arc<AtomicBool>) -> Option<Self> {
        flag.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .ok()
            .map(|_| Self(flag))
    }
}

impl Drop for ScanGuard {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

#[derive(Debug, Clone)]
struct DiskFile {
    rel_path: String,
    full_path: PathBuf,
    file_size: i64,
    file_mtime_ms: i64,
    created_ms: Option<i64>,
    name: String,
    media_type: String,
}

fn system_time_ms(value: Option<SystemTime>) -> Option<i64> {
    value?
        .duration_since(UNIX_EPOCH)
        .ok()
        .map(|duration| duration.as_millis() as i64)
}

fn collect_disk_files(root: &Path) -> AppResult<Vec<DiskFile>> {
    let mut files = Vec::new();
    let walker = WalkDir::new(root)
        .follow_links(false)
        .into_iter()
        .filter_entry(|entry| {
            if !entry.file_type().is_dir() {
                return true;
            }
            if entry.depth() == 1 {
                let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
                return name != ".mvo"
                    && name != "$recycle.bin"
                    && name != "system volume information";
            }
            true
        });

    for entry in walker.flatten() {
        if !entry.file_type().is_file() {
            continue;
        }
        let Some(media_type) = media::media_type_for_path(entry.path()) else {
            continue;
        };
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        let Ok(relative) = entry.path().strip_prefix(root) else {
            continue;
        };
        let rel_path = relative
            .components()
            .map(|component| component.as_os_str().to_string_lossy().to_string())
            .collect::<Vec<_>>()
            .join("/");
        let name = entry.file_name().to_string_lossy().to_string();
        let file_mtime_ms =
            system_time_ms(metadata.modified().ok()).unwrap_or(0);
        files.push(DiskFile {
            rel_path,
            full_path: entry.into_path(),
            file_size: metadata.len() as i64,
            file_mtime_ms,
            created_ms: system_time_ms(metadata.created().ok()),
            name,
            media_type: media_type.to_string(),
        });
    }
    files.sort_by(|a, b| a.rel_path.cmp(&b.rel_path));
    Ok(files)
}

/// A cheap content signature for rename detection. It never hashes the whole
/// file: the size plus three 64 KiB samples are enough to recognize a moved
/// video without making large projects wait for a full read.
pub fn quick_fingerprint(path: &Path) -> std::io::Result<String> {
    let mut file = File::open(path)?;
    let len = file.metadata()?.len();
    let sample_size = 64 * 1024u64;
    let mut hasher = blake3::Hasher::new();
    hasher.update(b"jingxu-fingerprint-v1");
    hasher.update(&len.to_le_bytes());

    let mut offsets = vec![
        0u64,
        len / 2,
        len.saturating_sub(sample_size),
    ];
    offsets.sort_unstable();
    offsets.dedup();

    let mut buffer = vec![0u8; sample_size as usize];
    for offset in offsets {
        file.seek(SeekFrom::Start(offset))?;
        let read = file.read(&mut buffer)?;
        hasher.update(&offset.to_le_bytes());
        hasher.update(&(read as u64).to_le_bytes());
        hasher.update(&buffer[..read]);
    }
    Ok(hasher.finalize().to_hex().to_string())
}

fn emit_progress(app: &AppHandle, state: &ScanProgress) {
    let _ = app.emit("scan-progress", state.clone());
}

fn scan_abort(app: &AppHandle, token: u64, workspace_id: &str) -> Result<(), String> {
    let state = app.state::<AppState>();
    let inner = state
        .inner
        .lock()
        .map_err(|_| "内部状态锁定失败。".to_string())?;
    if state.generation.load(Ordering::SeqCst) != token {
        return Err("WORKSPACE_CHANGED".to_string());
    }
    match inner.as_ref() {
        Some(workspace) if workspace.info.id == workspace_id => Ok(()),
        _ => Err("WORKSPACE_CHANGED".to_string()),
    }
}

pub async fn run_scan(app: AppHandle) -> Result<WorkspaceSnapshot, String> {
    let state = app.state::<AppState>();
    let _guard = ScanGuard::try_acquire(state.scanning.clone())
        .ok_or_else(|| "SCAN_BUSY".to_string())?;
    let token = state.generation.load(Ordering::SeqCst);

    let (workspace_id, workspace_path) = {
        let inner = state
            .inner
            .lock()
            .map_err(|_| "内部状态锁定失败。".to_string())?;
        let workspace = inner
            .as_ref()
            .ok_or_else(|| "NO_WORKSPACE".to_string())?;
        (workspace.info.id.clone(), workspace.path.clone())
    };

    emit_progress(
        &app,
        &ScanProgress {
            workspace_id: workspace_id.clone(),
            phase: "walking".to_string(),
            processed: 0,
            total: 0,
            current_name: None,
        },
    );

    let files = collect_disk_files(&workspace_path).map_err(|error| error.to_string())?;
    let total = files.len();
    let scan_progress = |processed: usize, current_name: Option<String>| ScanProgress {
        workspace_id: workspace_id.clone(),
        phase: "scanning".to_string(),
        processed,
        total,
        current_name,
    };
    emit_progress(&app, &scan_progress(0, None));
    scan_abort(&app, token, &workspace_id)?;

    let (existing, time_rules_current) = {
        let inner = state
            .inner
            .lock()
            .map_err(|_| "内部状态锁定失败。".to_string())?;
        let workspace = inner
            .as_ref()
            .ok_or_else(|| "NO_WORKSPACE".to_string())?;
        let assets = db::list_assets(&workspace.conn).map_err(|error| error.to_string())?;
        let rules = db::get_meta(&workspace.conn, "time_rules_version")
            .ok()
            .flatten()
            .as_deref()
            == Some("2");
        (assets, rules)
    };
    // One-time re-probe after the time-resolution rules changed (see
    // media::resolve_time and media::correct_local_wall_clock): unchanged files
    // are normally skipped, so without this existing workspaces would keep the
    // wrong capture times forever.
    let force_reprobe = !time_rules_current;
    let existing_by_path: HashMap<String, AssetRow> = existing
        .iter()
        .cloned()
        .map(|asset| (asset.rel_path.clone(), asset))
        .collect();
    let disk_paths: HashSet<String> = files.iter().map(|file| file.rel_path.clone()).collect();

    // Only files whose old path has disappeared are rename candidates.
    let mut missing_by_fingerprint: HashMap<(String, i64), Vec<AssetRow>> = HashMap::new();
    for asset in &existing {
        if !disk_paths.contains(&asset.rel_path) {
            missing_by_fingerprint
                .entry((asset.fingerprint.clone(), asset.file_size))
                .or_default()
                .push(asset.clone());
        }
    }

    let emit_every = (total / 80).max(1);
    let mut seen: HashSet<String> = HashSet::with_capacity(total);
    let mut claimed: HashSet<String> = HashSet::new();
    let mut processed = 0usize;

    for file in &files {
        scan_abort(&app, token, &workspace_id)?;

        let old_asset = existing_by_path.get(&file.rel_path).cloned();
        if !force_reprobe {
            if let Some(old) = &old_asset {
                if old.status == "ready"
                    && old.file_size == file.file_size
                    && old.file_mtime_ms == file.file_mtime_ms
                {
                    seen.insert(old.id.clone());
                    processed += 1;
                    if processed == total || processed % emit_every == 0 {
                        emit_progress(&app, &scan_progress(processed, Some(file.name.clone())));
                    }
                    continue;
                }
            }
        }

        let fallback_fingerprint = format!(
            "unreadable:{}:{}:{}",
            file.file_size, file.file_mtime_ms, file.rel_path
        );
        let fingerprint = quick_fingerprint(&file.full_path)
            .unwrap_or_else(|_| fallback_fingerprint.clone());

        let mut asset_id = old_asset.as_ref().map(|asset| asset.id.clone());
        let mut reused_rename = false;
        if asset_id.is_none() {
            if let Some(candidates) = missing_by_fingerprint
                .get(&(fingerprint.clone(), file.file_size))
            {
                let available: Vec<&AssetRow> = candidates
                    .iter()
                    .filter(|asset| !claimed.contains(&asset.id))
                    .collect();
                if available.len() == 1 {
                    asset_id = Some(available[0].id.clone());
                    claimed.insert(available[0].id.clone());
                    reused_rename = true;
                }
            }
        }
        let asset_id = asset_id.unwrap_or_else(|| Uuid::new_v4().to_string());
        let cache_file = thumbnail_path(&workspace_path, &asset_id);
        // Re-probing an unchanged file (time-rule migration) must not throw
        // away a thumbnail that is still valid for the same content.
        let keep_existing_thumbnail = cache_file.is_file()
            && (reused_rename
                || (force_reprobe
                    && old_asset
                        .as_ref()
                        .is_some_and(|asset| asset.file_size == file.file_size)));

        let probe = media::probe_video(&app, &file.full_path).await;
        scan_abort(&app, token, &workspace_id)?;

        let now = db::now_ms();
        let (status, error, duration_ms, width, height, video_codec, resolved) = match probe {
            Ok(info) => {
                let embedded_time = if file.media_type == "photo" {
                    media::read_exif_time(&file.full_path).or(info.embedded_time)
                } else {
                    info.embedded_time
                };
                // Guard against cameras/phones that stamp their local wall clock
                // as UTC ("...Z"): when re-reading it in the local zone matches
                // the file's own timestamp, that reading is the real one.
                let reference_ms = if file.file_mtime_ms > 0 {
                    Some(file.file_mtime_ms)
                } else {
                    file.created_ms
                };
                let embedded_time = embedded_time
                    .map(|time| media::correct_local_wall_clock(time, reference_ms));
                let resolved = media::resolve_time(
                    embedded_time,
                    file.created_ms,
                    Some(file.file_mtime_ms),
                );
                (
                    "ready".to_string(),
                    None,
                    info.duration_ms,
                    info.width,
                    info.height,
                    info.video_codec,
                    resolved,
                )
            }
            Err(message) => (
                "invalid".to_string(),
                Some(message),
                None,
                None,
                None,
                None,
                media::resolve_time(None, file.created_ms, Some(file.file_mtime_ms)),
            ),
        };

        let mut updated_at_ms = now;
        if status == "ready" && file.media_type != "audio" {
            if !keep_existing_thumbnail {
                let _ = std::fs::remove_file(&cache_file);
                if media::generate_thumbnail(
                    &app,
                    &file.full_path,
                    &cache_file,
                    duration_ms,
                )
                .await
                .is_ok()
                {
                    updated_at_ms = db::now_ms();
                }
            }
        } else {
            let _ = std::fs::remove_file(&cache_file);
        }
        scan_abort(&app, token, &workspace_id)?;

        let previous_asset = existing.iter().find(|asset| asset.id == asset_id);
        let is_favorite = previous_asset.map(|asset| asset.is_favorite).unwrap_or(false);
        let asset = AssetRow {
            id: asset_id.clone(),
            rel_path: file.rel_path.clone(),
            fingerprint,
            file_size: file.file_size,
            file_mtime_ms: file.file_mtime_ms,
            capture_time_ms: resolved.as_ref().map(|time| time.time_ms),
            capture_time_raw: resolved.as_ref().and_then(|time| time.raw.clone()),
            time_source: resolved
                .as_ref()
                .map(|time| time.source.to_string())
                .unwrap_or_else(|| "unknown".to_string()),
            timezone_inferred: resolved.as_ref().map(|time| time.inferred).unwrap_or(false),
            time_offset_minutes: resolved.as_ref().and_then(|time| time.offset_minutes),
            duration_ms,
            width,
            height,
            video_codec,
            media_type: file.media_type.clone(),
            is_favorite,
            description: String::new(),
            description_source: "none".to_string(),
            description_updated_at_ms: None,
            status,
            error,
            updated_at_ms,
        };

        {
            let inner = state
                .inner
                .lock()
                .map_err(|_| "内部状态锁定失败。".to_string())?;
            if state.generation.load(Ordering::SeqCst) != token {
                return Err("WORKSPACE_CHANGED".to_string());
            }
            let workspace = inner
                .as_ref()
                .ok_or_else(|| "WORKSPACE_CHANGED".to_string())?;
            if workspace.info.id != workspace_id {
                return Err("WORKSPACE_CHANGED".to_string());
            }
            db::upsert_asset(&workspace.conn, &asset).map_err(|error| error.to_string())?;
        }

        seen.insert(asset_id);
        processed += 1;
        if processed == total || processed % emit_every == 0 {
            emit_progress(&app, &scan_progress(processed, Some(file.name.clone())));
        }
    }

    let missing_ids: Vec<String> = existing
        .iter()
        .filter(|asset| !seen.contains(&asset.id))
        .map(|asset| asset.id.clone())
        .collect();
    if !missing_ids.is_empty() {
        let inner = state
            .inner
            .lock()
            .map_err(|_| "内部状态锁定失败。".to_string())?;
        if state.generation.load(Ordering::SeqCst) != token {
            return Err("WORKSPACE_CHANGED".to_string());
        }
        let workspace = inner
            .as_ref()
            .ok_or_else(|| "WORKSPACE_CHANGED".to_string())?;
        let now = db::now_ms();
        for id in &missing_ids {
            db::mark_asset_missing(&workspace.conn, id, now)
                .map_err(|error| error.to_string())?;
        }
    }

    let snapshot = {
        let mut inner = state
            .inner
            .lock()
            .map_err(|_| "内部状态锁定失败。".to_string())?;
        if state.generation.load(Ordering::SeqCst) != token {
            return Err("WORKSPACE_CHANGED".to_string());
        }
        let workspace = inner
            .as_mut()
            .ok_or_else(|| "WORKSPACE_CHANGED".to_string())?;
        let finished = db::now_ms();
        db::set_meta(
            &workspace.conn,
            "last_scanned_at_ms",
            &finished.to_string(),
        )
        .map_err(|error| error.to_string())?;
        db::set_meta(&workspace.conn, "time_rules_version", "2")
            .map_err(|error| error.to_string())?;
        workspace.info.last_scanned_at_ms = Some(finished);
        let info = workspace.info.clone();
        build_snapshot(&workspace.conn, &workspace.path, &info)
            .map_err(|error| error.to_string())?
    };

    let _ = recents::touch_recent(
        &app,
        &snapshot.workspace,
        snapshot.assets.len() as i64,
    );
    emit_progress(
        &app,
        &ScanProgress {
            workspace_id,
            phase: "complete".to_string(),
            processed: total,
            total,
            current_name: None,
        },
    );
    Ok(snapshot)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fingerprint_ignores_file_name_and_detects_content_change() {
        let dir = std::env::temp_dir().join(format!("jingxu-fp-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let first = dir.join("a.mp4");
        let second = dir.join("b.mp4");
        std::fs::write(&first, vec![7u8; 300_000]).unwrap();
        std::fs::copy(&first, &second).unwrap();
        let a = quick_fingerprint(&first).unwrap();
        let b = quick_fingerprint(&second).unwrap();
        assert_eq!(a, b);
        let mut changed = vec![7u8; 300_000];
        changed[10] = 8;
        std::fs::write(&second, changed).unwrap();
        assert_ne!(a, quick_fingerprint(&second).unwrap());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn candidate_detection_covers_videos_photos_and_audio_case_insensitively() {
        assert_eq!(media::media_type_for_path(Path::new("clip.MP4")), Some("video"));
        assert_eq!(media::media_type_for_path(Path::new("clip.mov")), Some("video"));
        assert_eq!(media::media_type_for_path(Path::new("photo.JPG")), Some("photo"));
        assert_eq!(media::media_type_for_path(Path::new("photo.heic")), Some("photo"));
        assert_eq!(media::media_type_for_path(Path::new("voice.WAV")), Some("audio"));
        assert_eq!(media::media_type_for_path(Path::new("notes.txt")), None);
    }
}
