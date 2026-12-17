import { beforeEach, describe, expect, it } from "vitest";

import { api } from "./lib/api";
import { mockCopiedIds, resetMockData } from "./lib/mock";
import { useAppStore } from "./store";

const DEMO_PATH = "D:\\素材库\\冰岛环岛 2025";

async function mountDemoState() {
  resetMockData();
  const snapshot = await api.openWorkspace(DEMO_PATH);
  useAppStore.setState({
    snapshot,
    view: "workspace",
    filters: {
      query: "",
      selectedTagIds: [],
      tagMode: "any",
      untaggedOnly: false,
      favoriteOnly: false,
      mediaType: "all",
    },
    sortDirection: "desc",
    selectedIds: ["asset-24"],
    selectionAnchorId: "asset-24",
    scan: { running: false, phase: "idle", processed: 0, total: 0, currentName: null },
    scanQueued: false,
    tagBusy: false,
    toasts: [],
  });
}

describe("workspace store", () => {
  beforeEach(async () => {
    await mountDemoState();
  });

  it("adds a tag to all selected assets without dropping selection", async () => {
    const ok = await useAppStore.getState().applyTags(["t-scenery"], []);
    expect(ok).toBe(true);
    const state = useAppStore.getState();
    expect(state.selectedIds).toEqual(["asset-24"]);
    expect(state.snapshot?.assets.find((item) => item.id === "asset-24")?.tagIds).toContain("t-scenery");
    expect(state.toasts.at(-1)?.tone).toBe("success");
  });

  it("does not invent a tag mutation for an empty selection", async () => {
    useAppStore.setState({ selectedIds: [] });
    expect(await useAppStore.getState().applyTags(["t-scenery"], [])).toBe(false);
    expect(useAppStore.getState().snapshot?.assets.find((item) => item.id === "asset-24")?.tagIds).toEqual([]);
  });

  it("removes a deleted tag from the active filter", async () => {
    useAppStore.setState((state) => ({
      filters: {
        ...state.filters,
        selectedTagIds: ["t-scenery"],
      },
    }));
    const ok = await useAppStore.getState().deleteTag("t-scenery");
    expect(ok).toBe(true);
    const state = useAppStore.getState();
    expect(state.filters.selectedTagIds).toEqual([]);
    expect(state.snapshot?.tags.some((tag) => tag.id === "t-scenery")).toBe(false);
  });

  it("keeps existing tags when adding another tag in batch", async () => {
    const before = useAppStore
      .getState()
      .snapshot!.assets.find((item) => item.id === "asset-24")!.tagIds;
    await useAppStore.getState().applyTags(["t-scenery"], []);
    const after = useAppStore
      .getState()
      .snapshot!.assets.find((item) => item.id === "asset-24")!.tagIds;
    expect(after).toEqual([...before, "t-scenery"]);
  });

  it("toggles favorites and keeps the choice after renaming", async () => {
    await useAppStore.getState().toggleAssetFavorite("asset-27");
    expect(
      useAppStore.getState().snapshot?.assets.find((item) => item.id === "asset-27")?.isFavorite,
    ).toBe(true);
    const ok = await useAppStore.getState().renameAsset("asset-27", "Day3_手工面包特写_新名字.jpg");
    expect(ok).toBe(true);
    const renamed = useAppStore.getState().snapshot?.assets.find((item) => item.id === "asset-27");
    expect(renamed?.name).toBe("Day3_手工面包特写_新名字.jpg");
    expect(renamed?.isFavorite).toBe(true);
  });

  it("passes all selected ids to the native file-list copy command", async () => {
    useAppStore.setState({ selectedIds: ["asset-24", "asset-25"] });
    await useAppStore.getState().copySelectedAssets();
    expect(mockCopiedIds).toEqual(["asset-24", "asset-25"]);
    expect(useAppStore.getState().toasts.at(-1)?.message).toContain("已复制 2 个素材");
  });
});
