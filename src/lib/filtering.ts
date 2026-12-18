import type {
  Asset,
  AssetFilters,
  SortDirection,
  Tag,
  WorkspaceSnapshot,
} from "../types";

export function normalizeText(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase();
}

export function filterAssets(assets: Asset[], filters: AssetFilters): Asset[] {
  const query = normalizeText(filters.query.trim());
  const selected = filters.selectedTagIds;
  return assets.filter((asset) => {
    if (query) {
      const haystack = normalizeText(`${asset.name}\n${asset.relativePath}\n${asset.description}`);
      if (!haystack.includes(query)) return false;
    }
    if (filters.untaggedOnly) {
      if (asset.tagIds.length !== 0) return false;
    }
    if (filters.favoriteOnly && !asset.isFavorite) return false;
    if (filters.mediaType !== "all" && asset.mediaType !== filters.mediaType) {
      return false;
    }
    if (selected.length > 0) {
      if (filters.tagMode === "all") {
        if (!selected.every((tagId) => asset.tagIds.includes(tagId))) return false;
      } else if (!selected.some((tagId) => asset.tagIds.includes(tagId))) {
        return false;
      }
    }
    return true;
  });
}

function compareName(a: Asset, b: Asset): number {
  const byName = a.name.localeCompare(b.name, "zh-Hans-CN", {
    numeric: true,
    sensitivity: "base",
  });
  return byName !== 0 ? byName : a.relativePath.localeCompare(b.relativePath);
}

/**
 * Sort by capture time. Assets without a capture time always stay at the end,
 * regardless of ascending/descending direction.
 */
export function sortAssets(
  assets: Asset[],
  direction: SortDirection,
): Asset[] {
  return [...assets].sort((a, b) => {
    const aHasTime = a.captureTimeMs !== null;
    const bHasTime = b.captureTimeMs !== null;
    if (aHasTime !== bHasTime) return aHasTime ? -1 : 1;
    if (aHasTime && bHasTime) {
      const difference = (a.captureTimeMs as number) - (b.captureTimeMs as number);
      if (difference !== 0) return direction === "asc" ? difference : -difference;
    }
    return compareName(a, b);
  });
}

export function visibleAssets(snapshot: WorkspaceSnapshot, filters: AssetFilters, direction: SortDirection): Asset[] {
  return sortAssets(filterAssets(snapshot.assets, filters), direction);
}

export function timelineEligible(asset: Asset): boolean {
  return (
    asset.status === "ready" &&
    asset.captureTimeMs !== null &&
    asset.laneIndex !== null &&
    (asset.mediaType === "photo" ||
      (asset.durationMs !== null && asset.durationMs > 0))
  );
}

export function hasActiveFilters(filters: AssetFilters): boolean {
  return (
    filters.query.trim().length > 0 ||
    filters.selectedTagIds.length > 0 ||
    filters.untaggedOnly ||
    filters.favoriteOnly ||
    filters.mediaType !== "all"
  );
}

export function tagCounts(assets: Asset[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const asset of assets) {
    for (const tagId of asset.tagIds) {
      counts.set(tagId, (counts.get(tagId) ?? 0) + 1);
    }
  }
  return counts;
}

export function commonTagIds(assets: Asset[]): string[] {
  if (assets.length === 0) return [];
  return assets[0].tagIds.filter((tagId) =>
    assets.every((asset) => asset.tagIds.includes(tagId)),
  );
}

export function tagsById(tags: Tag[]): Map<string, Tag> {
  return new Map(tags.map((tag) => [tag.id, tag]));
}

export function splitSelected(
  selectedIds: string[],
  assets: Asset[],
): Asset[] {
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  return selectedIds
    .map((id) => byId.get(id))
    .filter((asset): asset is Asset => Boolean(asset));
}
