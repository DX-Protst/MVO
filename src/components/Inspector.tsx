import * as Popover from "@radix-ui/react-popover";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clock3,
  Copy,
  ExternalLink,
  FolderSearch,
  Info,
  MousePointerClick,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Tags,
  WifiOff,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import {
  commonTagIds,
  splitSelected,
  tagsById as makeTagsById,
  timelineEligible,
} from "../lib/filtering";
import {
  codecLabel,
  formatDateTime,
  formatDateTimeSeconds,
  formatDuration,
  formatFileSize,
  mediaTypeLabel,
  resolutionLabel,
  statusLabel,
  timeSourceLabel,
} from "../lib/format";
import { useAppStore } from "../store";
import type { Asset, Tag } from "../types";
import { Thumbnail } from "./Thumbnail";
import { TagPill } from "./Primitives";

interface TagPickerProps {
  label: string;
  assignedEverywhere: Set<string>;
  onAdd: (tagId: string) => Promise<boolean>;
  tagBusy: boolean;
}

function TagPicker({ label, assignedEverywhere, onAdd, tagBusy }: TagPickerProps) {
  const snapshot = useAppStore((state) => state.snapshot);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  if (!snapshot) return null;
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const matches = (tag: Tag) =>
    !normalizedQuery || tag.name.toLocaleLowerCase().includes(normalizedQuery);
  const groups = snapshot.tagGroups.map((group) => ({
    id: group.id,
    name: group.name,
    tags: snapshot.tags.filter((tag) => tag.groupId === group.id && matches(tag)),
  }));
  const ungrouped = snapshot.tags.filter((tag) => tag.groupId === null && matches(tag));
  const hasResults = groups.some((group) => group.tags.length > 0) || ungrouped.length > 0;

  const renderOption = (tag: Tag) => {
    const applied = assignedEverywhere.has(tag.id);
    return (
      <button
        type="button"
        key={tag.id}
        className={`tag-picker-option${applied ? " is-applied" : ""}`}
        disabled={applied || tagBusy}
        onClick={() => void onAdd(tag.id)}
        aria-label={
          applied
            ? `${tag.name} 已添加到所有所选素材`
            : `添加标签 ${tag.name}`
        }
      >
        <span
          className="tag-color-dot"
          style={{ backgroundColor: tag.color }}
          aria-hidden="true"
        />
        <span className="tag-picker-option-name">{tag.name}</span>
        {applied ? (
          <Check size={15} aria-hidden="true" />
        ) : (
          <Plus size={15} aria-hidden="true" />
        )}
      </button>
    );
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button type="button" className="button button-secondary button-compact">
          <Plus size={15} aria-hidden="true" />
          添加标签
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="popover-content tag-picker-content"
          sideOffset={6}
          align="start"
          collisionPadding={12}
        >
          <div className="tag-picker-head">
            <strong>{`为${label}添加标签`}</strong>
            <button
              type="button"
              className="icon-button icon-button-quiet icon-button-small"
              aria-label="关闭标签选择器"
              onClick={() => setOpen(false)}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
          <div className="tag-picker-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="筛选标签"
              aria-label="筛选可添加的标签"
              autoFocus
              autoComplete="off"
            />
          </div>
          <div className="tag-picker-list">
            {snapshot.tags.length === 0 ? (
              <p className="tag-picker-empty">
                还没有标签。请先从左侧标签栏创建一个标签。
              </p>
            ) : !hasResults ? (
              <p className="tag-picker-empty">{`没有匹配“${query.trim()}”的标签。`}</p>
            ) : (
              <>
                {groups.map((group) =>
                  group.tags.length > 0 ? (
                    <div className="tag-picker-group" key={group.id}>
                      <span className="tag-picker-group-name" data-no-translate="">{group.name}</span>
                      {group.tags.map(renderOption)}
                    </div>
                  ) : null,
                )}
                {ungrouped.length > 0 ? (
                  <div className="tag-picker-group">
                    <span className="tag-picker-group-name">未分组</span>
                    {ungrouped.map(renderOption)}
                  </div>
                ) : null}
              </>
            )}
          </div>
          <p className="tag-picker-footnote">
            添加标签不会移除素材上已有的其他标签。
          </p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ProjectOverview() {
  const snapshot = useAppStore((state) => state.snapshot);
  if (!snapshot) return null;
  const missing = snapshot.assets.filter((asset) => asset.status === "missing").length;
  const invalid = snapshot.assets.filter((asset) => asset.status === "invalid").length;
  const onTimeline = snapshot.assets.filter(
    (asset) => timelineEligible(asset),
  ).length;
  const labelled = snapshot.assets.filter((asset) => asset.tagIds.length > 0).length;
  return (
    <div className="inspector-body">
      <div className="overview-intro">
        <h3>{snapshot.workspace.name}</h3>
        <p className="overview-path">{snapshot.workspace.path}</p>
        <p className="overview-scan-time">
          <Clock3 size={13} aria-hidden="true" />
          {snapshot.workspace.lastScannedAtMs
            ? `上次整理 ${formatDateTime(snapshot.workspace.lastScannedAtMs)}`
            : "尚未完成第一次整理"}
        </p>
      </div>
      <dl className="overview-grid">
        <div>
          <dt>素材总数</dt>
          <dd>{snapshot.assets.length}</dd>
        </div>
        <div>
          <dt>时间轴</dt>
          <dd>{onTimeline}</dd>
        </div>
        <div>
          <dt>已标注</dt>
          <dd>{labelled}</dd>
        </div>
        <div>
          <dt>标签</dt>
          <dd>{snapshot.tags.length}</dd>
        </div>
      </dl>
      {missing > 0 || invalid > 0 ? (
        <div className="overview-warning">
          <AlertTriangle size={15} aria-hidden="true" />
          <span>
            {missing > 0 ? `${missing} 条缺失` : ""}
            {missing > 0 && invalid > 0 ? " · " : ""}
            {invalid > 0 ? `${invalid} 条无法识别` : ""}
            ，标签仍会保留。
          </span>
        </div>
      ) : null}
      <div className="overview-help">
        <details open>
          <summary>
            <MousePointerClick size={16} aria-hidden="true" />
            选择一个素材
            <ChevronDown size={14} aria-hidden="true" />
          </summary>
          <p>单击选择；按住 Ctrl / ⌘ 点击多选，按住 Shift 点击可连续选择。也可以使用工具栏的“全选当前结果”批量打标签。</p>
        </details>
        <details>
          <summary>
            <Tags size={16} aria-hidden="true" />
            标签只属于项目
            <ChevronDown size={14} aria-hidden="true" />
          </summary>
          <p>标签和缩略图记录在项目的隐藏数据目录中，不会写回原始文件，也不会改变文件名。</p>
        </details>
        <details>
          <summary>
            <ShieldCheck size={16} aria-hidden="true" />
            素材保持原样
            <ChevronDown size={14} aria-hidden="true" />
          </summary>
          <p>软件不会移动、转码或删除原始素材。需要打开时，会把文件交给系统默认应用。</p>
        </details>
      </div>
    </div>
  );
}

function SingleInspector({ asset }: { asset: Asset }) {
  const snapshot = useAppStore((state) => state.snapshot);
  const tagBusy = useAppStore((state) => state.tagBusy);
  const applyTags = useAppStore((state) => state.applyTags);
  const openAsset = useAppStore((state) => state.openAsset);
  const revealAsset = useAppStore((state) => state.revealAsset);
  const rebuildThumbnail = useAppStore((state) => state.rebuildThumbnail);
  const toggleAssetFavorite = useAppStore((state) => state.toggleAssetFavorite);
  const renameAsset = useAppStore((state) => state.renameAsset);
  const setAssetDescription = useAppStore((state) => state.setAssetDescription);
  const openAiDialog = useAppStore((state) => state.openAiDialog);
  const scanning = useAppStore((state) => state.scan.running);
  const [rebuildingThumb, setRebuildingThumb] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState(asset.name);
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [descriptionDraft, setDescriptionDraft] = useState(asset.description);
  const [descriptionBusy, setDescriptionBusy] = useState(false);
  useEffect(() => {
    setRenaming(false);
    setRenameDraft(asset.name);
    setRenameError(null);
  }, [asset.id, asset.name]);
  useEffect(() => {
    setDescriptionDraft(asset.description);
  }, [asset.id, asset.description]);
  if (!snapshot) return null;
  const tagMap = makeTagsById(snapshot.tags);
  const assigned = asset.tagIds
    .map((tagId) => tagMap.get(tagId))
    .filter((tag): tag is Tag => Boolean(tag));
  const assignedSet = new Set(asset.tagIds);
  const sourceLabel = timeSourceLabel(asset.timeSource);
  const canOpen = asset.status === "ready";
  const descriptionDirty = descriptionDraft.trim() !== asset.description;
  const descriptionCount = Array.from(descriptionDraft).length;
  const saveDescription = async () => {
    if (descriptionBusy || !descriptionDirty) return;
    setDescriptionBusy(true);
    const ok = await setAssetDescription(asset.id, descriptionDraft);
    setDescriptionBusy(false);
    if (ok) setDescriptionDraft(descriptionDraft.trim());
  };
  const submitRename = async () => {
    const trimmed = renameDraft.trim();
    if (!trimmed) {
      setRenameError("文件名不能为空。");
      return;
    }
    if (trimmed === asset.name) {
      setRenaming(false);
      setRenameError(null);
      return;
    }
    setRenameBusy(true);
    const ok = await renameAsset(asset.id, trimmed);
    setRenameBusy(false);
    if (ok) {
      setRenaming(false);
      setRenameError(null);
    }
  };
  return (
    <div className="inspector-body">
      <div className="inspector-preview">
        <Thumbnail
          asset={asset}
          workspaceId={snapshot.workspace.id}
          alt={`素材“${asset.name}”的缩略图`}
          className="inspector-preview-image"
        />
        {asset.status !== "ready" ? (
          <span className={`inspector-preview-status status-${asset.status}`}>
            {asset.status === "missing" ? (
              <WifiOff size={15} aria-hidden="true" />
            ) : (
              <AlertTriangle size={15} aria-hidden="true" />
            )}
            {statusLabel(asset.status)}
          </span>
        ) : null}
      </div>
      <div className="inspector-title">
        <h3>{asset.name}</h3>
        <p>{asset.folder ? <span data-no-translate="">{asset.folder}</span> : "工作区根目录"}</p>
      </div>
      {renaming ? (
        <form
          className="rename-form"
          onSubmit={(event) => {
            event.preventDefault();
            void submitRename();
          }}
        >
          <label htmlFor={`rename-asset-${asset.id}`}>文件名（包含扩展名）</label>
          <div className="rename-input-row">
            <input
              id={`rename-asset-${asset.id}`}
              value={renameDraft}
              onChange={(event) => {
                setRenameDraft(event.target.value);
                setRenameError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setRenaming(false);
                  setRenameDraft(asset.name);
                  setRenameError(null);
                }
              }}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              disabled={renameBusy}
              aria-invalid={Boolean(renameError)}
              aria-describedby={renameError ? `rename-error-${asset.id}` : undefined}
            />
            <button
              type="submit"
              className="button button-primary button-compact"
              disabled={renameBusy || scanning}
            >
              {renameBusy ? "正在重命名…" : "保存"}
            </button>
            <button
              type="button"
              className="button button-ghost button-compact"
              disabled={renameBusy}
              onClick={() => {
                setRenaming(false);
                setRenameDraft(asset.name);
                setRenameError(null);
              }}
            >
              取消
            </button>
          </div>
          {renameError ? (
            <p className="rename-error" id={`rename-error-${asset.id}`} role="alert">
              {renameError}
            </p>
          ) : (
            <p className="rename-hint">扩展名保持不变；原标签、收藏和时间轴位置不会丢失。</p>
          )}
        </form>
      ) : null}
      <div className="inspector-actions">
        <button
          type="button"
          className="button button-primary"
          disabled={!canOpen}
          onClick={() => void openAsset(asset.id)}
          title={canOpen ? "用系统默认播放器打开" : "当前文件不可用"}
        >
          <ExternalLink size={15} aria-hidden="true" />
          用系统播放器打开
        </button>
        <button
          type="button"
          className="button button-secondary button-compact"
          onClick={() => void revealAsset(asset.id)}
          disabled={asset.status === "invalid"}
          title="在系统文件管理器中显示文件"
        >
          <FolderSearch size={15} aria-hidden="true" />
          显示文件
        </button>
        <button
          type="button"
          className={`button button-secondary button-compact${asset.isFavorite ? " is-favorite" : ""}`}
          aria-pressed={asset.isFavorite}
          onClick={() => void toggleAssetFavorite(asset.id)}
        >
          <Star
            size={15}
            fill={asset.isFavorite ? "currentColor" : "none"}
            aria-hidden="true"
          />
          {asset.isFavorite ? "已收藏" : "收藏"}
        </button>
        <button
          type="button"
          className="button button-ghost button-compact"
          disabled={asset.status === "missing" || scanning}
          title={scanning ? "正在整理素材，请稍后再重命名" : "修改文件名"}
          onClick={() => {
            setRenameDraft(asset.name);
            setRenameError(null);
            setRenaming(true);
          }}
        >
          <Pencil size={14} aria-hidden="true" />
          重命名
        </button>
        {asset.status === "ready" &&
        !asset.thumbnailAvailable &&
        asset.mediaType !== "audio" ? (
          <button
            type="button"
            className="button button-ghost button-compact"
            disabled={rebuildingThumb}
            onClick={() => {
              setRebuildingThumb(true);
              void rebuildThumbnail(asset.id).finally(() => setRebuildingThumb(false));
            }}
            title="使用本机 FFmpeg 重新尝试生成缩略图"
          >
            <RefreshCw
              size={14}
              className={rebuildingThumb ? "spin" : ""}
              aria-hidden="true"
            />
            {rebuildingThumb ? "正在生成…" : "重新生成缩略图"}
          </button>
        ) : null}
      </div>
      {asset.status === "missing" ? (
        <div className="info-banner info-banner-warning">
          <WifiOff size={16} aria-hidden="true" />
          <p>
            文件已不在工作区中。标签和时间轴记录会保留；把文件放回同样位置后重新扫描即可恢复。
          </p>
        </div>
      ) : null}
      {asset.status === "invalid" ? (
        <div className="info-banner info-banner-danger">
          <AlertTriangle size={16} aria-hidden="true" />
          <p>
            <strong>无法读取这个文件</strong>
            <span>{asset.error || "文件格式不受支持或文件已损坏。"}</span>
          </p>
        </div>
      ) : null}

      <section className="inspector-section description-section" aria-labelledby="inspector-description-heading">
        <div className="inspector-section-heading">
          <h4 id="inspector-description-heading">描述</h4>
          {asset.descriptionSource !== "none" ? (
            <span className={`description-source description-source-${asset.descriptionSource}`}>
              {asset.descriptionSource === "ai" ? "AI 生成" : "手动编辑"}
            </span>
          ) : null}
        </div>
        <label className="sr-only" htmlFor={`asset-description-${asset.id}`}>
          素材描述
        </label>
        <textarea
          id={`asset-description-${asset.id}`}
          className="description-input"
          value={descriptionDraft}
          onChange={(event) => setDescriptionDraft(Array.from(event.target.value).slice(0, 100).join(""))}
          placeholder="用一句话记下画面或声音的内容，方便以后快速挑选重点。"
          rows={3}
          aria-describedby={`description-hint-${asset.id}`}
          disabled={descriptionBusy}
        />
        <div className="description-footer">
          <span id={`description-hint-${asset.id}`} className="description-count">
            {descriptionCount}/100
          </span>
          <div className="description-actions">
            <button
              type="button"
              className="button button-ghost button-compact"
              onClick={openAiDialog}
              disabled={asset.status !== "ready" || scanning}
              title={asset.status === "ready" ? "用 AI 生成描述和标签" : "这个素材当前不可用"}
            >
              <Sparkles size={14} aria-hidden="true" />
              AI 整理
            </button>
            {descriptionDirty ? (
              <>
                <button
                  type="button"
                  className="button button-ghost button-compact"
                  onClick={() => setDescriptionDraft(asset.description)}
                  disabled={descriptionBusy}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="button button-primary button-compact"
                  onClick={() => void saveDescription()}
                  disabled={descriptionBusy}
                >
                  {descriptionBusy ? "正在保存…" : "保存描述"}
                </button>
              </>
            ) : null}
          </div>
        </div>
      </section>

      <section className="inspector-section" aria-labelledby="inspector-tags-heading">
        <div className="inspector-section-heading">
          <h4 id="inspector-tags-heading">标签</h4>
          <span className="section-count">{assigned.length}</span>
        </div>
        <div className="inspector-tags">
          {assigned.length === 0 ? (
            <p className="tags-empty">这个素材还没有标签。</p>
          ) : (
            assigned.map((tag) => (
              <TagPill
                key={tag.id}
                tag={tag}
                disabled={tagBusy}
                onRemove={() => void applyTags([], [tag.id])}
              />
            ))
          )}
        </div>
        <TagPicker
          label="这个素材"
          assignedEverywhere={assignedSet}
          onAdd={(tagId) => applyTags([tagId], [])}
          tagBusy={tagBusy}
        />
      </section>

      <section className="inspector-section" aria-labelledby="inspector-info-heading">
        <div className="inspector-section-heading">
          <h4 id="inspector-info-heading">文件信息</h4>
        </div>
        <dl className="detail-list">
          <div>
            <dt>媒体类型</dt>
            <dd>{mediaTypeLabel(asset.mediaType)}</dd>
          </div>
          <div>
            <dt>拍摄时间</dt>
            <dd>
              <span>{formatDateTimeSeconds(asset.captureTimeMs)}</span>
              <span className={`time-source-badge time-source-${asset.timeSource}`}>
                {sourceLabel}
              </span>
              {asset.timezoneInferred ? (
                <span className="timezone-note">时区为推断</span>
              ) : null}
            </dd>
          </div>
          <div>
            <dt>时长</dt>
            <dd>{asset.mediaType === "photo" ? "-" : formatDuration(asset.durationMs)}</dd>
          </div>
          <div>
            <dt>分辨率</dt>
            <dd>{resolutionLabel(asset.width, asset.height)}</dd>
          </div>
          <div>
            <dt>编码</dt>
            <dd>{codecLabel(asset.videoCodec)}</dd>
          </div>
          <div>
            <dt>文件大小</dt>
            <dd>{formatFileSize(asset.fileSize)}</dd>
          </div>
          <div className="detail-path-row">
            <dt>相对位置</dt>
            <dd>
              <code>{asset.relativePath}</code>
            </dd>
          </div>
        </dl>
      </section>
      {asset.captureTimeRaw ? (
        <details className="raw-details">
          <summary>查看原始时间记录</summary>
          <code>{asset.captureTimeRaw}</code>
        </details>
      ) : null}
    </div>
  );
}

function MultiInspector({ assets }: { assets: Asset[] }) {
  const snapshot = useAppStore((state) => state.snapshot);
  const selectedIds = useAppStore((state) => state.selectedIds);
  const tagBusy = useAppStore((state) => state.tagBusy);
  const applyTags = useAppStore((state) => state.applyTags);
  const copySelectedAssets = useAppStore((state) => state.copySelectedAssets);
  const [copying, setCopying] = useState(false);
  if (!snapshot) return null;
  const tagMap = makeTagsById(snapshot.tags);
  const common = commonTagIds(assets)
    .map((tagId) => tagMap.get(tagId))
    .filter((tag): tag is Tag => Boolean(tag));
  const commonSet = new Set(common.map((tag) => tag.id));
  const union = new Set(assets.flatMap((asset) => asset.tagIds));
  const partialCount = [...union].filter((tagId) => !commonSet.has(tagId)).length;
  const preview = assets.slice(0, 3);
  const issues = assets.filter((asset) => asset.status !== "ready").length;
  return (
    <div className="inspector-body">
      <div className="multi-preview" aria-hidden="true">
        {preview.map((asset) => (
          <div className="multi-preview-item" key={asset.id}>
            <Thumbnail asset={asset} workspaceId={snapshot.workspace.id} />
          </div>
        ))}
        {assets.length > preview.length ? (
          <span className="multi-preview-more">+{assets.length - preview.length}</span>
        ) : null}
      </div>
      <p className="multi-caption">
        {issues > 0
          ? `将对这 ${assets.length} 条素材同时应用标签修改。其中 ${issues} 条当前不可用，标签仍可编辑。`
          : `将对这 ${assets.length} 条素材同时应用标签修改。`}
      </p>
      <button
        type="button"
        className="button button-secondary button-compact multi-copy-button"
        disabled={copying}
        onClick={() => {
          setCopying(true);
          void copySelectedAssets().finally(() => setCopying(false));
        }}
      >
        <Copy size={14} aria-hidden="true" />
        {copying ? "正在复制…" : `复制这 ${assets.length} 个素材`}
      </button>
      {assets.length > 1 ? (
        <div className="multi-names">
          {assets.slice(0, 4).map((asset) => (
            <span key={asset.id}>{asset.name}</span>
          ))}
          {assets.length > 4 ? <em>{`等 ${assets.length} 条`}</em> : null}
        </div>
      ) : null}
      <section className="inspector-section" aria-labelledby="batch-tags-heading">
        <div className="inspector-section-heading">
          <h4 id="batch-tags-heading">共同标签</h4>
          <span className="section-count">{common.length}</span>
        </div>
        <div className="inspector-tags">
          {common.length === 0 ? (
            <p className="tags-empty">所选的素材没有共同标签。</p>
          ) : (
            common.map((tag) => (
              <TagPill
                key={tag.id}
                tag={tag}
                disabled={tagBusy}
                onRemove={() => void applyTags([], [tag.id])}
              />
            ))
          )}
        </div>
        <TagPicker
          key={selectedIds.join(":")}
          label={`所选的 ${assets.length} 条素材`}
          assignedEverywhere={new Set(common.map((tag) => tag.id))}
          onAdd={(tagId) => applyTags([tagId], [])}
          tagBusy={tagBusy}
        />
        {partialCount > 0 ? (
          <p className="partial-note">
            {`另有 ${partialCount} 个标签只应用在部分所选素材上。修改这些标签请单独选择对应素材。`}
          </p>
        ) : null}
        <div className="info-banner info-banner-neutral">
          <Info size={15} aria-hidden="true" />
          <p>
            {`添加标签不会移除已有标签；点击标签上的 × 会把它从全部 ${assets.length} 条所选素材上移除。`}
          </p>
        </div>
      </section>
    </div>
  );
}

export function Inspector() {
  const snapshot = useAppStore((state) => state.snapshot);
  const selectedIds = useAppStore((state) => state.selectedIds);
  const inspectorOpen = useAppStore((state) => state.inspectorOpen);
  const closeInspector = useAppStore((state) => state.closeInspector);
  const byId = useMemo(() => new Map(snapshot?.assets.map(asset => [asset.id, asset])), [snapshot?.assets]);
  const selected = useMemo(() => splitSelected(selectedIds, byId), [selectedIds, byId]);
  const heading =
    selected.length === 0
      ? "项目概览"
      : selected.length === 1
        ? "素材详情"
        : `已选 ${selected.length} 项`;
  return (
    <aside
      className={`inspector-pane${inspectorOpen ? " is-open" : ""}`}
      aria-label="素材详情与标签编辑"
    >
      <div className="inspector-head">
        <h2>{heading}</h2>
        <button
          type="button"
          className="icon-button icon-button-quiet drawer-close"
          aria-label="关闭详情栏"
          onClick={closeInspector}
        >
          <X size={17} aria-hidden="true" />
        </button>
      </div>
      <div className="inspector-scroll">
        {selected.length === 0 ? (
          <ProjectOverview />
        ) : selected.length === 1 ? (
          <SingleInspector asset={selected[0]} />
        ) : (
          <MultiInspector assets={selected} />
        )}
      </div>
    </aside>
  );
}
