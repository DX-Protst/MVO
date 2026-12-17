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

fn creation_tag(tags: Option<&Value>) -> Option<String> {
    let object = tags?.as_object()?;
    for key in [
        "creation_time",
        "com.apple.quicktime.creationdate",
        "date_recorded",
        "date",
    ] {
        for (actual_key, value) in object {
            if actual_key.eq_ignore_ascii_case(key) {
                if let Some(text) = value.as_str() {
                    if parse_timestamp(text).is_some() {
                        return Some(text.to_string());
                    }
                }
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
    let duration_ms = if photo_mode {
        None
    } else {
        duration_secs
            .filter(|secs| secs.is_finite() && *secs > 0.0)
            .map(|secs| (secs * 1000.0).round() as i64)
            .filter(|ms| *ms > 0)
    };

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

/// Embedded capture time first, then filesystem creation time, then mtime.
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
    if let Some(time_ms) = created_ms {
        return Some(ResolvedTime {
            time_ms,
            raw: None,
            source: "file_created",
            offset_minutes: None,
            inferred: false,
        });
    }
    modified_ms.map(|time_ms| ResolvedTime {
        time_ms,
        raw: None,
        source: "file_modified",
        offset_minutes: None,
        inferred: false,
    })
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
    fn file_creation_wins_over_modified_time() {
        assert_eq!(
            resolve_time(None, Some(20), Some(30)).unwrap().source,
            "file_created"
        );
        assert_eq!(resolve_time(None, Some(20), Some(30)).unwrap().time_ms, 20);
    }

    #[test]
    fn modified_time_is_the_final_fallback() {
        assert_eq!(
            resolve_time(None, None, Some(30)).unwrap().source,
            "file_modified"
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
}
