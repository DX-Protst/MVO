import type { Asset } from "../types";

type Entry = {
  asset: Asset;
  lane: number;
  order: number;
  start: number;
  duration: number;
  maxEnd: number;
};

export interface TimelineWindow {
  firstLane: number;
  lastLane: number;
  origin: number;
  startMs: number;
  msPerPixel: number;
  viewStart: number;
  viewEnd: number;
}

// Keep input order for stacking, hit testing and marquee selection. The
// running maximum includes long recordings that began before the viewport.
export function indexTimeline(eligible: Asset[], visibleIds: ReadonlySet<string>) {
  const lanes = new Map<number, Entry[]>();
  for (const [order, asset] of eligible.entries()) {
    const lane = asset.laneIndex;
    if (lane === null || asset.captureTimeMs === null || (!asset.remote && !visibleIds.has(asset.id))) continue;
    const items = lanes.get(lane) ?? [];
    if (!items.length) lanes.set(lane, items);
    items.push({ asset, lane, order, start: asset.captureTimeMs,
      duration: asset.mediaType === "photo" ? 0 : asset.durationMs!, maxEnd: 0 });
  }
  for (const items of lanes.values()) {
    items.sort((a, b) => a.start - b.start);
    let end = -Infinity;
    for (const item of items) {
      end = Math.max(end, item.start + item.duration);
      item.maxEnd = end;
    }
  }
  return lanes;
}

export function clipsInWindow(index: ReturnType<typeof indexTimeline>, window: TimelineWindow) {
  const { firstLane, lastLane, origin, startMs, msPerPixel, viewStart, viewEnd } = window;
  // Include the photo marker's half width and guard against rounding near
  // epoch-sized timestamps. Pixel comparisons below determine the exact set.
  const from = startMs + (viewStart - origin - 16) * msPerPixel - 1;
  const to = startMs + (viewEnd - origin + 16) * msPerPixel + 1;
  const hits: Entry[] = [];
  for (let lane = firstLane; lane <= lastLane; lane++) {
    const items = index.get(lane);
    if (!items) continue;
    let lo = 0, hi = items.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (items[mid].maxEnd < from) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < items.length && items[i].start <= to; i++) {
      const item = items[i];
      if (item.start + item.duration >= from) hits.push(item);
    }
  }
  hits.sort((a, b) => a.order - b.order);
  const result = [];
  for (const { asset, lane, start, duration } of hits) {
    const x = origin + (start - startMs) / msPerPixel;
    const width = duration / msPerPixel;
    const pad = asset.mediaType === "photo" ? 16 : 0;
    if (x + width + pad < viewStart || x - pad > viewEnd) continue;
    result.push({ asset, x, width, lane, viewStart, viewEnd });
  }
  return result;
}
