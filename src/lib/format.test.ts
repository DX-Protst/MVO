import { describe, expect, it } from "vitest";

import {
  formatClockDuration,
  formatDuration,
  formatDateTimeSeconds,
  formatFileSize,
  statusLabel,
  timeSourceLabel,
} from "./format";

describe("format helpers", () => {
  it("formats video durations as clock labels", () => {
    expect(formatDuration(null)).toBe("时长未知");
    expect(formatDuration(8_200)).toBe("0:09");
    expect(formatDuration(61_000)).toBe("1:01");
    expect(formatDuration(3_661_000)).toBe("1:01:01");
  });

  it("formats long durations with units for summaries", () => {
    expect(formatClockDuration(8_200)).toBe("8 秒");
    expect(formatClockDuration(125_000)).toBe("2 分 5 秒");
    expect(formatClockDuration(3_661_000)).toBe("1 小时 1 分");
  });

  it("formats binary file sizes", () => {
    expect(formatFileSize(1024)).toBe("1.0 KB");
    expect(formatFileSize(1_500_000)).toBe("1.4 MB");
    expect(formatFileSize(2 * 1024 ** 3)).toBe("2.0 GB");
  });

  it("labels all time sources and asset states", () => {
    expect(timeSourceLabel("embedded")).toBe("视频拍摄时间");
    expect(timeSourceLabel("file_created")).toBe("文件创建时间");
    expect(timeSourceLabel("file_modified")).toBe("文件修改时间");
    expect(timeSourceLabel("unknown")).toBe("时间未知");
    expect(statusLabel("missing")).toBe("文件缺失");
    expect(statusLabel("invalid")).toBe("无法识别");
    expect(statusLabel("ready")).toBe("可整理");
  });

  it("formats exact timeline timestamps with year and seconds", () => {
    expect(formatDateTimeSeconds(new Date(2025, 4, 10, 8, 5, 9).getTime())).toBe(
      "2025/05/10 08:05:09",
    );
    expect(formatDateTimeSeconds(null)).toBe("时间未知");
  });
});
