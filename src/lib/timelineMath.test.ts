import { describe, expect, it } from "vitest";

import type { Asset } from "../types";
import {
  buildTicks,
  clampScrollLeft,
  chooseTickStep,
  clampZoom,
  formatTick,
  maxZoomForWidth,
  timelineDomain,
  timelineLanesHeight,
  timelineRowTop,
  visibleTimeRange,
} from "./timelineMath";

function asset(start: number | null, duration: number | null): Asset {
  return {
    id: `${start}:${duration}`,
    fingerprint: `fp-${start}:${duration}`,
    relativePath: "x.mp4",
    name: "x.mp4",
    folder: "",
    fileSize: 1,
    captureTimeMs: start,
    captureTimeRaw: null,
    timeSource: "embedded",
    timezoneInferred: false,
    timeOffsetMinutes: null,
    durationMs: duration,
    width: null,
    height: null,
    videoCodec: null,
    mediaType: "video",
    isFavorite: false,
    description: "",
    descriptionSource: "none",
    descriptionUpdatedAtMs: null,
    status: "ready",
    error: null,
    thumbnailAvailable: false,
    tagIds: [],
    laneIndex: 0,
    updatedAtMs: 1,
  };
}

describe("timeline domain and ticks", () => {
  it("builds a padded domain around all clips and ignores unknown values", () => {
    const domain = timelineDomain([
      asset(1_000_000, 60_000),
      asset(1_060_000, 120_000),
      asset(null, 60_000),
      asset(1_000_000, null),
    ]);
    expect(domain).not.toBeNull();
    expect(domain!.startMs).toBeLessThan(1_000_000);
    expect(domain!.endMs).toBeGreaterThan(1_180_000);
  });

  it("returns null when no clip has both start time and duration", () => {
    expect(timelineDomain([asset(null, 1000)])).toBeNull();
    expect(timelineDomain([asset(1000, 0)])).toBeNull();
    expect(timelineDomain([])).toBeNull();
  });

  it("keeps photo-only projects on the timeline as instant markers", () => {
    const domain = timelineDomain([
      { ...asset(5_000_000, null), mediaType: "photo" },
      { ...asset(5_000_000, null), mediaType: "photo", id: "photo-b" },
    ]);
    expect(domain).not.toBeNull();
    expect(domain!.startMs).toBeLessThan(5_000_000);
    expect(domain!.endMs).toBeGreaterThan(5_000_000);
  });

  it("chooses the smallest tick step that reaches the target spacing", () => {
    expect(chooseTickStep(1000, 112)).toBe(120_000);
    expect(chooseTickStep(100, 112)).toBe(15_000);
    expect(chooseTickStep(1_000_000_000, 112)).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it("generates ordered ticks inside the domain", () => {
    const domain = { startMs: Date.parse("2025-05-10T08:00:00Z"), endMs: Date.parse("2025-05-10T12:00:00Z") };
    const { stepMs, ticks } = buildTicks(domain, 4000);
    expect(ticks.length).toBeGreaterThan(3);
    expect(ticks[0].ms).toBeGreaterThanOrEqual(domain.startMs);
    expect(ticks.at(-1)!.ms).toBeLessThanOrEqual(domain.endMs);
    for (let index = 1; index < ticks.length; index += 1) {
      expect(ticks[index].ms - ticks[index - 1].ms).toBe(stepMs);
    }
    for (const tick of ticks) {
      expect(tick.dateLabel).toMatch(/^\d{4}年\d{2}月\d{2}日$/);
      expect(tick.timeLabel).toMatch(/^\d{2}:\d{2}:\d{2}$/);
    }
  });

  it("always includes the full year, month, day and second in tick labels", () => {
    const time = new Date(2025, 4, 10, 8, 5, 9).getTime();
    const labels = formatTick(time);
    expect(labels.dateLabel).toBe("2025年05月10日");
    expect(labels.timeLabel).toBe("08:05:09");
    expect(labels.label).toBe("2025年05月10日 08:05:09");
  });

  it("clamps zoom and computes lane geometry", () => {
    expect(clampZoom(0.1)).toBe(1);
    expect(clampZoom(4.2)).toBe(4.2);
    expect(clampZoom(9999)).toBe(256);
    expect(clampZoom(20000, 12000)).toBe(12000);
    expect(maxZoomForWidth(1440)).toBeGreaterThan(1000);
    expect(maxZoomForWidth(0)).toBeGreaterThan(1);
    expect(timelineLanesHeight(0)).toBe(0);
    expect(timelineLanesHeight(3)).toBe(3 * 38 + 2 * 6);
    expect(timelineRowTop(2)).toBe(88);
  });

  it("maps the visible scroll window to an exact calendar time range", () => {
    const domain = { startMs: 1_000, endMs: 11_000 };
    expect(visibleTimeRange(domain, 0, 5_000, 2)).toEqual({
      startMs: 1_000,
      endMs: 11_000,
    });
    expect(visibleTimeRange(domain, 750, 1_250, 2)).toEqual({
      startMs: 2_500,
      endMs: 5_000,
    });
    expect(visibleTimeRange(domain, 99_999, 5_000, 2)).toEqual({
      startMs: 11_000,
      endMs: 11_000,
    });
  });

  it("clamps horizontal drag positions to the available timeline range", () => {
    expect(clampScrollLeft(-50, 900)).toBe(0);
    expect(clampScrollLeft(320, 900)).toBe(320);
    expect(clampScrollLeft(1200, 900)).toBe(900);
    expect(clampScrollLeft(10, -20)).toBe(0);
  });
});
