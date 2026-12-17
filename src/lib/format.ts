import type { AssetStatus, MediaType, TimeSource } from "../types";

const pad = (value: number) => String(value).padStart(2, "0");

export function formatDuration(durationMs: number | null): string {
  if (durationMs === null) return "时长未知";
  const totalSeconds = Math.max(0, Math.ceil(durationMs / 1000));
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  return `${minutes}:${pad(seconds)}`;
}

export function formatClockDuration(durationMs: number | null): string {
  if (durationMs === null) return "时长未知";
  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  if (totalSeconds < 60) return `${totalSeconds} 秒`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return seconds ? `${minutes} 分 ${seconds} 秒` : `${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  return `${hours} 小时 ${minutes % 60} 分`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
}

export function formatDateTime(ms: number | null): string {
  if (ms === null) return "时间未知";
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return "时间未知";
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function formatDateTimeSeconds(ms: number | null): string {
  if (ms === null) return "时间未知";
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return "时间未知";
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function formatShortDate(ms: number | null): string {
  if (ms === null) return "时间未知";
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return "时间未知";
  return `${pad(date.getMonth() + 1)}月${pad(date.getDate())}日 ${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}`;
}

export function formatWeekday(ms: number): string {
  return new Intl.DateTimeFormat("zh-CN", { weekday: "short" }).format(new Date(ms));
}

export function timeSourceLabel(source: TimeSource): string {
  switch (source) {
    case "embedded":
      return "视频拍摄时间";
    case "file_created":
      return "文件创建时间";
    case "file_modified":
      return "文件修改时间";
    default:
      return "时间未知";
  }
}

export function statusLabel(status: AssetStatus): string {
  switch (status) {
    case "missing":
      return "文件缺失";
    case "invalid":
      return "无法识别";
    default:
      return "可整理";
  }
}

export function mediaTypeLabel(type: MediaType): string {
  return type === "audio" ? "音频" : type === "photo" ? "照片" : "视频";
}

export function formatRelativeTime(ms: number, now = Date.now()): string {
  const difference = Math.max(0, now - ms);
  const minutes = Math.floor(difference / 60_000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} 天前`;
  return formatDateTime(ms).split(" ")[0];
}

export function codecLabel(codec: string | null): string {
  if (!codec) return "编码未知";
  const labels: Record<string, string> = {
    h264: "H.264",
    hevc: "HEVC",
    prores: "ProRes",
    av1: "AV1",
    vp9: "VP9",
    mpeg4: "MPEG-4",
  };
  return labels[codec.toLowerCase()] ?? codec.toUpperCase();
}

export function resolutionLabel(width: number | null, height: number | null): string {
  if (!width || !height) return "分辨率未知";
  return `${width} × ${height}`;
}

export function colorWithAlpha(hex: string, alpha: number): string {
  const normalized = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : "0D9488";
  const r = Number.parseInt(normalized.slice(0, 2), 16);
  const g = Number.parseInt(normalized.slice(2, 4), 16);
  const b = Number.parseInt(normalized.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function getErrorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return "发生了未预期的错误。";
}
