import type { Asset } from "../types";

export const TIMELINE_EDGE_PADDING_PX = 28;
export const TIMELINE_LABEL_WIDTH = 66;
export const TIMELINE_ROW_HEIGHT = 38;
export const TIMELINE_ROW_GAP = 6;
// Chromium-based WebViews cap an element's layout width. Staying below this
// limit lets the native scrollbar cover deep zoom levels without an enormous
// DOM; the timeline still renders only the visible clips.
export const MAX_TIMELINE_CONTENT_WIDTH = 16_000_000;
export const MAX_TIMELINE_ZOOM = 32_768;

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const TICK_STEPS = [
  SECOND,
  2 * SECOND,
  5 * SECOND,
  10 * SECOND,
  15 * SECOND,
  30 * SECOND,
  MINUTE,
  2 * MINUTE,
  5 * MINUTE,
  10 * MINUTE,
  15 * MINUTE,
  30 * MINUTE,
  HOUR,
  2 * HOUR,
  3 * HOUR,
  6 * HOUR,
  12 * HOUR,
  DAY,
  2 * DAY,
  7 * DAY,
  14 * DAY,
  30 * DAY,
];

export interface TimelineDomain {
  startMs: number;
  endMs: number;
}

export function timelineDomain(assets: Asset[]): TimelineDomain | null {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const asset of assets) {
    if (asset.captureTimeMs === null) continue;
    const isPhoto = asset.mediaType === "photo";
    if (!isPhoto && (asset.durationMs === null || asset.durationMs <= 0)) continue;
    min = Math.min(min, asset.captureTimeMs);
    max = Math.max(max, asset.captureTimeMs + (isPhoto ? 0 : (asset.durationMs as number)));
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  const span = max - min;
  const padding = Math.max(span * 0.045, 20 * SECOND);
  return { startMs: min - padding, endMs: max + padding };
}

export function chooseTickStep(msPerPixel: number, targetPixels = 112): number {
  // msPerPixel is the inverse of pixels-per-millisecond.
  for (const step of TICK_STEPS) {
    if (step / msPerPixel >= targetPixels) return step;
  }
  return TICK_STEPS[TICK_STEPS.length - 1];
}

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * Axis labels are deliberately locale-appropriate and unambiguous: the date
 * line always includes the full year, month and day, and the time line always
 * includes seconds, independent of zoom level.
 */
export function formatTick(ms: number): TimelineTickLabels {
  const date = new Date(ms);
  const dateLabel = `${date.getFullYear()}年${pad(date.getMonth() + 1)}月${pad(
    date.getDate(),
  )}日`;
  const timeLabel = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(
    date.getSeconds(),
  )}`;
  return {
    dateLabel,
    timeLabel,
    label: `${dateLabel} ${timeLabel}`,
  };
}

export interface TimelineTickLabels {
  dateLabel: string;
  timeLabel: string;
  label: string;
}

export interface TimelineTick extends TimelineTickLabels {
  ms: number;
  offsetMs: number;
}

export function buildTicks(
  domain: TimelineDomain,
  msPerPixel: number,
  targetPixels = 112,
): { stepMs: number; ticks: TimelineTick[] } {
  const stepMs = chooseTickStep(msPerPixel, targetPixels);
  const first = Math.ceil(domain.startMs / stepMs) * stepMs;
  const ticks: TimelineTick[] = [];
  // The pixel geometry limits the number of ticks. Keep a hard cap as a final
  // guard against unusual future step changes.
  for (let ms = first; ms <= domain.endMs && ticks.length < 200; ms += stepMs) {
    const labels = formatTick(ms);
    ticks.push({
      ms,
      offsetMs: ms - domain.startMs,
      ...labels,
    });
  }
  return { stepMs, ticks };
}

export function clampZoom(value: number, maximum = 256): number {
  return Math.min(Math.max(1, maximum), Math.max(1, value));
}

export function maxZoomForWidth(viewWidth: number): number {
  const usable = Math.max(
    120,
    viewWidth - TIMELINE_LABEL_WIDTH - TIMELINE_EDGE_PADDING_PX * 2,
  );
  const fitsLayout = 1 + Math.max(0, MAX_TIMELINE_CONTENT_WIDTH - viewWidth) / usable;
  return Math.min(MAX_TIMELINE_ZOOM, Math.max(1, fitsLayout));
}

export function fitMsPerPixel(contentWidth: number, spanMs: number): number {
  const usable = Math.max(120, contentWidth - TIMELINE_EDGE_PADDING_PX * 2);
  return spanMs / usable;
}

/**
 * Time range represented by the visible, non-label portion of the timeline.
 * `scrollLeftPx` includes the native scrollbar offset; the first pixel after
 * the inner edge padding maps to `domain.startMs` at the fit-all zoom level.
 */
export function visibleTimeRange(
  domain: TimelineDomain,
  scrollLeftPx: number,
  visibleWidthPx: number,
  msPerPixel: number,
): TimelineDomain {
  const visibleStart = domain.startMs + scrollLeftPx * msPerPixel;
  const visibleEnd = visibleStart + visibleWidthPx * msPerPixel;
  return {
    startMs: Math.max(domain.startMs, Math.min(domain.endMs, visibleStart)),
    endMs: Math.max(domain.startMs, Math.min(domain.endMs, visibleEnd)),
  };
}

export function clampScrollLeft(value: number, maximum: number): number {
  return Math.min(Math.max(0, maximum), Math.max(0, value));
}

export function timelineRowTop(laneIndex: number): number {
  return laneIndex * (TIMELINE_ROW_HEIGHT + TIMELINE_ROW_GAP);
}

export function timelineLanesHeight(laneCount: number): number {
  if (laneCount <= 0) return 0;
  return laneCount * TIMELINE_ROW_HEIGHT + (laneCount - 1) * TIMELINE_ROW_GAP;
}

/* ---------- per-clip mini timeline ---------------------------------------- */

/**
 * A clip on a lane covers `durationMs` of the video it represents, so it can
 * carry its own time ruler: ticks are the clip's own elapsed time (0:00 at the
 * clip's left edge), which is what tells you where an overlapping clip on the
 * neighbouring lane sits *inside this video*.
 *
 * The tick bars are painted by CSS (a repeating gradient per clip) and only
 * the labels are DOM nodes, generated for the slice of the clip that is on
 * screen. An earlier version emitted one node per tick and stopped after
 * CLIP_TICK_MAX ticks from the clip's start: at deep zoom the visible part of
 * a long clip fell past that cutoff and its ruler looked like it had vanished.
 */
export interface ClipTickLabel {
  offsetMs: number;
  x: number;
  text: string;
}

export interface ClipRuler {
  /** Distance between minor ticks, px (for the repeating gradient). */
  minorStepPx: number;
  /** Distance between major ticks, px (for the repeating gradient). */
  majorStepPx: number;
  /** Labels of the major ticks inside the visible slice of the clip. */
  labels: ClipTickLabel[];
}

/** Below this width there is no room for a readable ruler inside a clip. */
export const CLIP_TICK_MIN_WIDTH_PX = 46;
const CLIP_TICK_LABEL_SPACING_PX = 44;
const CLIP_TICK_LABEL_WIDTH_PX = 30;
const CLIP_TICK_LABEL_MARGIN_PX = 24;
const CLIP_TICK_LABEL_CAP = 400;
const CLIP_TICK_MIN_MINOR_PX = 5;

// Nice clip-relative steps, including sub-second ones: at deep zoom a 1 s
// major step would put labels tens of thousands of pixels apart and the ruler
// would look empty again. Every step divides by 5 for the minor ticks.
const CLIP_TICK_STEPS = [
  100,
  200,
  500,
  SECOND,
  2 * SECOND,
  5 * SECOND,
  10 * SECOND,
  15 * SECOND,
  30 * SECOND,
  MINUTE,
  2 * MINUTE,
  5 * MINUTE,
  10 * MINUTE,
  15 * MINUTE,
  30 * MINUTE,
  HOUR,
  2 * HOUR,
  3 * HOUR,
  6 * HOUR,
  12 * HOUR,
  DAY,
];

/**
 * Clip-local elapsed time: "0:05", "12:30", "1:02:03". With `tenths` (used
 * when the ruler's step is below one second) it is "0:05.2" / "1:02:03.5".
 */
export function formatClipTime(offsetMs: number, tenths = false): string {
  const clamped = Math.max(0, offsetMs);
  if (tenths) {
    const totalTenths = Math.floor(clamped / 100);
    const tenth = totalTenths % 10;
    const totalSeconds = Math.floor(totalTenths / 10);
    const seconds = totalSeconds % 60;
    const minutes = Math.floor(totalSeconds / 60) % 60;
    const hours = Math.floor(totalSeconds / 3600);
    const base =
      hours > 0
        ? `${hours}:${pad(minutes)}:${pad(seconds)}`
        : `${minutes}:${pad(seconds)}`;
    return `${base}.${tenth}`;
  }
  const totalSeconds = Math.floor(clamped / 1000);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  return `${minutes}:${pad(seconds)}`;
}

/** Smallest clip-ruler step whose pixels reach the label spacing. */
export function chooseClipTickStep(
  msPerPixel: number,
  spacingPx = CLIP_TICK_LABEL_SPACING_PX,
): number {
  for (const step of CLIP_TICK_STEPS) {
    if (step / msPerPixel >= spacingPx) return step;
  }
  return CLIP_TICK_STEPS[CLIP_TICK_STEPS.length - 1];
}

/**
 * Ruler plan for one clip, restricted to the visible slice of the clip.
 *
 * `viewStartPx`/`viewEndPx` are clip-local pixels (0 = the clip's left edge).
 * Tick positions are `offsetMs / msPerPixel`, the same scale as the main
 * timeline, so a tick inside clip A lines up with the start of an overlapping
 * clip on the neighbouring lane.
 */
export function clipRuler(
  durationMs: number,
  msPerPixel: number,
  viewStartPx = 0,
  viewEndPx = Number.POSITIVE_INFINITY,
): ClipRuler | null {
  if (!(durationMs > 0) || !(msPerPixel > 0)) return null;
  const widthPx = durationMs / msPerPixel;
  if (widthPx < CLIP_TICK_MIN_WIDTH_PX) return null;

  const step = chooseClipTickStep(msPerPixel);
  const majorStepPx = step / msPerPixel;
  const minorStep = step / 5;
  const minorStepPx =
    minorStep / msPerPixel >= CLIP_TICK_MIN_MINOR_PX ? minorStep / msPerPixel : majorStepPx;

  const fromPx = Math.max(0, viewStartPx - CLIP_TICK_LABEL_MARGIN_PX);
  const toPx = Math.min(widthPx, viewEndPx + CLIP_TICK_LABEL_MARGIN_PX);
  const labels: ClipTickLabel[] = [];
  if (toPx > fromPx) {
    const first = Math.max(0, Math.floor(fromPx / majorStepPx));
    const last = Math.min(
      Math.floor(durationMs / step),
      Math.ceil(toPx / majorStepPx),
    );
    for (let index = first; index <= last && labels.length < CLIP_TICK_LABEL_CAP; index += 1) {
      const offsetMs = index * step;
      const x = index * majorStepPx;
      // No room for the text at the clip's right edge: draw the bar (gradient)
      // and skip the label instead of clipping it.
      if (x > widthPx - CLIP_TICK_LABEL_WIDTH_PX) continue;
      labels.push({ offsetMs, x, text: formatClipTime(offsetMs, step < SECOND) });
    }
  }
  return { minorStepPx, majorStepPx, labels };
}
