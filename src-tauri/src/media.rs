use std::fs::File;
use std::io::BufReader;
use std::path::Path;

use chrono::{DateTime, Datelike, Local, NaiveDateTime, TimeZone};
use serde_json::Value;
use tauri::AppHandle;
use tauri_plugin_shell::ShellExt;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct EmbeddedTime {
    pub time_ms: i64,
    pub raw: String,
    pub offset_minutes: Option<i32>,
    pub inferred: bool,
}

#[derive(Debug, Clone)]
pub struct ProbeInfo {
    pub duration_ms: Option<i64>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub video_codec: Option<String>,
    pub embedded_time: Option<EmbeddedTime>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResolvedTime {
    pub time_ms: i64,
    pub raw: Option<String>,
    pub source: &'static str,
    pub offset_minutes: Option<i32>,
    pub inferred: bool,
}

fn parse_epoch(raw: &str) -> Option<(i64, DateTime<Local>)> {
    let trimmed = raw.trim();
    if !trimmed.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let (time_ms, _) = match trimmed.len() {
        10 => (trimmed.parse::<i64>().ok()?.checked_mul(1000)?, 10),
        13 => (trimmed.parse::<i64>().ok()?, 13),
        _ => return None,
    };
    let utc = DateTime::from_timestamp_millis(time_ms)?;
    let date = utc.with_timezone(&Local);
    if !(1970..=2100).contains(&date.year()) {
        return None;
    }
    Some((time_ms, date))
}

/// Parse the timestamp variants cameras commonly write. A timestamp with an
/// explicit UTC offset is treated as an absolute instant. A naive timestamp is
/// interpreted once in the computer's local time zone and flagged as inferred.
pub fn parse_timestamp(raw: &str) -> Option<EmbeddedTime> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if let Some((time_ms, date)) = parse_epoch(trimmed) {
        return Some(EmbeddedTime {
            time_ms,
            raw: trimmed.to_string(),
            offset_minutes: Some(date.offset().local_minus_utc() / 60),
            inferred: false,
        });
    }

    if let Ok(date) = DateTime::parse_from_rfc3339(trimmed) {
        if (1970..=2100).contains(&date.year()) {
            return Some(EmbeddedTime {
                time_ms: date.timestamp_millis(),
                raw: trimmed.to_string(),
                offset_minutes: Some(date.offset().local_minus_utc() / 60),
                inferred: false,
            });
        }
    }

    for format in [
        "%Y-%m-%dT%H:%M:%S%.f%z",
        "%Y-%m-%d %H:%M:%S%.f%z",
        "%Y:%m:%d %H:%M:%S%z",
        "%Y-%m-%dT%H:%M:%S%z",
    ] {
        if let Ok(date) = DateTime::parse_from_str(trimmed, format) {
            if (1970..=2100).contains(&date.year()) {
                return Some(EmbeddedTime {
                    time_ms: date.timestamp_millis(),
                    raw: trimmed.to_string(),
                    offset_minutes: Some(date.offset().local_minus_utc() / 60),
                    inferred: false,
                });
            }
        }
    }

    for format in [
        "%Y-%m-%dT%H:%M:%S%.f",
        "%Y-%m-%d %H:%M:%S%.f",
        "%Y:%m:%d %H:%M:%S",
        "%Y-%m-%d %H:%M",
        "%Y-%m-%dT%H:%M",
    ] {
        if let Ok(naive) = NaiveDateTime::parse_from_str(trimmed, format) {
            if !(1970..=2100).contains(&naive.year()) {
                continue;
            }
            if let Some(date) = Local.from_local_datetime(&naive).earliest() {
                return Some(EmbeddedTime {
                    time_ms: date.timestamp_millis(),
                    raw: trimmed.to_string(),
                    offset_minutes: Some(date.offset().local_minus_utc() / 60),
                    inferred: true,
                });
            }
        }
    }

    None
}

fn number_as_f64(value: Option<&Value>) -> Option<f64> {
    match value {
        Some(Value::String(text)) => text.parse::<f64>().ok(),
        Some(Value::Number(number)) => number.as_f64(),
        _ => None,
    }
}

/// Case-insensitive lookup of a text tag in a JSON object.
fn tag_text<'a>(tags: Option<&'a Value>, key: &str) -> Option<&'a str> {
    let object = tags?.as_object()?;
    object
        .iter()
        .find(|(actual, _)| actual.eq_ignore_ascii_case(key))
        .and_then(|(_, value)| value.as_str())
}

/// Parse the textual duration ffmpeg writes into container tags, e.g.
/// `tags.DURATION = "00:01:23.456000000"`. WebM files produced by browser
/// MediaRecorder (and some MKV files) carry no numeric duration at all, only
/// this tag; without it ffprobe reports no duration and the clip either drops
/// off the timeline or gets a wrong width.
pub fn parse_hms_duration(text: &str) -> Option<i64> {
    let trimmed = text.trim();
    let mut parts = trimmed.split(':');
    let (hour, minute, second) = match (parts.next(), parts.next(), parts.next(), parts.next()) {
        (Some(hour), Some(minute), Some(second), None) => (hour, minute, second),
        _ => return None,
    };
    let hours: i64 = hour.trim().parse().ok()?;
    let minutes: i64 = minute.trim().parse().ok()?;
    let seconds: f64 = second.trim().parse().ok()?;
    if hours < 0 || !(0..60).contains(&minutes) || !seconds.is_finite() || seconds < 0.0 {
        return None;
    }
    let total = hours as f64 * 3600.0 + minutes as f64 * 60.0 + seconds;
    if !total.is_finite() || total <= 0.0 {
        return None;
    }
    Some((total * 1000.0).round() as i64)
}

fn creation_tag(tags: Option<&Value>) -> Option<String> {
    for key in [
        "creation_time",
        "com.apple.quicktime.creationdate",
        "date_recorded",
        "date",
    ] {
        if let Some(text) = tag_text(tags, key) {
            if parse_timestamp(text).is_some() {
                return Some(text.to_string());
            }
        }
    }
    None
}

/// Parse the JSON emitted by the bundled ffprobe. Keeping this pure makes the
/// metadata unit tests independent of the sidecar binary.
pub fn parse_ffprobe_json(value: &Value, media_type: &str) -> Result<ProbeInfo, String> {
    let streams = value
        .get("streams")
        .and_then(Value::as_array)
        .ok_or_else(|| "视频文件没有可用的轨道信息".to_string())?;

    let audio_mode = media_type == "audio";
    let photo_mode = media_type == "photo";
    let primary_stream = if audio_mode {
        streams
            .iter()
            .find(|stream| stream.get("codec_type").and_then(Value::as_str) == Some("audio"))
    } else {
        streams.iter().find(|stream| {
            stream.get("codec_type").and_then(Value::as_str) == Some("video")
                && stream
                    .pointer("/disposition/attached_pic")
                    .and_then(Value::as_i64)
                    .unwrap_or(0)
                    == 0
        })
    };
    let Some(primary) = primary_stream else {
        return Err(match media_type {
            "audio" => "没有找到可读取的音频轨道。".to_string(),
            "photo" => "没有找到可读取的图片内容。".to_string(),
            _ => "没有找到可整理的视频轨道。".to_string(),
        });
    };

    let format = value.get("format");
    let mut duration_secs = number_as_f64(format.and_then(|f| f.get("duration")));
    if duration_secs.map(|v| !v.is_finite() || v <= 0.0).unwrap_or(true) {
        duration_secs = number_as_f64(primary.get("duration"));
    }
    let mut duration_ms = duration_secs
        .filter(|secs| secs.is_finite() && *secs > 0.0)
        .map(|secs| (secs * 1000.0).round() as i64)
        .filter(|ms| *ms > 0);
    if duration_ms.is_none() {
        // Last resort: the textual DURATION tag ("HH:MM:SS.fffffffff") that
        // ffmpeg writes into containers whose numeric duration is missing —
        // e.g. WebM produced by a browser MediaRecorder, some MKV files.
        duration_ms = tag_text(format.and_then(|f| f.get("tags")), "duration")
            .and_then(parse_hms_duration)
            .or_else(|| {
                tag_text(primary.get("tags"), "duration").and_then(parse_hms_duration)
            });
    }
    if photo_mode {
        duration_ms = None;
    }

    let raw_time = creation_tag(format.and_then(|f| f.get("tags"))).or_else(|| {
        streams.iter().find_map(|stream| {
            let kind = stream.get("codec_type").and_then(Value::as_str);
            if (audio_mode && kind == Some("audio"))
                || (!audio_mode && kind == Some("video"))
            {
                creation_tag(stream.get("tags"))
            } else {
                None
            }
        })
    });
    let embedded_time = raw_time.as_deref().and_then(parse_timestamp);

    Ok(ProbeInfo {
        duration_ms,
        width: if audio_mode {
            None
        } else {
            primary
                .get("width")
                .and_then(Value::as_u64)
                .and_then(|n| u32::try_from(n).ok())
        },
        height: if audio_mode {
            None
        } else {
            primary
                .get("height")
                .and_then(Value::as_u64)
                .and_then(|n| u32::try_from(n).ok())
        },
        video_codec: primary
            .get("codec_name")
            .and_then(Value::as_str)
            .map(str::to_string),
        embedded_time,
    })
}

/// Photos usually carry their capture moment in EXIF tags rather than in the
/// container-level creation_time that ffprobe prints for videos.
pub fn read_exif_time(path: &Path) -> Option<EmbeddedTime> {
    let file = File::open(path).ok()?;
    let mut reader = BufReader::new(file);
    let exif = exif::Reader::new().read_from_container(&mut reader).ok()?;
    for tag in [
        exif::Tag::DateTimeOriginal,
        exif::Tag::DateTimeDigitized,
        exif::Tag::DateTime,
    ] {
        if let Some(field) = exif.get_field(tag, exif::In::PRIMARY) {
            if let exif::Value::Ascii(values) = &field.value {
                if let Some(bytes) = values.first() {
                    if let Ok(text) = std::str::from_utf8(bytes) {
                        let text = text
                            .trim_matches(|character: char| {
                                character == '\0' || character.is_whitespace()
                            });
                        if let Some(parsed) = parse_timestamp(text) {
                            return Some(parsed);
                        }
                    }
                }
            }
        }
    }
    None
}

/// Embedded capture time first, then the file's modification time, then its
/// creation time.
///
/// Creation time is the least trustworthy fallback for media: copying a clip
/// to another drive (or downloading it) stamps the new file's *creation* time
/// with "now", while the modification time is usually preserved — reading the
/// creation time puts an old recording at the copy date and throws the clip
/// years away from its neighbours on the timeline.
pub fn resolve_time(
    embedded: Option<EmbeddedTime>,
    created_ms: Option<i64>,
    modified_ms: Option<i64>,
) -> Option<ResolvedTime> {
    if let Some(time) = embedded {
        return Some(ResolvedTime {
            time_ms: time.time_ms,
            raw: Some(time.raw),
            source: "embedded",
            offset_minutes: time.offset_minutes,
            inferred: time.inferred,
        });
    }
    if let Some(time_ms) = modified_ms {
        return Some(ResolvedTime {
            time_ms,
            raw: None,
            source: "file_modified",
            offset_minutes: None,
            inferred: false,
        });
    }
    created_ms.map(|time_ms| ResolvedTime {
        time_ms,
        raw: None,
        source: "file_created",
        offset_minutes: None,
        inferred: false,
    })
}

/// Some recorders — common on Android phones — write the camera's *local* wall
/// clock into the UTC `creation_time` field: 16:32 local (UTC+8) is stored as
/// `2025-06-01T16:32:00.000000Z`. Read literally that is an instant eight
/// hours away from the photos taken at the same moment, so the video lands
/// far from its neighbours on the timeline.
///
/// When a timestamp carries a zero UTC offset AND re-reading the same wall
/// clock in the local zone lands much closer to the file's own modification
/// time, treat it as local time and flag the zone as inferred. Anything less
/// clear-cut (no reference time, both readings plausible, an explicit non-zero
/// offset) is left exactly as parsed.
pub fn correct_local_wall_clock(time: EmbeddedTime, file_ref_ms: Option<i64>) -> EmbeddedTime {
    if time.inferred || time.offset_minutes != Some(0) {
        return time;
    }
    let Some(reference) = file_ref_ms else {
        return time;
    };
    let Some(utc) = DateTime::from_timestamp_millis(time.time_ms) else {
        return time;
    };
    let Some(local) = Local.from_local_datetime(&utc.naive_utc()).earliest() else {
        return time;
    };
    let local_ms = local.timestamp_millis();
    if local_ms == time.time_ms {
        return time; // the machine's zone is UTC: nothing to reinterpret
    }
    let as_utc_diff = (time.time_ms - reference).abs();
    let as_local_diff = (local_ms - reference).abs();
    // Literal UTC reading is implausible (more than an hour off the file's own
    // timestamp) while the local reading is plausible (within an hour).
    if as_utc_diff > 3_600_000 && as_local_diff < 3_600_000 && as_local_diff < as_utc_diff {
        return EmbeddedTime {
            time_ms: local_ms,
            raw: time.raw,
            offset_minutes: Some(local.offset().local_minus_utc() / 60),
            inferred: true,
        };
    }
    time
}

fn compact_error(stderr: &[u8]) -> String {
    let message = String::from_utf8_lossy(stderr).trim().replace(['\r', '\n'], " ");
    let message: String = message.chars().take(320).collect();
    if message.is_empty() {
        "媒体工具返回了错误。".to_string()
    } else {
        message
    }
}

pub fn media_type_for_path(path: &Path) -> Option<&'static str> {
    let extension = path
        .extension()
        .and_then(|extension| extension.to_str())?
        .to_ascii_lowercase();
    match extension.as_str() {
        "mp3" | "wav" | "flac" | "m4a" | "aac" | "ogg" | "oga" | "opus" | "wma"
        | "aiff" | "aif" | "amr" | "ac3" | "mka" => Some("audio"),
        "jpg" | "jpeg" | "png" | "webp" | "gif" | "bmp" | "tif" | "tiff" | "heic"
        | "heif" | "avif" | "jxl" | "dng" | "cr2" | "cr3" | "nef" | "arw" | "raf"
        | "rw2" | "orf" | "pef" | "srw" => Some("photo"),
        "mp4" | "mov" | "m4v" | "mkv" | "avi" | "webm" | "mts" | "m2ts" | "3gp"
        | "3g2" | "ts" | "mpg" | "mpeg" | "wmv" | "flv" | "ogv" => Some("video"),
        _ => None,
    }
}

pub async fn probe_video(app: &AppHandle, path: &Path) -> Result<ProbeInfo, String> {
    let command = app
        .shell()
        .sidecar("ffprobe")
        .map_err(|error| format!("无法启动视频探测工具：{error}"))?;
    let output = command
        .args([
            "-v",
            "error",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            &path.to_string_lossy(),
        ])
        .output()
        .await
        .map_err(|error| format!("视频探测工具运行失败：{error}"))?;

    if !output.status.success() {
        return Err(compact_error(&output.stderr));
    }
    let value: Value = serde_json::from_slice(&output.stdout)
        .map_err(|error| format!("无法解析视频元数据：{error}"))?;
    let media_type = media_type_for_path(path).unwrap_or("video");
    parse_ffprobe_json(&value, media_type)
}

async fn run_ffmpeg_frame(
    app: &AppHandle,
    input: &Path,
    output: &Path,
    seek_secs: f64,
) -> Result<(), String> {
    let seek = format!("{seek_secs:.3}");
    let command = app
        .shell()
        .sidecar("ffmpeg")
        .map_err(|error| format!("无法启动缩略图工具：{error}"))?;
    let input_text = input.to_string_lossy().to_string();
    let output_text = output.to_string_lossy().to_string();
    let mut arguments = vec![
        "-hide_banner".to_string(),
        "-loglevel".to_string(),
        "error".to_string(),
    ];
    if seek_secs > 0.0001 {
        arguments.push("-ss".to_string());
        arguments.push(seek);
    }
    arguments.extend([
        "-i".to_string(),
        input_text,
        "-frames:v".to_string(),
        "1".to_string(),
        "-vf".to_string(),
        "scale=480:-2:force_original_aspect_ratio=decrease".to_string(),
        "-q:v".to_string(),
        "4".to_string(),
        "-an".to_string(),
        "-y".to_string(),
        output_text,
    ]);
    let result = command
        .args(arguments)
        .output()
        .await
        .map_err(|error| format!("缩略图工具运行失败：{error}"))?;
    if result.status.success() && output.is_file() {
        Ok(())
    } else {
        Err(compact_error(&result.stderr))
    }
}

pub async fn generate_thumbnail(
    app: &AppHandle,
    input: &Path,
    output: &Path,
    duration_ms: Option<i64>,
) -> Result<(), String> {
    if let Some(parent) = output.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|error| format!("无法创建缩略图缓存目录：{error}"))?;
    }
    let _ = std::fs::remove_file(output);
    let seconds = duration_ms.unwrap_or(0).max(0) as f64 / 1000.0;
    let seek = (seconds * 0.1).min(1.0);
    if let Err(first_error) = run_ffmpeg_frame(app, input, output, seek).await {
        let _ = std::fs::remove_file(output);
        return run_ffmpeg_frame(app, input, output, 0.0)
            .await
            .map_err(|_| first_error);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn explicit_offsets_are_absolute_and_not_inferred() {
        let time = parse_timestamp("2024-05-10T16:32:17+08:00").unwrap();
        assert_eq!(time.time_ms, 1_715_329_937_000);
        assert_eq!(time.offset_minutes, Some(480));
        assert!(!time.inferred);
    }

    #[test]
    fn apple_offset_without_colon_is_supported() {
        let time = parse_timestamp("2024-05-10T16:32:17+0800").unwrap();
        assert_eq!(time.offset_minutes, Some(480));
        assert!(!time.inferred);
        assert_eq!(time.time_ms, 1_715_329_937_000);
    }

    #[test]
    fn naive_timestamp_is_flagged_as_inferred() {
        let time = parse_timestamp("2024-05-10 16:32:17").unwrap();
        assert!(time.inferred);
        assert!(time.offset_minutes.is_some());
    }

    #[test]
    fn epoch_seconds_and_milliseconds_are_supported() {
        assert_eq!(parse_timestamp("1715329937").unwrap().time_ms, 1_715_329_937_000);
        assert_eq!(parse_timestamp("1715329937000").unwrap().time_ms, 1_715_329_937_000);
    }

    #[test]
    fn zero_and_placeholder_dates_are_rejected() {
        assert!(parse_timestamp("0000-00-00 00:00:00").is_none());
        assert!(parse_timestamp("1904-01-01T00:00:00Z").is_none());
        assert!(parse_timestamp("").is_none());
        assert!(parse_timestamp("not a date").is_none());
    }

    #[test]
    fn embedded_time_wins_over_file_times() {
        let embedded = parse_timestamp("2024-05-10T16:32:17+08:00").unwrap();
        let resolved = resolve_time(Some(embedded), Some(1), Some(2)).unwrap();
        assert_eq!(resolved.source, "embedded");
        assert_eq!(resolved.time_ms, 1_715_329_937_000);
    }

    #[test]
    fn file_modification_wins_over_creation_time() {
        let resolved = resolve_time(None, Some(20), Some(30)).unwrap();
        assert_eq!(resolved.source, "file_modified");
        assert_eq!(resolved.time_ms, 30);
    }

    #[test]
    fn creation_time_is_the_final_fallback() {
        assert_eq!(
            resolve_time(None, Some(20), None).unwrap().source,
            "file_created"
        );
        assert!(resolve_time(None, None, None).is_none());
    }

    #[test]
    fn ffprobe_json_extracts_video_information() {
        let value = json!({
            "streams": [
                {"codec_type": "audio", "duration": "999"},
                {
                    "codec_type": "video",
                    "codec_name": "hevc",
                    "width": 3840,
                    "height": 2160,
                    "duration": "12.5",
                    "disposition": {"attached_pic": 0},
                    "tags": {"creation_time": "2024-05-10T16:32:17+08:00"}
                }
            ],
            "format": {
                "duration": "13.125",
                "tags": {"com.apple.quicktime.creationdate": "2024-05-10T16:32:17+08:00"}
            }
        });
        let info = parse_ffprobe_json(&value, "video").unwrap();
        assert_eq!(info.duration_ms, Some(13_125));
        assert_eq!(info.width, Some(3840));
        assert_eq!(info.height, Some(2160));
        assert_eq!(info.video_codec.as_deref(), Some("hevc"));
        assert!(info.embedded_time.is_some());
    }

    #[test]
    fn audio_only_and_cover_art_are_rejected() {
        let audio = json!({
            "streams": [{"codec_type": "audio"}],
            "format": {"duration": "12"}
        });
        assert!(parse_ffprobe_json(&audio, "video").is_err());
        let cover = json!({
            "streams": [{
                "codec_type": "video",
                "disposition": {"attached_pic": 1},
                "width": 500,
                "height": 500
            }],
            "format": {"duration": "12"}
        });
        assert!(parse_ffprobe_json(&cover, "video").is_err());
    }

    #[test]
    fn missing_duration_does_not_fabricate_a_value() {
        let value = json!({
            "streams": [{"codec_type": "video", "width": 1920, "height": 1080}],
            "format": {}
        });
        let info = parse_ffprobe_json(&value, "video").unwrap();
        assert_eq!(info.duration_ms, None);
        assert_eq!(info.width, Some(1920));
    }

    #[test]
    fn audio_streams_are_read_without_a_video_stream() {
        let value = json!({
            "streams": [{"codec_type": "audio", "codec_name": "mp3", "duration": "12.5"}],
            "format": {"duration": "12.5", "tags": {"creation_time": "2024-05-10T16:32:17+08:00"}}
        });
        let info = parse_ffprobe_json(&value, "audio").unwrap();
        assert_eq!(info.duration_ms, Some(12_500));
        assert_eq!(info.width, None);
        assert_eq!(info.height, None);
        assert_eq!(info.video_codec.as_deref(), Some("mp3"));
        assert!(info.embedded_time.is_some());
        assert!(media_type_for_path(Path::new("song.FLAC")).is_some());
        assert_eq!(media_type_for_path(Path::new("song.FLAC")), Some("audio"));
    }

    #[test]
    fn photos_are_read_as_instant_media_with_dimensions() {
        let value = json!({
            "streams": [{"codec_type": "video", "codec_name": "mjpeg", "width": 4032, "height": 3024}],
            "format": {"format_name": "image2", "duration": "0.04"}
        });
        let info = parse_ffprobe_json(&value, "photo").unwrap();
        assert_eq!(info.duration_ms, None);
        assert_eq!(info.width, Some(4032));
        assert_eq!(info.height, Some(3024));
        assert_eq!(info.video_codec.as_deref(), Some("mjpeg"));
    }

    #[test]
    fn media_types_are_classified_from_common_extensions() {
        for path in ["a.jpg", "b.JPEG", "c.png", "d.webp", "e.heic", "f.tiff", "g.avif"] {
            assert_eq!(media_type_for_path(Path::new(path)), Some("photo"), "{path}");
        }
        for path in ["a.mp3", "b.WAV", "c.flac", "d.m4a", "e.aiff", "f.opus"] {
            assert_eq!(media_type_for_path(Path::new(path)), Some("audio"), "{path}");
        }
        for path in ["a.mp4", "b.MOV", "c.mkv"] {
            assert_eq!(media_type_for_path(Path::new(path)), Some("video"), "{path}");
        }
        assert_eq!(media_type_for_path(Path::new("notes.txt")), None);
    }

    #[test]
    fn duration_tag_is_used_when_numeric_duration_is_missing() {
        assert_eq!(parse_hms_duration("00:01:23.456000000"), Some(83_456));
        assert_eq!(parse_hms_duration("00:00:12"), Some(12_000));
        assert_eq!(parse_hms_duration("1:02:03.5"), Some(3_723_500));
        assert_eq!(parse_hms_duration(""), None);
        assert_eq!(parse_hms_duration("12.5"), None);
        assert_eq!(parse_hms_duration("00:75:00"), None);
        assert_eq!(parse_hms_duration("00:00:00"), None);

        // MediaRecorder WebM: ffprobe reports no numeric duration, only DURATION tags.
        let value = json!({
            "streams": [{
                "codec_type": "video",
                "codec_name": "vp9",
                "width": 1280,
                "height": 720,
                "tags": {"DURATION": "00:00:42.250000000"}
            }],
            "format": {"format_name": "matroska,webm", "tags": {"DURATION": "00:00:42.250000000"}}
        });
        let info = parse_ffprobe_json(&value, "video").unwrap();
        assert_eq!(info.duration_ms, Some(42_250));

        // Numeric durations still win over the tag.
        let numeric = json!({
            "streams": [{"codec_type": "video", "duration": "42.0", "tags": {"DURATION": "00:00:99.000000000"}}],
            "format": {"duration": "42.5"}
        });
        assert_eq!(parse_ffprobe_json(&numeric, "video").unwrap().duration_ms, Some(42_500));
    }

    #[test]
    fn local_wall_clock_mislabeled_as_utc_is_corrected() {
        // A phone in UTC+8 records 16:32:17 local and writes it as "...Z".
        let local = Local.with_ymd_and_hms(2025, 6, 1, 16, 32, 17).unwrap();
        let raw = local.naive_local().format("%Y-%m-%dT%H:%M:%S%.fZ").to_string();
        let embedded = parse_timestamp(&raw).unwrap();
        let file_time = local.timestamp_millis();
        let fixed = correct_local_wall_clock(embedded.clone(), Some(file_time));
        if local.offset().local_minus_utc() == 0 {
            // UTC machine: nothing to reinterpret, timestamp is already exact.
            assert_eq!(fixed.time_ms, embedded.time_ms);
            return;
        }
        assert_eq!(fixed.time_ms, file_time);
        assert!(fixed.inferred);
        assert_eq!(fixed.offset_minutes, Some(local.offset().local_minus_utc() / 60));

        // An explicit non-zero offset is already an absolute instant: untouched.
        let explicit = parse_timestamp("2025-06-01T08:32:17+08:00").unwrap();
        let kept = correct_local_wall_clock(explicit.clone(), Some(file_time));
        assert_eq!(kept.time_ms, explicit.time_ms);
        assert!(!kept.inferred);

        // Without a file reference the literal reading is kept as parsed.
        assert_eq!(correct_local_wall_clock(embedded.clone(), None).time_ms, embedded.time_ms);
    }
}
