import { describe, expect, it } from "vitest";

import type { Asset } from "../types";
import {
  clipRuler,
  buildTicks,
  chooseClipTickStep,
  clampScrollLeft,
  chooseTickStep,
  clampZoom,
  formatClipTime,
  formatTick,
  maxZoomForWidth,
  timelineDomain,
  timelineLanesHeight,
  timelineRowTop,
  visibleTimeRange,
  CLIP_TICK_MIN_WIDTH_PX,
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

describe("per-clip mini timeline", () => {
  it("formats clip-local elapsed time as m:ss, h:mm:ss and tenths", () => {
    expect(formatClipTime(0)).toBe("0:00");
    expect(formatClipTime(5_000)).toBe("0:05");
    expect(formatClipTime(83_400)).toBe("1:23");
    expect(formatClipTime(3_723_000)).toBe("1:02:03");
    expect(formatClipTime(-1)).toBe("0:00");
    // Sub-second labels are only used when the ruler's step is below 1 s.
    expect(formatClipTime(0, true)).toBe("0:00.0");
    expect(formatClipTime(5_200, true)).toBe("0:05.2");
    expect(formatClipTime(3_723_500, true)).toBe("1:02:03.5");
  });

  it("chooses a clip tick step that leaves room for the label", () => {
    // 500 ms/px: a label every >= 44 px → 30 s steps.
    const step = chooseClipTickStep(500);
    expect(step).toBe(30_000);
    expect(step / 500).toBeGreaterThanOrEqual(44);
    // 1 s is ~165 px (the zoom level in the bug report): 500 ms labels.
    expect(chooseClipTickStep(6.06)).toBe(500);
    // Deep zoom: 1 s is 2000 px → sub-second labels instead of one label per
    // 2000 px (which used to look like the ruler had vanished).
    expect(chooseClipTickStep(0.5)).toBe(100);
  });

  it("puts labels at exact clip-local times on the main timeline's scale", () => {
    // 60 s clip at 500 ms/px → 120 px wide, 30 s steps → major every 60 px.
    const ruler = clipRuler(60_000, 500)!;
    expect(ruler.majorStepPx).toBe(60);
    expect(ruler.minorStepPx).toBe(12); // 6 s minor ticks
    expect(ruler.labels.map((tick) => tick.text)).toEqual(["0:00", "0:30"]);
    expect(ruler.labels[1].x).toBeCloseTo(60, 9);
    for (const tick of ruler.labels) {
      expect(tick.x).toBeCloseTo(tick.offsetMs / 500, 9);
      expect(tick.text).toMatch(/^\d+:\d{2}$/);
    }
    // The 1:00 label would be clipped at the right edge: bar only, no text.
    expect(ruler.labels.every((tick) => tick.x <= 120 - 30)).toBe(true);
  });

  it("only labels the slice of the clip that is on screen", () => {
    // 600 s clip at 6 ms/px → 100,000 px wide, 500 ms steps (83.3 px).
    const msPerPixel = 6;
    const full = clipRuler(600_000, msPerPixel)!;
    expect(full.majorStepPx).toBeCloseTo(83.3333, 3);
    // ...but only labels near the visible window are emitted.
    const windowed = clipRuler(600_000, msPerPixel, 90_000, 91_400)!;
    expect(windowed.labels.length).toBeLessThan(24);
    expect(windowed.labels.every((tick) => tick.x >= 90_000 - 200)).toBe(true);
    expect(windowed.labels.every((tick) => tick.x <= 91_400 + 200)).toBe(true);

    // Regression: at deep zoom the tail of a long clip must still have labels
    // (the old per-tick builder stopped after 240 ticks from the clip start).
    const deep = clipRuler(600_000, 0.5, 1_180_000, 1_181_400)!;
    expect(deep.labels.length).toBeGreaterThan(3);
    expect(deep.labels.some((tick) => tick.offsetMs > 590_000)).toBe(true);
    expect(deep.labels[0].text).toMatch(/^\d+:\d{2}\.\d$/); // 0:59.0 style
  });

  it("hides the ruler on clips too narrow to read", () => {
    expect(clipRuler(60_000, 5_000)).toBeNull(); // 12 px wide
    expect(clipRuler(0, 500)).toBeNull();
    expect(clipRuler(60_000, 0)).toBeNull();
    // Just wide enough: 46 px.
    expect(clipRuler(CLIP_TICK_MIN_WIDTH_PX * 500, 500)).not.toBeNull();
  });

  it("lines up with an overlapping clip on the neighbouring lane", () => {
    // A: 16:00:00 for 120 s. B: 16:00:25 for 60 s.
    // On A's ruler B starts at 25 s → the 25 s position of A's own ruler.
    const msPerPixel = 500;
    const aWidth = 120_000 / msPerPixel;
    const ruler = clipRuler(120_000, msPerPixel)!;
    const overlapOffset = 25_000;
    const before = ruler.labels.filter((tick) => tick.offsetMs <= overlapOffset).at(-1)!;
    const after = ruler.labels.find((tick) => tick.offsetMs >= overlapOffset)!;
    expect(before.offsetMs).toBeLessThanOrEqual(overlapOffset);
    expect(after.offsetMs).toBeGreaterThanOrEqual(overlapOffset);
    // Same pixel scale as the main timeline: 25 s is 50 px into the clip.
    expect(overlapOffset / msPerPixel).toBe(50);
    expect(aWidth).toBe(240);
    expect(ruler.majorStepPx).toBe(60); // 30 s in px
  });
});
