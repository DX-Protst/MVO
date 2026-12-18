import { describe, expect, it } from "vitest";

import type { Asset, AssetFilters } from "../types";
import {
  commonTagIds,
  filterAssets,
  sortAssets,
  tagCounts,
  timelineEligible,
} from "./filtering";

function asset(overrides: Partial<Asset> & Pick<Asset, "id" | "name">): Asset {
  return {
    fingerprint: `fp-${overrides.id}`,
    relativePath: overrides.name,
    folder: "",
    fileSize: 1000,
    captureTimeMs: 1000,
    captureTimeRaw: null,
    timeSource: "file_created",
    timezoneInferred: false,
    timeOffsetMinutes: null,
    durationMs: 10_000,
    width: 1920,
    height: 1080,
    videoCodec: "h264",
    mediaType: "video",
    isFavorite: false,
    description: "",
    descriptionSource: "none",
    descriptionUpdatedAtMs: null,
    status: "ready",
    error: null,
    thumbnailAvailable: true,
    tagIds: [],
    laneIndex: 0,
    updatedAtMs: 1,
    ...overrides,
  };
}

const filters = (overrides: Partial<AssetFilters> = {}): AssetFilters => ({
  query: "",
  selectedTagIds: [],
  tagMode: "any",
  untaggedOnly: false,
  favoriteOnly: false,
  mediaType: "all",
  ...overrides,
});

const assets = [
  asset({ id: "a", name: "日落海岸.MP4", tagIds: ["scenery", "coast"], captureTimeMs: 1000 }),
  asset({ id: "b", name: "朋友看海.MOV", relativePath: "Day 2/朋友看海.MOV", tagIds: ["people", "coast"], captureTimeMs: 2000 }),
  asset({ id: "c", name: "山路延时.MP4", tagIds: ["scenery", "mountain"], captureTimeMs: null }),
  asset({ id: "d", name: "Untagged Clip.MP4", tagIds: [], captureTimeMs: null }),
];

describe("asset filtering", () => {
  it("matches any selected tag in OR mode", () => {
    const result = filterAssets(assets, filters({ selectedTagIds: ["people", "mountain"], tagMode: "any" }));
    expect(result.map((item) => item.id)).toEqual(["b", "c"]);
  });

  it("requires every selected tag in AND mode", () => {
    const result = filterAssets(assets, filters({ selectedTagIds: ["scenery", "coast"], tagMode: "all" }));
    expect(result.map((item) => item.id)).toEqual(["a"]);
    expect(filterAssets(assets, filters({ selectedTagIds: ["people", "scenery"], tagMode: "all" }))).toEqual([]);
  });

  it("searches file names and relative paths case-insensitively", () => {
    expect(filterAssets(assets, filters({ query: "untagged" })).map((item) => item.id)).toEqual(["d"]);
    expect(filterAssets(assets, filters({ query: "day 2" })).map((item) => item.id)).toEqual(["b"]);
    expect(filterAssets(assets, filters({ query: "  海岸  " })).map((item) => item.id)).toEqual(["a"]);
  });

  it("combines search, tag and untagged constraints with AND", () => {
    expect(filterAssets(assets, filters({ query: "clip", untaggedOnly: true })).map((item) => item.id)).toEqual(["d"]);
    expect(filterAssets(assets, filters({ query: "clip", untaggedOnly: true, selectedTagIds: ["coast"] }))).toEqual([]);
  });
});

describe("capture-time sorting", () => {
  it("sorts ascending and descending without mutating the input", () => {
    const original = assets.map((item) => item.id);
    expect(sortAssets(assets, "asc").map((item) => item.id)).toEqual(["a", "b", "c", "d"]);
    expect(sortAssets(assets, "desc").map((item) => item.id)).toEqual(["b", "a", "c", "d"]);
    expect(assets.map((item) => item.id)).toEqual(original);
  });

  it("keeps unknown times at the end in both directions", () => {
    expect(sortAssets(assets, "asc").at(-1)?.id).toBe("d");
    expect(sortAssets(assets, "desc").at(-1)?.id).toBe("d");
  });

  it("breaks equal timestamps by name, stable across directions", () => {
    const equal = [
      asset({ id: "second", name: "B.MP4", captureTimeMs: 500 }),
      asset({ id: "first", name: "A.MP4", captureTimeMs: 500 }),
    ];
    expect(sortAssets(equal, "asc").map((item) => item.id)).toEqual(["first", "second"]);
    expect(sortAssets(equal, "desc").map((item) => item.id)).toEqual(["first", "second"]);
  });
});

describe("tag aggregation", () => {
  it("counts tag usage and intersects tags for a multi-selection", () => {
    const counts = tagCounts(assets);
    expect(counts.get("coast")).toBe(2);
    expect(counts.get("scenery")).toBe(2);
    expect(counts.get("missing")).toBeUndefined();
    expect(commonTagIds([assets[0], assets[1]])).toEqual(["coast"]);
    expect(commonTagIds([assets[0], assets[2]])).toEqual(["scenery"]);
  });
});

describe("media types and favorites", () => {
  const mixed = [
    asset({ id: "v", name: "clip.mp4", mediaType: "video", isFavorite: true }),
    asset({ id: "p", name: "still.jpg", mediaType: "photo", durationMs: null }),
    asset({ id: "a", name: "sound.wav", mediaType: "audio", isFavorite: true }),
  ];

  it("classifies by type and combines with the favorites filter", () => {
    expect(filterAssets(mixed, filters({ mediaType: "photo" })).map((item) => item.id)).toEqual(["p"]);
    expect(filterAssets(mixed, filters({ favoriteOnly: true })).map((item) => item.id)).toEqual(["v", "a"]);
    expect(
      filterAssets(mixed, filters({ favoriteOnly: true, mediaType: "audio" })).map((item) => item.id),
    ).toEqual(["a"]);
  });

  it("puts photos on the timeline without requiring a duration", () => {
    expect(timelineEligible(mixed[0])).toBe(true);
    expect(timelineEligible(mixed[1])).toBe(true);
    expect(timelineEligible(mixed[2])).toBe(true);
    expect(timelineEligible({ ...mixed[0], durationMs: null })).toBe(false);
    expect(timelineEligible({ ...mixed[1], captureTimeMs: null })).toBe(false);
  });
});

describe("description search", () => {
  it("matches a word that only exists in the description", () => {
    const items = [
      asset({ id: "described", name: "clip.mp4", description: "老人坐在湖边，背景是雪山。" }),
      asset({ id: "other", name: "other.mp4", description: "城市夜景。" }),
    ];
    expect(filterAssets(items, filters({ query: "湖边" })).map((item) => item.id)).toEqual(["described"]);
    expect(filterAssets(items, filters({ query: "夜景" })).map((item) => item.id)).toEqual(["other"]);
  });
});
