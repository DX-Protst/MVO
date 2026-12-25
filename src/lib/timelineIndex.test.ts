import { describe, expect, it } from "vitest";
import type { Asset } from "../types";
import { clipsInWindow, indexTimeline, type TimelineWindow } from "./timelineIndex";

function clip(id: string, laneIndex: number, captureTimeMs: number, durationMs: number | null, remote = false) {
  return { id, laneIndex, captureTimeMs, durationMs, mediaType: durationMs === null ? "photo" : "video",
    remote: remote ? { peerId: "test", hostname: "host" } : undefined } as Asset;
}

const window: TimelineWindow = { firstLane: 1, lastLane: 2, origin: 94, startMs: 0,
  msPerPixel: 1, viewStart: 194, viewEnd: 294 };

describe("indexed timeline", () => {
  it("keeps edge hits, overlapping long videos, remote clips and the original stacking order", () => {
    const assets = [
      clip("right", 2, 216, null), clip("long", 1, -10000, 11000), clip("outside", 1, 217, null),
      clip("filtered", 1, 130, 20), clip("remote", 2, 140, 2, true), clip("left", 1, 84, null),
      clip("other lane", 3, 100, 50), clip("end", 1, 95, 5), clip("start", 1, 200, 1),
    ];
    const ids = new Set(assets.filter(a => !a.remote && a.id !== "filtered").map(a => a.id));
    const result = clipsInWindow(indexTimeline(assets, ids), window);
    expect(result.map(hit => hit.asset.id)).toEqual(["right", "long", "remote", "left", "end", "start"]);
    expect(result.map(hit => hit.width)).toEqual([0, 11000, 2, 0, 5, 1]);
  });

  it("matches the full scan at fit and fractional zoom across sparse lanes", () => {
    const startMs = 1750000000000;
    const assets = Array.from({ length: 1750 }, (_, i) =>
      clip(String(i), i % 17, startMs + (i * 28739) % 730000, i % 7 ? i * 13 + 1 : null, i % 29 === 0));
    const visible = new Set(assets.filter((_, i) => i % 4 !== 0).map(asset => asset.id));
    const index = indexTimeline(assets, visible);
    for (const msPerPixel of [.21, 2.345, 27.5, 992.7]) {
      for (const firstLane of [0, 5, 16, 18]) {
        const lastLane = firstLane + 4;
        const viewStart = 374810 / msPerPixel - 500, viewEnd = viewStart + 1340;
        const result = clipsInWindow(index, { ...window, startMs, msPerPixel, viewStart, viewEnd, firstLane, lastLane });
        const expected = assets.filter(a => {
          if ((!a.remote && !visible.has(a.id)) || a.laneIndex! < firstLane || a.laneIndex! > lastLane) return false;
          const x = window.origin + (a.captureTimeMs! - startMs) / msPerPixel;
          return a.mediaType === "photo" ? x + 16 >= viewStart && x - 16 <= viewEnd :
            x + a.durationMs! / msPerPixel >= viewStart && x <= viewEnd;
        });
        expect(result.map(c => c.asset.id)).toEqual(expected.map(a => a.id));
      }
    }
  });
});
