import { describe, expect, it } from "vitest";
import { layoutPins } from "./timelinePins";
import { TIMELINE_LABEL_WIDTH } from "./timelineMath";

describe("timeline overview", () => {
  it("keeps timestamps and input order while separating dense captures by lane", () => {
    const clips = [150, 151, 148, 149, 145].map((x, id) => ({ x, lane: 1, width: 0, id }));
    const result = layoutPins([...clips, { x: 151, lane: 0, width: 55, id: 6 }], 480);
    expect(result.slice(0, 5).map(({ x }) => x)).toEqual(clips.map(c => c.x));
    expect(result[5]).toMatchObject({ left: 151, size: 55, compact: false });
    const pins = result.slice(0, 5).sort((a, b) => a.left - b.left);
    for (const [i, pin] of pins.entries()) {
      expect(pin.size).toBeGreaterThanOrEqual(24);
      if (i) expect(pin.left).toBeGreaterThan(pins[i - 1].left + pins[i - 1].size);
    }
  });
  it("keeps markers on the track between duration clips and either edge", () => {
    const items = layoutPins([[85, 0], [106, 55], [164, 3], [183, 48], [278, 1]]
      .map(([x, width]) => ({ x, width, lane: 0 })), 280);
    for (const [i, item] of items.entries()) {
      expect(item.left).toBeGreaterThanOrEqual(TIMELINE_LABEL_WIDTH);
      expect(item.left + item.size).toBeLessThanOrEqual(items[i + 1]?.left ?? 280);
    }
  });
});
