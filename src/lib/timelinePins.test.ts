import { describe, expect, it } from "vitest";
import { layoutPins, smallTargets } from "./timelinePins";
import { CLIP_TICK_MIN_WIDTH_PX } from "./timelineMath";

describe("timeline geometry", () => {
  it("preserves exact starts and elapsed widths regardless of density or lane", () => {
    const clips = [.001, .8, 1, 4.25, 12, 45.99, 46, 70, 1400].map((width, i) =>
      ({ x: 94 + i * .95, width, lane: i % 2 }));
    for (const [i, item] of layoutPins(clips).entries()) {
      expect(item.left).toBe(clips[i].x);
      expect(item.size).toBe(clips[i].width);
      expect(item.compact).toBe(item.width < CLIP_TICK_MIN_WIDTH_PX);
    }
  });

  it("centres stills without moving adjacent videos or changing virtual slices", () => {
    const video = { x: 125, width: .3 };
    const [photo, duration] = layoutPins([{ x: 124, width: 0 }, video]);
    expect(photo.left + photo.size / 2).toBe(photo.x);
    expect(duration).toEqual(layoutPins([video])[0]);
  });

  it("groups dense hits by lane and avoids the neighbouring photo", () => {
    const pins = [
      { left: 100, size: 32, lane: 0 }, { left: 135, size: .5, lane: 0 },
      { left: 136, size: 2, lane: 0 }, { left: 135, size: .3, lane: 1 },
    ];
    const targets = smallTargets(pins);
    expect(targets).toHaveLength(2);
    expect(targets[0].pins).toEqual(pins.slice(1, 3));
    expect(targets[0].left).toBeGreaterThanOrEqual(132);
    expect(targets[0].width).toBeGreaterThanOrEqual(24);
    expect(targets[1].width).toBe(24);
  });
});
