import { GlassLens } from "../vendor/liquid-glass/glass-lens";
import { useVirtualizer } from "@tanstack/react-virtual";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  AlertTriangle,
  ArrowDownWideNarrow,
  Check,
  ChevronDown,
  Clock3,
  Copy,
  FolderOpen,
  Grid3X3,
  List,
  LoaderCircle,
  PanelLeft,
  PanelRight,
  RefreshCw,
  Search,
  SearchX,
  Sparkles,
  Circle,
  Star,
  WifiOff,
  X,
} from "lucide-react";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";

import { hasActiveFilters, tagsById as makeTagsById } from "../lib/filtering";
import { isTauriRuntime } from "../lib/api";
import { startAssetFileDrag } from "../lib/assetDrag";
import {
  formatDuration,
  formatFileSize,
  mediaTypeLabel,
  formatShortDate,
  getErrorMessage,
  statusLabel,
} from "../lib/format";
import { useAppStore } from "../store";
import type { Asset, Tag } from "../types";
import { Thumbnail } from "./Thumbnail";
import { MediaKindIcon } from "./MediaKind";

const GRID_GAP = 14;
const GRID_SIDE_PADDING = 18;
const GRID_MIN_COLUMN_WIDTH = 210;
const GRID_INFO_HEIGHT = 106;
const LIST_ROW_HEIGHT = 68;

interface AssetBrowserProps {
  assets: Asset[];
}

function assetOpenHint(asset: Asset): string {
  if (asset.status === "missing") return "文件当前缺失，无法打开";
  if (asset.status === "invalid") return "文件无法识别，不能打开";
  return "双击或按回车用系统默认应用打开";
}

function MiniTags({
  asset,
  tags,
}: {
  asset: Asset;
  tags: Map<string, Tag>;
}) {
  if (asset.tagIds.length === 0) {
    return <span className="mini-tags-empty">未标注</span>;
  }
  const visible = asset.tagIds
    .slice(0, 2)
    .map((tagId) => tags.get(tagId))
    .filter((tag): tag is Tag => Boolean(tag));
  const extra = asset.tagIds.length - visible.length;
  return (
    <span className="mini-tags">
      {visible.map((tag) => (
        <span className="mini-tag" key={tag.id}>
          <i style={{ backgroundColor: tag.color }} aria-hidden="true" />
          <span>{tag.name}</span>
        </span>
      ))}
      {extra > 0 ? <span className="mini-tag-extra">+{extra}</span> : null}
    </span>
  );
}

function AssetAvailability({ asset }: { asset: Asset }) {
  if (asset.status === "missing") {
    return (
      <span className="asset-status-overlay status-missing">
        <WifiOff size={17} aria-hidden="true" />
        文件缺失
      </span>
    );
  }
  if (asset.status === "invalid") {
    return (
      <span className="asset-status-overlay status-invalid">
        <AlertTriangle size={17} aria-hidden="true" />
        无法识别
      </span>
    );
  }
  return null;
}

interface AssetCardProps {
  asset: Asset;
  index: number;
  selected: boolean;
  tags: Map<string, Tag>;
  workspaceId: string;
  onClick: (asset: Asset, index: number, event: MouseEvent) => void;
  onToggle: (assetId: string) => void;
  onOpen: (assetId: string) => void;
  onFavorite: (assetId: string) => void;
  onDragStartAsset: (asset: Asset, event: DragEvent<HTMLButtonElement>) => void;
}

const AssetCard = memo(function AssetCard({
  asset,
  index,
  selected,
  tags,
  workspaceId,
  onClick,
  onToggle,
  onOpen,
  onFavorite,
  onDragStartAsset,
}: AssetCardProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      onOpen(asset.id);
    } else if (event.key === " ") {
      event.preventDefault();
      onToggle(asset.id);
    }
  };
  return (
    <article
      className={`asset-card${selected ? " is-selected" : ""} status-${asset.status}`}
    >
      <button
        type="button"
        className="asset-card-main"
        data-asset-id={asset.id}
        aria-pressed={selected}
        draggable
        onDragStart={(event) => onDragStartAsset(asset, event)}
        onClick={(event) => onClick(asset, index, event)}
        onDoubleClick={() => onOpen(asset.id)}
        onKeyDown={onKeyDown}
      >
        <span className="sr-only">选择素材：</span>
        <div className="asset-thumb-wrap">
          <Thumbnail asset={asset} workspaceId={workspaceId} className="asset-thumb" />
          <span className={`media-kind-badge media-kind-${asset.mediaType}`}>
            <MediaKindIcon mediaType={asset.mediaType} size={11} />
            {mediaTypeLabel(asset.mediaType)}
          </span>
          {asset.durationMs !== null ? (
            <span className="duration-badge">
              <Clock3 size={11} aria-hidden="true" />
              {formatDuration(asset.durationMs)}
            </span>
          ) : null}
          <AssetAvailability asset={asset} />
        </div>
        <div className="asset-card-info">
          <h3 className="asset-card-name">{asset.name}</h3>
          <div className="asset-card-meta">
            <span>{formatShortDate(asset.captureTimeMs)}</span>
            <span>{formatFileSize(asset.fileSize)}</span>
          </div>
          <MiniTags asset={asset} tags={tags} />
          <span className="sr-only">{assetOpenHint(asset)}</span>
        </div>
      </button>
      <button
        type="button"
        className="asset-checkbox" data-light="round"
        aria-label={`${selected ? "取消选择" : "选择"}素材 ${asset.name}`}
        aria-pressed={selected}
        onClick={() => onToggle(asset.id)}
      >
        {selected ? <Check size={14} strokeWidth={3} aria-hidden="true" /> : null}
      </button>
      <button
        type="button"
        data-light="round"
        className={`asset-favorite${asset.isFavorite ? " is-favorite" : ""}`}
        aria-label={asset.isFavorite ? `取消收藏 ${asset.name}` : `收藏 ${asset.name}`}
        aria-pressed={asset.isFavorite}
        title={asset.isFavorite ? "取消收藏" : "收藏"}
        onClick={() => onFavorite(asset.id)}
      >
        <Star size={16} fill={asset.isFavorite ? "currentColor" : "none"} aria-hidden="true" />
      </button>
    </article>
  );
});

const AssetListRow = memo(function AssetListRow({
  asset,
  index,
  selected,
  tags,
  workspaceId,
  onClick,
  onToggle,
  onOpen,
  onFavorite,
  onDragStartAsset,
}: AssetCardProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      onOpen(asset.id);
    } else if (event.key === " ") {
      event.preventDefault();
      onToggle(asset.id);
    }
  };
  return (
    <div className={`asset-list-row${selected ? " is-selected" : ""}`}>
      <button
        type="button"
        className="asset-checkbox asset-checkbox-list" data-light="round"
        aria-label={`${selected ? "取消选择" : "选择"}素材 ${asset.name}`}
        aria-pressed={selected}
        onClick={() => onToggle(asset.id)}
      >
        {selected ? <Check size={14} strokeWidth={3} aria-hidden="true" /> : null}
      </button>
      <button
        type="button"
        className="asset-list-main"
        data-asset-id={asset.id}
        aria-pressed={selected}
        draggable
        onDragStart={(event) => onDragStartAsset(asset, event)}
        onClick={(event) => onClick(asset, index, event)}
        onDoubleClick={() => onOpen(asset.id)}
        onKeyDown={onKeyDown}
      >
        <span className="sr-only">选择素材：</span>
        <span className="asset-list-name">
          <span className="asset-list-thumb">
            <Thumbnail asset={asset} workspaceId={workspaceId} />
            {asset.durationMs !== null ? (
              <span className="asset-list-duration-overlay">{formatDuration(asset.durationMs)}</span>
            ) : null}
          </span>
          <span className="asset-list-names">
            <span className="asset-list-title">{asset.name}</span>
            <span className="asset-list-folder">
              <span className={`media-kind-inline media-kind-${asset.mediaType}`}>
                <MediaKindIcon mediaType={asset.mediaType} size={11} />
                {mediaTypeLabel(asset.mediaType)}
              </span>
              {asset.folder ? <span data-no-translate="">{asset.folder}</span> : "工作区根目录"}
              {asset.status !== "ready" ? (
                <em className={`inline-status status-${asset.status}`}>{statusLabel(asset.status)}</em>
              ) : null}
            </span>
          </span>
        </span>
        <span className="asset-list-time">
          {asset.captureTimeMs === null ? "时间未知" : formatShortDate(asset.captureTimeMs)}
        </span>
        <span className="asset-list-duration">
          {asset.mediaType === "photo"
            ? "-"
            : formatDuration(asset.durationMs)}
        </span>
        <span className="asset-list-tags">
          <MiniTags asset={asset} tags={tags} />
        </span>
        <span className="sr-only">{assetOpenHint(asset)}</span>
      </button>
      <button
        type="button"
        className={`asset-list-favorite asset-favorite${asset.isFavorite ? " is-favorite" : ""}`}
        aria-label={asset.isFavorite ? `取消收藏 ${asset.name}` : `收藏 ${asset.name}`}
        aria-pressed={asset.isFavorite}
        title={asset.isFavorite ? "取消收藏" : "收藏"}
        onClick={() => onFavorite(asset.id)}
      >
        <Star size={16} fill={asset.isFavorite ? "currentColor" : "none"} aria-hidden="true" />
      </button>
    </div>
  );
});

function ScanEmptyState() {
  const scan = useAppStore((state) => state.scan);
  const snapshot = useAppStore((state) => state.snapshot);
  const openWorkspaceFolder = useAppStore((state) => state.openWorkspaceFolder);
  const reopen = useAppStore((state) => state.scanWorkspace);
  if (!snapshot) return null;
  const percent = scan.total > 0 ? Math.min(100, (scan.processed / scan.total) * 100) : 0;
  return (
    <div className="asset-empty scan-empty" role="status" aria-live="polite">
      <div className="scan-orbit" aria-hidden="true">
        <LoaderCircle size={28} />
      </div>
      <h3>{scan.phase === "walking" ? "正在查找媒体素材…" : "正在读取素材信息"}</h3>
      <p className="scan-description">
        {scan.total > 0
          ? `已处理 ${scan.processed} / ${scan.total} 个素材`
          : "正在查看工作区中的文件夹，这一步通常很快。"}
      </p>
      {scan.total > 0 ? (
        <div
          className="scan-progress"
          role="progressbar"
          aria-label="扫描素材进度"
          aria-valuemin={0}
          aria-valuemax={scan.total}
          aria-valuenow={scan.processed}
        >
          <span style={{ width: `${percent}%` }} />
        </div>
      ) : (
        <div className="scan-progress is-indeterminate" aria-hidden="true">
          <span />
        </div>
      )}
      {scan.currentName ? <p className="scan-current">{scan.currentName}</p> : null}
      <p className="scan-note">
        会读取每条素材的拍摄时间和时长，并为视频和照片生成缩略图。首次整理需要一点时间；之后只处理新增或变化的文件。
      </p>
      <div className="empty-actions">
        <button
          type="button"
          className="button button-secondary"
          onClick={() => void openWorkspaceFolder()}
        >
          <FolderOpen size={16} aria-hidden="true" />
          打开素材文件夹
        </button>
        <button
          type="button"
          className="button button-ghost"
          onClick={() => void reopen()}
        >
          <RefreshCw size={16} aria-hidden="true" />
          检查新素材
        </button>
      </div>
    </div>
  );
}

function EmptyWorkspaceState() {
  const snapshot = useAppStore((state) => state.snapshot);
  const openWorkspaceFolder = useAppStore((state) => state.openWorkspaceFolder);
  const scanWorkspace = useAppStore((state) => state.scanWorkspace);
  if (!snapshot) return null;
  return (
    <div className="asset-empty">
      <div className="empty-icon" aria-hidden="true">
        <FolderOpen size={24} />
      </div>
      <h3>这个工作区还没有素材</h3>
      <p>
        把手机、运动相机或硬盘里的视频、照片和音频复制到下面的工作区文件夹即可，可以自由创建子文件夹。软件不会移动或改名你的原始文件。
      </p>
      <code className="empty-path">{snapshot.workspace.path}</code>
      <ol className="empty-steps">
        <li>
          <span>1</span>
          打开文件夹，把视频、照片或音频拖进去
        </li>
        <li>
          <span>2</span>
          回到 MVO，新增素材会自动出现在这里
        </li>
        <li>
          <span>3</span>
          创建标签，再按标签筛选和整理
        </li>
      </ol>
      <div className="empty-actions">
        <button
          type="button"
          className="button button-accent"
          onClick={() => void openWorkspaceFolder()}
        >
          <FolderOpen size={16} aria-hidden="true" />
          打开项目文件夹
        </button>
        <button
          type="button"
          className="button button-secondary"
          onClick={() => void scanWorkspace()}
        >
          <RefreshCw size={16} aria-hidden="true" />
          重新扫描
        </button>
      </div>
    </div>
  );
}

function EmptyFilterState() {
  const filters = useAppStore((state) => state.filters);
  const clearFilters = useAppStore((state) => state.clearFilters);
  return (
    <div className="asset-empty">
      <div className="empty-icon" aria-hidden="true">
        <SearchX size={23} />
      </div>
      <h3>没有符合条件的素材</h3>
      <p>
        {hasActiveFilters(filters)
          ? filters.tagMode === "all" && filters.selectedTagIds.length > 1
            ? "当前要求素材同时带有所有已选标签。可以切换到“任一标签”，或减少筛选条件。"
            : "可以清除搜索词或标签条件，查看全部素材。"
          : "当前结果为空。"}
      </p>
      <div className="empty-actions">
        <button type="button" className="button button-secondary" onClick={clearFilters}>
          <X size={16} aria-hidden="true" />
          清除全部筛选
        </button>
      </div>
    </div>
  );
}

function FilterChips() {
  const snapshot = useAppStore((state) => state.snapshot);
  const filters = useAppStore((state) => state.filters);
  const setQuery = useAppStore((state) => state.setQuery);
  const toggleTagFilter = useAppStore((state) => state.toggleTagFilter);
  const toggleUntaggedOnly = useAppStore((state) => state.toggleUntaggedOnly);
  const toggleFavoriteOnly = useAppStore((state) => state.toggleFavoriteOnly);
  const setMediaType = useAppStore((state) => state.setMediaType);
  const clearFilters = useAppStore((state) => state.clearFilters);
  if (!snapshot || !hasActiveFilters(filters)) return null;
  const tags = makeTagsById(snapshot.tags);
  return (
    <section className="active-filter-bar" aria-label="当前筛选条件">
      <span className="active-filter-label">当前筛选</span>
      <div className="active-filter-chips">
        {filters.query.trim() ? (
          <button
            type="button"
            className="filter-chip"
            aria-label={`移除搜索筛选 ${filters.query}`}
            onClick={() => setQuery("")}
          >
            <Search size={12} aria-hidden="true" />
            <span className="filter-chip-text" data-no-translate="">“{filters.query.trim()}”</span>
            <X size={12} aria-hidden="true" />
          </button>
        ) : null}
        {filters.selectedTagIds.map((tagId) => {
          const tag = tags.get(tagId);
          if (!tag) return null;
          return (
            <button
              type="button"
              className="filter-chip"
              key={tagId}
              aria-label={`移除标签筛选 ${tag.name}`}
              onClick={() => toggleTagFilter(tagId)}
            >
              <span
                className="tag-color-dot"
                style={{ backgroundColor: tag.color }}
                aria-hidden="true"
              />
              <span className="filter-chip-text" data-no-translate="">{tag.name}</span>
              <X size={12} aria-hidden="true" />
            </button>
          );
        })}
        {filters.untaggedOnly ? (
          <button
            type="button"
            className="filter-chip"
            aria-label="移除未标注筛选"
            onClick={toggleUntaggedOnly}
          >
            <span className="filter-chip-text">未标注</span>
            <X size={12} aria-hidden="true" />
          </button>
        ) : null}
        {filters.favoriteOnly ? (
          <button
            type="button"
            className="filter-chip"
            aria-label="移除收藏筛选"
            onClick={toggleFavoriteOnly}
          >
            <Star size={12} fill="currentColor" aria-hidden="true" />
            <span className="filter-chip-text">收藏</span>
            <X size={12} aria-hidden="true" />
          </button>
        ) : null}
        {filters.mediaType !== "all" ? (
          <button
            type="button"
            className="filter-chip"
            aria-label={`移除类型筛选 ${mediaTypeLabel(filters.mediaType)}`}
            onClick={() => setMediaType(filters.mediaType)}
          >
            <MediaKindIcon mediaType={filters.mediaType} size={12} />
            <span className="filter-chip-text">{mediaTypeLabel(filters.mediaType)}</span>
            <X size={12} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <button type="button" className="text-button" onClick={clearFilters}>
        清除全部
      </button>
    </section>
  );
}

function SortMenu() {
  const sortDirection = useAppStore((state) => state.sortDirection);
  const setSortDirection = useAppStore((state) => state.setSortDirection);
  const label = sortDirection === "desc" ? "拍摄时间：新 → 旧" : "拍摄时间：旧 → 新";
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="button button-ghost button-compact sort-menu-trigger"
          aria-label={`素材排序方式：${label}`}
          title="素材排序方式"
        >
          <ArrowDownWideNarrow size={16} aria-hidden="true" />
          <span>{label}</span>
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="menu-content" sideOffset={8} align="end">
          <DropdownMenu.Label className="menu-label">排序方式</DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={sortDirection}
            onValueChange={(value) =>
              setSortDirection(value === "asc" ? "asc" : "desc")
            }
          >
            <DropdownMenu.RadioItem className="menu-item" value="desc">
              <Clock3 size={15} aria-hidden="true" />
              <span>拍摄时间：新 → 旧</span>
              <DropdownMenu.ItemIndicator className="menu-check">
                <Check size={15} aria-hidden="true" />
              </DropdownMenu.ItemIndicator>
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem className="menu-item" value="asc">
              <Clock3 size={15} aria-hidden="true" />
              <span>拍摄时间：旧 → 新</span>
              <DropdownMenu.ItemIndicator className="menu-check">
                <Check size={15} aria-hidden="true" />
              </DropdownMenu.ItemIndicator>
            </DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export const AssetBrowser = memo(function AssetBrowser({ assets }: AssetBrowserProps) {
  const snapshot = useAppStore((state) => state.snapshot);
  const filters = useAppStore((state) => state.filters);
  const sortDirection = useAppStore((state) => state.sortDirection);
  const viewMode = useAppStore((state) => state.viewMode);
  const selectedIds = useAppStore((state) => state.selectedIds);
  const selectionAnchorId = useAppStore((state) => state.selectionAnchorId);
  const scan = useAppStore((state) => state.scan);
  const inspectorOpen = useAppStore((state) => state.inspectorOpen);
  const sidebarOpen = useAppStore((state) => state.sidebarOpen);
  const scrollRequest = useAppStore((state) => state.scrollRequest);
  const setViewMode = useAppStore((state) => state.setViewMode);
  const setQuery = useAppStore((state) => state.setQuery);
  const selectOnly = useAppStore((state) => state.selectOnly);
  const toggleSelection = useAppStore((state) => state.toggleSelection);
  const setSelection = useAppStore((state) => state.setSelection);
  const selectAll = useAppStore((state) => state.selectAll);
  const clearSelection = useAppStore((state) => state.clearSelection);
  const toggleSidebar = useAppStore((state) => state.toggleSidebar);
  const toggleInspector = useAppStore((state) => state.toggleInspector);
  const openAsset = useAppStore((state) => state.openAsset);
  const toggleAssetFavorite = useAppStore((state) => state.toggleAssetFavorite);
  const copySelectedAssets = useAppStore((state) => state.copySelectedAssets);
  const openAiDialog = useAppStore((state) => state.openAiDialog);
  const pushToast = useAppStore((state) => state.pushToast);
  const [copying, setCopying] = useState(false);

  const searchRef = useRef<HTMLInputElement>(null);
  const parentRef = useRef<HTMLDivElement>(null);
  const [viewportWidth, setViewportWidth] = useState(960);
  const [scrollbarGutter, setScrollbarGutter] = useState(0);
  const tagMap = useMemo(() => makeTagsById(snapshot?.tags ?? []), [snapshot?.tags]);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allCount = snapshot?.assets.length ?? 0;
  const workspaceId = snapshot?.workspace.id ?? "";
  const filterKey = JSON.stringify(filters);

  useLayoutEffect(() => {
    const element = parentRef.current;
    if (!element) return;
    const update = () => {
      setViewportWidth(element.clientWidth || 960);
      setScrollbarGutter(Math.max(0, element.offsetWidth - element.clientWidth));
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [viewMode, assets.length, allCount]);

  const usableWidth = Math.max(
    220,
    viewportWidth - GRID_SIDE_PADDING * 2,
  );
  const columns = Math.max(
    1,
    Math.floor((usableWidth + GRID_GAP) / (GRID_MIN_COLUMN_WIDTH + GRID_GAP)),
  );
  const columnWidth = (usableWidth - GRID_GAP * (columns - 1)) / columns;
  const gridRowHeight = Math.round((columnWidth - 2) * (9 / 16) + GRID_INFO_HEIGHT + GRID_GAP);
  const rowCount = Math.ceil(assets.length / columns);
  const virtualizer = useVirtualizer({
    count: viewMode === "grid" ? rowCount : assets.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () =>
      viewMode === "grid" ? gridRowHeight : LIST_ROW_HEIGHT,
    overscan: viewMode === "grid" ? 3 : 8,
  });

  useEffect(() => {
    virtualizer.measure();
  }, [viewMode, gridRowHeight, columns, virtualizer]);

  useEffect(() => {
    const element = parentRef.current;
    if (element) element.scrollTop = 0;
  }, [filterKey, sortDirection, viewMode, workspaceId]);

  useEffect(() => {
    if (!scrollRequest) return;
    const index = assets.findIndex((asset) => asset.id === scrollRequest.assetId);
    if (index < 0) return;
    const targetIndex = viewMode === "grid" ? Math.floor(index / columns) : index;
    virtualizer.scrollToIndex(targetIndex, { align: "center" });
  }, [scrollRequest, assets, viewMode, columns, virtualizer]);

  const handleClick = useCallback((asset: Asset, index: number, event: MouseEvent) => {
    if (event.shiftKey && selectionAnchorId) {
      const anchorIndex = assets.findIndex((item) => item.id === selectionAnchorId);
      if (anchorIndex >= 0) {
        const start = Math.min(anchorIndex, index);
        const end = Math.max(anchorIndex, index);
        setSelection(
          assets.slice(start, end + 1).map((item) => item.id),
          selectionAnchorId,
        );
        return;
      }
    }
    if (event.metaKey || event.ctrlKey) {
      toggleSelection(asset.id);
      return;
    }
    selectOnly(asset.id);
  }, [assets, selectionAnchorId, setSelection, toggleSelection, selectOnly]);

  const beginAssetDrag = useCallback((
    asset: Asset,
    event: DragEvent<HTMLButtonElement>,
  ) => {
    const ids =
      selectedSet.has(asset.id) && selectedIds.length > 0
        ? selectedIds
        : [asset.id];
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData("application/x-mvo-asset-ids", ids.join(","));
    event.dataTransfer.setData("text/plain", ids.join("\n"));
    if (isTauriRuntime()) event.preventDefault();
    void startAssetFileDrag(ids).catch((error) => {
      pushToast("error", getErrorMessage(error));
    });
  }, [selectedSet, selectedIds, pushToast]);

  const copySelection = async () => {
    if (copying) return;
    setCopying(true);
    try {
      await copySelectedAssets();
    } finally {
      setCopying(false);
    }
  };

  const allVisibleSelected = useMemo(() =>
    assets.length > 0 && assets.every((asset) => selectedSet.has(asset.id)), [assets, selectedSet]);
  const toggleSelectAll = () => {
    if (allVisibleSelected) clearSelection();
    else selectAll(assets.map((asset) => asset.id));
  };

  const isEmpty = assets.length === 0;
  const isEmptyWorkspace = allCount === 0;
  const unsortedTitle = `${assets.length} / ${allCount} 条素材`;

  return (
    <section className="assets-pane" aria-label="素材资源管理器">
      <div className="assets-toolbar" data-light="toolbar">
        <button
          type="button"
          className="icon-button sidebar-toggle"
          aria-label={sidebarOpen ? "隐藏标签栏" : "显示标签栏"}
          aria-pressed={sidebarOpen}
          title={sidebarOpen ? "隐藏标签栏" : "显示标签栏"}
          onClick={toggleSidebar}
        >
          <PanelLeft size={18} aria-hidden="true" />
        </button>
        <div className="search-control">
          <div className="search-field">
            <Search size={16} aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              value={filters.query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索文件名、路径或描述"
              aria-label="搜索素材"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          {filters.query ? (
            <button
              type="button"
              className="search-clear"
              aria-label="清空搜索内容"
              onClick={() => {
                setQuery("");
                searchRef.current?.focus();
              }}
            >
              <X size={14} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <div className="toolbar-spacer" />
        <span
          className="result-count"
          aria-label={isEmpty ? "没有符合筛选的素材" : unsortedTitle}
        >
          {isEmpty ? "0 条素材" : assets.length === allCount ? `${allCount} 条素材` : `${assets.length} / ${allCount} 条素材`}
        </span>
        <button
          type="button"
          className="button button-ghost button-compact select-all-button"
          onClick={toggleSelectAll}
          disabled={isEmpty}
          aria-pressed={allVisibleSelected}
          title={allVisibleSelected ? "取消全选当前结果" : "全选当前结果"}
          aria-label={allVisibleSelected ? "取消全选当前结果" : "全选当前结果"}
        >
          {allVisibleSelected ? (
            <Check size={15} aria-hidden="true" />
          ) : (
            <Circle size={15} aria-hidden="true" />
          )}
          <span>{allVisibleSelected ? "取消全选" : "全选当前结果"}</span>
        </button>
        <SortMenu />
        <div className="segmented view-toggle" data-light="pill" data-glass-host="" role="group" aria-label="资源显示方式">
          <GlassLens value={viewMode} />
          <button
            type="button"
            aria-label="缩略图网格"
            aria-pressed={viewMode === "grid"}
            title="缩略图网格"
            onClick={() => setViewMode("grid")}
          >
            {viewMode === "grid" && <span data-glass-highlight="" aria-hidden="true" />}
            <Grid3X3 size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="详细列表"
            aria-pressed={viewMode === "list"}
            title="详细列表"
            onClick={() => setViewMode("list")}
          >
            {viewMode === "list" && <span data-glass-highlight="" aria-hidden="true" />}
            <List size={18} aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          className={`icon-button inspector-toggle${inspectorOpen ? " is-active" : ""}`}
          aria-label="显示或隐藏素材详情与标签编辑"
          aria-pressed={inspectorOpen}
          title="素材详情与标签编辑"
          onClick={toggleInspector}
        >
          <PanelRight size={18} aria-hidden="true" />
        </button>
      </div>

      <FilterChips />

      {selectedIds.length > 0 ? (
        <div className="selection-bar" data-light="tools" role="status" aria-live="polite">
          <span className="selection-count">
            <Check size={14} aria-hidden="true" />
            {`已选择 ${selectedIds.length} 条素材`}
          </span>
          <button
            type="button"
            className="button button-secondary button-compact selection-ai"
            onClick={openAiDialog}
          >
            <Sparkles size={14} aria-hidden="true" />
            AI 整理
          </button>
          <button
            type="button"
            className="button button-secondary button-compact selection-copy"
            onClick={() => void copySelection()}
            disabled={copying}
          >
            <Copy size={14} aria-hidden="true" />
            {copying ? "正在复制…" : `复制 ${selectedIds.length} 个素材`}
          </button>
          <span className="selection-drag-hint">也可直接拖到剪辑软件</span>
          <button type="button" className="text-button" onClick={clearSelection}>
            取消选择
          </button>
          <button
            type="button"
            className="text-button selection-inspector-link"
            onClick={() => {
              if (!inspectorOpen) toggleInspector();
            }}
          >
            添加或移除标签
          </button>
        </div>
      ) : null}

      {scan.running && isEmptyWorkspace ? (
        <ScanEmptyState />
      ) : isEmptyWorkspace ? (
        <EmptyWorkspaceState />
      ) : isEmpty ? (
        <EmptyFilterState />
      ) : viewMode === "grid" ? (
        <>
          <div className="asset-scroll" ref={parentRef}>
            <div
              className="asset-virtual-space"
              style={{ height: virtualizer.getTotalSize() }}
            >
              {virtualizer.getVirtualItems().map((virtualRow) => {
                const startIndex = virtualRow.index * columns;
                const rowAssets = assets.slice(startIndex, startIndex + columns);
                return (
                  <div
                    className="asset-grid-row"
                    key={virtualRow.key}
                    style={
                      {
                        transform: `translateY(${virtualRow.start}px)`,
                        height: gridRowHeight,
                        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                        "--grid-gap": `${GRID_GAP}px`,
                        "--grid-side": `${GRID_SIDE_PADDING}px`,
                      } as CSSProperties
                    }
                  >
                    {rowAssets.map((asset, columnIndex) => (
                      <AssetCard
                        key={asset.id}
                        asset={asset}
                        index={startIndex + columnIndex}
                        selected={selectedSet.has(asset.id)}
                        tags={tagMap}
                        workspaceId={workspaceId}
                        onClick={handleClick}
                        onToggle={toggleSelection}
                        onOpen={openAsset}
                        onFavorite={toggleAssetFavorite}
                        onDragStartAsset={beginAssetDrag}
                      />
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <>
          <div
            className="asset-list-header"
            aria-hidden="true"
            style={{ paddingRight: `calc(var(--list-side) + ${scrollbarGutter}px)` }}
          >
            <span />
            <span className="list-name-heading">素材</span>
            <span>拍摄时间</span>
            <span>时长</span>
            <span>标签</span>
            <span>收藏</span>
          </div>
          <div className="asset-scroll asset-scroll-list" ref={parentRef}>
            <div
              className="asset-virtual-space"
              style={{ height: virtualizer.getTotalSize() }}
            >
              {virtualizer.getVirtualItems().map((virtualRow) => {
                const asset = assets[virtualRow.index];
                if (!asset) return null;
                return (
                  <div
                    className="asset-list-row-wrap"
                    key={virtualRow.key}
                    style={{ transform: `translateY(${virtualRow.start}px)` }}
                  >
                    <AssetListRow
                      asset={asset}
                      index={virtualRow.index}
                      selected={selectedSet.has(asset.id)}
                      tags={tagMap}
                      workspaceId={workspaceId}
                      onClick={handleClick}
                      onToggle={toggleSelection}
                      onOpen={openAsset}
                      onFavorite={toggleAssetFavorite}
                      onDragStartAsset={beginAssetDrag}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </section>
  );
});
