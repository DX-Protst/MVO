import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  AudioLines,
  Check,
  Film,
  Image as ImageIcon,
  Layers3,
  MoreHorizontal,
  Pencil,
  Plus,
  Star,
  Tag as TagIcon,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";

import { tagCounts } from "../lib/filtering";
import { useAppStore } from "../store";
import type { Tag, TagGroup } from "../types";
import { ConfirmDialog } from "./Primitives";
import { TagDialog, TagGroupDialog } from "./WorkspaceDialogs";

type DeleteRequest =
  | { kind: "group"; id: string; name: string }
  | { kind: "tag"; id: string; name: string };

function tagRowAriaLabel(tag: Tag, selected: boolean, count: number): string {
  return `${selected ? "取消筛选" : "按标签筛选"}：${tag.name} ${count}`;
}

export function TagSidebar() {
  const snapshot = useAppStore((state) => state.snapshot);
  const filters = useAppStore((state) => state.filters);
  const sidebarOpen = useAppStore((state) => state.sidebarOpen);
  const tagBusy = useAppStore((state) => state.tagBusy);
  const toggleTagFilter = useAppStore((state) => state.toggleTagFilter);
  const setTagMode = useAppStore((state) => state.setTagMode);
  const toggleUntaggedOnly = useAppStore((state) => state.toggleUntaggedOnly);
  const toggleFavoriteOnly = useAppStore((state) => state.toggleFavoriteOnly);
  const setMediaType = useAppStore((state) => state.setMediaType);
  const clearFilters = useAppStore((state) => state.clearFilters);
  const closeSidebar = useAppStore((state) => state.closeSidebar);
  const deleteTag = useAppStore((state) => state.deleteTag);
  const deleteTagGroup = useAppStore((state) => state.deleteTagGroup);
  const [groupDialog, setGroupDialog] = useState<{ group: TagGroup | null } | null>(null);
  const [tagDialog, setTagDialog] = useState<{
    tag: Tag | null;
    defaultGroupId: string | null;
  } | null>(null);
  const [deleteRequest, setDeleteRequest] = useState<DeleteRequest | null>(null);
  const [deleting, setDeleting] = useState(false);

  const assets = snapshot?.assets ?? [];
  const counts = useMemo(() => tagCounts(assets), [assets]);
  const untaggedCount = useMemo(
    () => assets.filter((asset) => asset.tagIds.length === 0).length,
    [assets],
  );
  const favoriteCount = useMemo(
    () => assets.filter((asset) => asset.isFavorite).length,
    [assets],
  );
  const typeCounts = useMemo(
    () => ({
      video: assets.filter((asset) => asset.mediaType === "video").length,
      photo: assets.filter((asset) => asset.mediaType === "photo").length,
      audio: assets.filter((asset) => asset.mediaType === "audio").length,
    }),
    [assets],
  );
  if (!snapshot) return null;
  const grouped = snapshot.tagGroups.map((group) => ({
    group,
    tags: snapshot.tags.filter((tag) => tag.groupId === group.id),
  }));
  const ungrouped = snapshot.tags.filter((tag) => tag.groupId === null);
  const filtersActive =
    filters.query.trim().length > 0 ||
    filters.selectedTagIds.length > 0 ||
    filters.untaggedOnly ||
    filters.favoriteOnly ||
    filters.mediaType !== "all";

  const confirmDelete = async () => {
    if (!deleteRequest) return;
    setDeleting(true);
    const ok =
      deleteRequest.kind === "group"
        ? await deleteTagGroup(deleteRequest.id)
        : await deleteTag(deleteRequest.id);
    setDeleting(false);
    if (ok) setDeleteRequest(null);
  };

  const renderTag = (tag: Tag) => {
    const active = filters.selectedTagIds.includes(tag.id);
    return (
      <div className={`tag-row${active ? " is-active" : ""}`} key={tag.id}>
        <button
          type="button"
          className="tag-filter-button"
          aria-pressed={active}
          aria-label={tagRowAriaLabel(tag, active, counts.get(tag.id) ?? 0)}
          onClick={() => toggleTagFilter(tag.id)}
        >
          <span
            className="tag-color-dot"
            style={{ backgroundColor: tag.color }}
            aria-hidden="true"
          />
          <span className="tag-row-name">{tag.name}</span>
          <span className="tag-count">{counts.get(tag.id) ?? 0}</span>
          {active ? <Check size={14} className="tag-row-check" aria-hidden="true" /> : null}
        </button>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              className="icon-button icon-button-quiet icon-button-tiny tag-menu-button"
              aria-label={`标签「${tag.name}」的更多操作`}
            >
              <MoreHorizontal size={15} aria-hidden="true" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content className="menu-content" sideOffset={4} align="end">
              <DropdownMenu.Item
                className="menu-item"
                onSelect={() => setTagDialog({ tag, defaultGroupId: tag.groupId })}
              >
                <Pencil size={14} aria-hidden="true" />
                编辑标签
              </DropdownMenu.Item>
              <DropdownMenu.Item
                className="menu-item menu-item-danger"
                onSelect={() =>
                  setDeleteRequest({ kind: "tag", id: tag.id, name: tag.name })
                }
              >
                <Trash2 size={14} aria-hidden="true" />
                删除标签
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
    );
  };

  return (
    <aside
      className={`sidebar-pane${sidebarOpen ? " is-open" : ""}`}
      aria-label="标签筛选"
    >
      <div className="sidebar-heading">
        <div>
          <p className="eyebrow eyebrow-tight">组织与筛选</p>
          <h2>标签</h2>
        </div>
        <div className="sidebar-heading-actions">
          <button
            type="button"
            className="icon-button"
            aria-label="新建标签"
            title="新建标签"
            onClick={() => setTagDialog({ tag: null, defaultGroupId: null })}
          >
            <Plus size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-button icon-button-quiet drawer-close"
            aria-label="关闭标签栏"
            onClick={closeSidebar}
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>
      </div>

      <nav className="filter-nav" aria-label="快速筛选">
        <button
          type="button"
          className={`filter-row${!filtersActive ? " is-active" : ""}`}
          aria-pressed={!filtersActive}
          onClick={clearFilters}
        >
          <Layers3 size={16} aria-hidden="true" />
          <span>全部素材</span>
          <span className="filter-count">{snapshot.assets.length}</span>
        </button>
        <button
          type="button"
          className={`filter-row filter-row-favorite${filters.favoriteOnly ? " is-active" : ""}`}
          aria-pressed={filters.favoriteOnly}
          onClick={toggleFavoriteOnly}
        >
          <Star
            size={16}
            fill={filters.favoriteOnly ? "currentColor" : "none"}
            aria-hidden="true"
          />
          <span>收藏</span>
          <span className="filter-count">{favoriteCount}</span>
        </button>
        <button
          type="button"
          className={`filter-row${filters.untaggedOnly ? " is-active" : ""}`}
          aria-pressed={filters.untaggedOnly}
          onClick={toggleUntaggedOnly}
        >
          <TagIcon size={16} aria-hidden="true" />
          <span>未标注</span>
          <span className="filter-count">{untaggedCount}</span>
        </button>
      </nav>

      <div className="filter-type-section">
        <p className="filter-type-heading">媒体类型</p>
        <nav className="filter-nav filter-nav-types" aria-label="按媒体类型分类">
          {(
            [
              { type: "video", label: "视频", count: typeCounts.video, Icon: Film },
              { type: "photo", label: "照片", count: typeCounts.photo, Icon: ImageIcon },
              { type: "audio", label: "音频", count: typeCounts.audio, Icon: AudioLines },
            ] as const
          ).map(({ type, label, count, Icon }) => {
            const active = filters.mediaType === type;
            return (
              <button
                key={type}
                type="button"
                className={`filter-row filter-row-type${active ? " is-active" : ""}`}
                aria-pressed={active}
                onClick={() => setMediaType(type)}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{label}</span>
                <span className="filter-count">{count}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {filters.selectedTagIds.length > 0 ? (
        <div className="tag-mode">
          <div className="segmented" role="group" aria-label="多标签匹配方式">
            <button
              type="button"
              className={filters.tagMode === "any" ? "is-active" : ""}
              aria-pressed={filters.tagMode === "any"}
              onClick={() => setTagMode("any")}
            >
              任一标签
            </button>
            <button
              type="button"
              className={filters.tagMode === "all" ? "is-active" : ""}
              aria-pressed={filters.tagMode === "all"}
              onClick={() => setTagMode("all")}
            >
              全部标签
            </button>
          </div>
          <p>
            {filters.tagMode === "all"
              ? "只显示同时带有这些标签的素材"
              : "显示带有其中任意一个标签的素材"}
          </p>
        </div>
      ) : null}

      <div className="sidebar-scroll">
        {snapshot.tagGroups.length === 0 && snapshot.tags.length === 0 ? (
          <div className="sidebar-empty">
            <div className="empty-icon empty-icon-small" aria-hidden="true">
              <TagIcon size={18} />
            </div>
            <h3>用标签整理素材</h3>
            <p>创建“景色”“人物”等标签，再把同一个标签应用到多条素材。</p>
            <button
              type="button"
              className="button button-secondary button-compact"
              onClick={() => setTagDialog({ tag: null, defaultGroupId: null })}
            >
              <Plus size={15} aria-hidden="true" />
              创建第一个标签
            </button>
          </div>
        ) : null}

        {grouped.map(({ group, tags }) => (
          <section className="tag-group" key={group.id} aria-label={`标签组 ${group.name}`}>
            <div className="tag-group-heading">
              <span
                className="tag-group-marker"
                style={{ backgroundColor: group.color }}
                aria-hidden="true"
              />
              <h3>{group.name}</h3>
              <span className="tag-group-count">{tags.length}</span>
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button
                    type="button"
                    className="icon-button icon-button-quiet icon-button-tiny"
                    aria-label={`标签组「${group.name}」的更多操作`}
                  >
                    <MoreHorizontal size={15} aria-hidden="true" />
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content className="menu-content" sideOffset={4} align="end">
                    <DropdownMenu.Item
                      className="menu-item"
                      onSelect={() => setTagDialog({ tag: null, defaultGroupId: group.id })}
                    >
                      <Plus size={14} aria-hidden="true" />
                      在此组新建标签
                    </DropdownMenu.Item>
                    <DropdownMenu.Item
                      className="menu-item"
                      onSelect={() => setGroupDialog({ group })}
                    >
                      <Pencil size={14} aria-hidden="true" />
                      编辑标签组
                    </DropdownMenu.Item>
                    <DropdownMenu.Separator className="menu-separator" />
                    <DropdownMenu.Item
                      className="menu-item menu-item-danger"
                      onSelect={() =>
                        setDeleteRequest({ kind: "group", id: group.id, name: group.name })
                      }
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      删除标签组
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            </div>
            {tags.length > 0 ? (
              <div className="tag-list">{tags.map(renderTag)}</div>
            ) : (
              <button
                type="button"
                className="tag-group-empty"
                onClick={() => setTagDialog({ tag: null, defaultGroupId: group.id })}
              >
                <Plus size={13} aria-hidden="true" />
                给这个标签组添加标签
              </button>
            )}
          </section>
        ))}

        {ungrouped.length > 0 ? (
          <section className="tag-group" aria-label="未分组标签">
            <div className="tag-group-heading">
              <h3>未分组</h3>
              <span className="tag-group-count">{ungrouped.length}</span>
            </div>
            <div className="tag-list">{ungrouped.map(renderTag)}</div>
          </section>
        ) : null}

        {snapshot.tags.length > 0 ? (
          <button
            type="button"
            className="new-group-link"
            onClick={() => setGroupDialog({ group: null })}
          >
            <Plus size={14} aria-hidden="true" />
            新建标签组
          </button>
        ) : (
          <button
            type="button"
            className="new-group-link"
            onClick={() => setGroupDialog({ group: null })}
          >
            <Plus size={14} aria-hidden="true" />
            新建标签组
          </button>
        )}
      </div>

      <p className="sidebar-hint">
        点击标签即可筛选。使用标签右侧的菜单可以重命名、改颜色或删除标签。
      </p>

      <TagGroupDialog
        open={groupDialog !== null}
        onOpenChange={(open) => {
          if (!open) setGroupDialog(null);
        }}
        group={groupDialog?.group ?? null}
      />
      <TagDialog
        open={tagDialog !== null}
        onOpenChange={(open) => {
          if (!open) setTagDialog(null);
        }}
        tag={tagDialog?.tag ?? null}
        defaultGroupId={tagDialog?.defaultGroupId ?? null}
      />
      <ConfirmDialog
        open={deleteRequest !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteRequest(null);
        }}
        title={
          deleteRequest?.kind === "group"
            ? `删除标签组「${deleteRequest.name}」？`
            : `删除标签「${deleteRequest?.name ?? ""}」？`
        }
        description={
          deleteRequest?.kind === "group"
            ? "组内的标签会保留并移到“未分组”，素材上的标签不会丢失，视频文件也不会被改动。"
            : "这个标签会从所有素材上移除；其他标签和所有视频文件都不受影响。"
        }
        confirmLabel="确认删除"
        busy={deleting || tagBusy}
        onConfirm={confirmDelete}
      />
    </aside>
  );
}
