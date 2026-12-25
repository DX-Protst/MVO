// Run with Node 24. Measures viewport lookup only, excluding React, layout
// and painting. The old loop is kept here as a correctness oracle.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { clipsInWindow, indexTimeline } from "../src/lib/timelineIndex.ts";

function scan(eligible, visibleIds, viewport) {
  const { firstLane, lastLane, origin, startMs, msPerPixel, viewStart, viewEnd } = viewport;
  const result = [];
  for (const asset of eligible) {
    if ((!asset.remote && !visibleIds.has(asset.id)) || asset.laneIndex === null) continue;
    const lane = asset.laneIndex;
    if (lane < firstLane || lane > lastLane) continue;
    const x = origin + (asset.captureTimeMs - startMs) / msPerPixel;
    const width = asset.mediaType === "photo" ? 0 : asset.durationMs / msPerPixel;
    const left = asset.mediaType === "photo" ? x - 16 : x;
    const right = asset.mediaType === "photo" ? x + 16 : x + width;
    if (right < viewStart || left > viewEnd) continue;
    result.push({ asset, x, width, lane, viewStart, viewEnd });
  }
  return result;
}

for (const size of [10_000, 100_000]) {
  const epoch = 1750000000000;
  const assets = Array.from({ length: size }, (_, i) => ({
    id: "asset-" + i, laneIndex: i % 8, mediaType: i % 9 ? "video" : "photo",
    captureTimeMs: epoch + i * 6000, durationMs: i % 9 ? 500 + i % 45000 : null,
  }));
  const visible = new Set(assets.map(a => a.id));
  const start = performance.now();
  const index = indexTimeline(assets, visible);
  const build = performance.now() - start;
  const windows = Array.from({ length: 120 }, (_, i) => ({
    origin: 94, startMs: epoch, firstLane: 0, lastLane: 5, msPerPixel: 300,
    viewStart: i * size * 20 / 120 - 180, viewEnd: i * size * 20 / 120 + 1620,
  }));
  const old = view => scan(assets, visible, view);
  const lookup = view => clipsInWindow(index, view);
  for (const view of windows) assert.deepEqual(lookup(view), old(view));
  function measure(fn) {
    const timings = [];
    let count = 0;
    for (let n = 0; n < 5; n++) {
      const then = performance.now();
      for (const view of windows) count += fn(view).length;
      timings.push(performance.now() - then);
    }
    return { count, ms: timings.sort((a, b) => a - b)[2] };
  }
  const before = measure(old), after = measure(lookup);
  assert.equal(before.count, after.count);
  console.log({ assets: size, queries: windows.length, indexBuildMs: build.toFixed(2),
    scanMs: before.ms.toFixed(3), indexedMs: after.ms.toFixed(3),
    lookupSpeedup: (before.ms / after.ms).toFixed(1),
    includingBuild: (before.ms / (build + after.ms)).toFixed(1) });
}
