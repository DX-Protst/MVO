import { CLIP_TICK_MIN_WIDTH_PX, TIMELINE_LABEL_WIDTH } from "./timelineMath";

export interface TimelinePin {
  x: number;
  width: number;
  lane: number;
}

// At fit-to-window a minute of footage may occupy a fraction of a pixel.
// Give point markers their own presentation bounds. Never change the time
// coordinate, expand a duration bar, or shift a clip's elapsed-time ruler.
export function layoutPins<T extends TimelinePin>(clips: T[], extent: number) {
  const items = clips.map(clip => ({
    ...clip, left: clip.x, size: clip.width, compact: clip.width < CLIP_TICK_MIN_WIDTH_PX,
  }));
  type Item = (typeof items)[number];
  const lanes = new Map<number, Item[]>();
  for (const item of items) {
    if (!lanes.has(item.lane)) lanes.set(item.lane, []);
    lanes.get(item.lane)!.push(item);
  }
  for (const lane of lanes.values()) {
    lane.sort((a, b) => a.x - b.x);
    const center = (pin: Item) => pin.x + pin.width / 2;
    let start = TIMELINE_LABEL_WIDTH + 4;
    for (let i = 0; i < lane.length;) {
      const item = lane[i];
      if (!item.compact) {
        start = item.x + item.width + 3;
        i++;
        continue;
      }

      // Separate close captures into a small contact sheet bounded by the
      // available space midway to the next group or the next full clip.
      let end = i + 1;
      while (end < lane.length && lane[end].compact && lane[end].x - lane[end - 1].x < 52) end++;
      const first = center(item);
      const last = center(lane[end - 1]);
      const next = lane[end];
      const limit = !next ? extent - 4 : next.compact ? (last + center(next)) / 2 - 2 : next.x - 3;
      const count = end - i;
      const span = Math.min(Math.max(0, limit - start), last - first + 184, 50 * count);
      const cell = span / count;
      const origin = Math.max(start, Math.min(limit - span, (last + first - span) / 2));
      for (let j = i; j < end; j++) {
        lane[j].left = origin + (j - i) * cell;
        lane[j].size = Math.max(1, cell - Math.min(3, cell * .08));
      }
      start = limit + 4;
      i = end;
    }
  }
  return items;
}
