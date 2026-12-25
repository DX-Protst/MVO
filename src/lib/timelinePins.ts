import { CLIP_TICK_MIN_WIDTH_PX } from "./timelineMath";

interface TimelinePin {
  x: number;
  width: number;
}

// A photo is a point in time. Only its marker has a presentation size.
// Duration bounds are also used by marquee selection, even below one pixel.
export function layoutPins<T extends TimelinePin>(clips: T[]) {
  return clips.map(clip => ({
    ...clip,
    left: clip.width === 0 ? clip.x - 16 : clip.x,
    size: clip.width === 0 ? 32 : clip.width,
    compact: clip.width < CLIP_TICK_MIN_WIDTH_PX,
  }));
}

export const MIN_TARGET = 24;

// Only merge neighbouring input zones on the same lane. The ordering of
// the underlying clips, their bounds and the marquee are independent of it.
export function smallTargets<T extends { left: number; size: number; lane: number }>(items: T[]) {
  const targets: { left: number; width: number; pins: T[] }[] = [];
  const sorted = [...items].sort((a, b) => a.lane - b.lane || a.left - b.left);
  for (const [index, item] of sorted.entries()) {
    if (item.size >= MIN_TARGET) continue;
    let left = item.left + (item.size - MIN_TARGET) / 2;
    // Use the free side of the pin when a photo or a full clip occupies
    // the other side. This changes only the pointer target.
    const before = sorted[index - 1], after = sorted[index + 1];
    if (before?.lane === item.lane && before.size >= MIN_TARGET) {
      left = Math.max(left, Math.min(item.left, before.left + before.size + 1));
    }
    if (after?.lane === item.lane && after.size >= MIN_TARGET) {
      left = Math.min(left, Math.max(item.left + item.size, after.left - 1) - MIN_TARGET);
    }
    const previous = targets.at(-1);
    if (previous && previous.pins[0].lane === item.lane && previous.left + previous.width > left) {
      previous.width = Math.max(previous.width, left + MIN_TARGET - previous.left);
      previous.pins.push(item);
    } else {
      targets.push({ left, width: MIN_TARGET, pins: [item] });
    }
  }
  return targets;
}
