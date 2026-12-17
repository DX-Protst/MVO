import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown, FolderOpen, FolderPlus } from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";

import { api } from "../lib/api";
import { getErrorMessage } from "../lib/format";
import { useAppStore } from "../store";
import type { Tag, TagGroup } from "../types";
import {
  ColorPalette,
  DialogShell,
  InlineError,
  TAG_COLORS,
} from "./Primitives";

function previewPath(parent: string, name: string): string {
  const trimmedParent = parent.replace(/[\\/]+$/, "");
  const trimmedName = name.trim();
  if (!trimmedParent) return "";
  if (!trimmedName) return trimmedParent;
  const separator = trimmedParent.includes("\\") ? "\\" : "/";
  return `${trimmedParent}${separator}${trimmedName}`;
}

export function NewWorkspaceDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const busy = useAppStore((state) => state.busy);
  const createProject = useAppStore((state) => state.createProject);
  const [name, setName] = useState("");
  const [parent, setParent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const nameId = useId();
  const folderId = useId();

  useEffect(() => {
    if (open) {
      setName("");
      setParent("");
      setError(null);
      setChoosing(false);
    }
  }, [open]);

  const chooseParent = async () => {
    setChoosing(true);
    try {
      const selected = await api.chooseDirectory("选择工作区所在的位置");
      if (selected) {
        setParent(selected);
        setError(null);
      }
    } catch (chooseError) {
      setError(getErrorMessage(chooseError));
    } finally {
      setChoosing(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("请给项目起一个名字。");
      return;
    }
    if (!parent) {
      setError("请选择工作区所在的位置。");
      return;
    }
    setError(null);
    const ok = await createProject(parent, trimmed);
    if (ok) onOpenChange(false);
  };

  const fullPath = previewPath(parent, name);
  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      title="新建项目工作区"
      description="MVO 会在你选择的位置创建一个普通文件夹，标签和时间轴信息保存在其中的隐藏数据目录里。"
      footer={
        <>
          <button type="button" className="button button-secondary" onClick={() => onOpenChange(false)}>
            取消
          </button>
          <button
            type="submit"
            form="new-workspace-form"
            className="button button-primary"
            disabled={busy || choosing}
          >
            <FolderPlus size={16} aria-hidden="true" />
            {busy ? "正在创建…" : "创建并打开"}
          </button>
        </>
      }
    >
      <form id="new-workspace-form" className="form-stack" onSubmit={(event) => void submit(event)}>
        <div className="field-group">
          <label htmlFor={nameId} className="field-label">
            项目名称
          </label>
          <input
            id={nameId}
            className="text-input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：冰岛环岛 · 2025"
            maxLength={80}
            autoComplete="off"
            autoFocus
            aria-describedby={`${nameId}-hint`}
          />
          <p className="field-hint" id={`${nameId}-hint`}>
            同时用作新建文件夹的名称。创建后标签、筛选和时间轴信息都会保存在这个独立项目中。
          </p>
        </div>
        <div className="field-group">
          <label htmlFor={folderId} className="field-label">
            保存位置
          </label>
          <div className="path-picker">
            <div className={`path-value${parent ? "" : " is-empty"}`} title={parent || undefined}>
              {parent || "还没有选择保存位置"}
            </div>
            <button
              type="button"
              className="button button-secondary button-compact"
              onClick={() => void chooseParent()}
              disabled={choosing || busy}
            >
              <FolderOpen size={15} aria-hidden="true" />
              {choosing ? "正在选择…" : "选择文件夹"}
            </button>
          </div>
          <p className="field-hint" id={folderId}>
            可以选本机硬盘，也可以选移动硬盘或 U 盘。素材可以直接放进创建好的文件夹。
          </p>
        </div>
        {fullPath ? (
          <div className="new-workspace-preview" aria-label="将创建的工作区">
            <span>将创建</span>
            <code>{fullPath}</code>
          </div>
        ) : null}
        {error ? <InlineError message={error} /> : null}
      </form>
    </DialogShell>
  );
}

interface TagGroupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  group?: TagGroup | null;
}

export function TagGroupDialog({ open, onOpenChange, group = null }: TagGroupDialogProps) {
  const tagBusy = useAppStore((state) => state.tagBusy);
  const createTagGroup = useAppStore((state) => state.createTagGroup);
  const updateTagGroup = useAppStore((state) => state.updateTagGroup);
  const [name, setName] = useState("");
  const [color, setColor] = useState(TAG_COLORS[0].value);
  const [error, setError] = useState<string | null>(null);
  const nameId = useId();
  const editing = Boolean(group);

  useEffect(() => {
    if (open) {
      setName(group?.name ?? "");
      setColor(group?.color ?? TAG_COLORS[0].value);
      setError(null);
    }
  }, [open, group]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("请填写标签组名称。");
      return;
    }
    const ok = group
      ? await updateTagGroup({ id: group.id, name: name.trim(), color })
      : await createTagGroup({ name: name.trim(), color });
    if (ok) onOpenChange(false);
  };

  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? "编辑标签组" : "新建标签组"}
      description="标签组只负责组织标签，例如把“景色”“人物”放在“画面”组里。删除标签组不会删除其中的标签。"
      size="sm"
      footer={
        <>
          <button type="button" className="button button-secondary" onClick={() => onOpenChange(false)}>
            取消
          </button>
          <button
            type="submit"
            form="tag-group-form"
            className="button button-primary"
            disabled={tagBusy}
          >
            {tagBusy ? "正在保存…" : editing ? "保存修改" : "创建标签组"}
          </button>
        </>
      }
    >
      <form id="tag-group-form" className="form-stack" onSubmit={(event) => void submit(event)}>
        <div className="field-group">
          <label htmlFor={nameId} className="field-label">
            标签组名称
          </label>
          <input
            id={nameId}
            className="text-input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：场景"
            maxLength={40}
            autoComplete="off"
            autoFocus
          />
        </div>
        <div className="field-group">
          <span className="field-label">标识颜色</span>
          <ColorPalette value={color} onChange={setColor} />
        </div>
        {error ? <InlineError message={error} /> : null}
      </form>
    </DialogShell>
  );
}

interface TagDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tag?: Tag | null;
  defaultGroupId?: string | null;
}

export function TagDialog({
  open,
  onOpenChange,
  tag = null,
  defaultGroupId = null,
}: TagDialogProps) {
  const tagBusy = useAppStore((state) => state.tagBusy);
  const snapshot = useAppStore((state) => state.snapshot);
  const createTag = useAppStore((state) => state.createTag);
  const updateTag = useAppStore((state) => state.updateTag);
  const [name, setName] = useState("");
  const [groupId, setGroupId] = useState("");
  const [color, setColor] = useState(TAG_COLORS[0].value);
  const [error, setError] = useState<string | null>(null);
  const nameId = useId();
  const groupSelectId = useId();
  const editing = Boolean(tag);
  const groups = snapshot?.tagGroups ?? [];
  const selectedGroup = groups.find((group) => group.id === groupId) ?? null;

  useEffect(() => {
    if (open) {
      setName(tag?.name ?? "");
      setGroupId(tag?.groupId ?? defaultGroupId ?? "");
      setColor(tag?.color ?? TAG_COLORS[(snapshot?.tags.length ?? 0) % TAG_COLORS.length].value);
      setError(null);
    }
  }, [open, tag, defaultGroupId, snapshot?.tags.length]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("请填写标签名称。");
      return;
    }
    const payload = {
      name: name.trim(),
      color,
      groupId: groupId || null,
    };
    const ok = tag
      ? await updateTag({ id: tag.id, ...payload })
      : await createTag(payload);
    if (ok) onOpenChange(false);
  };

  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? "编辑标签" : "新建标签"}
      description="标签可以同时应用到任意多条素材。一个素材可以带多个标签，同一标签组内的标签也不互斥。"
      size="sm"
      footer={
        <>
          <button type="button" className="button button-secondary" onClick={() => onOpenChange(false)}>
            取消
          </button>
          <button
            type="submit"
            form="tag-form"
            className="button button-primary"
            disabled={tagBusy}
          >
            {tagBusy ? "正在保存…" : editing ? "保存修改" : "创建标签"}
          </button>
        </>
      }
    >
      <form id="tag-form" className="form-stack" onSubmit={(event) => void submit(event)}>
        <div className="field-group">
          <label htmlFor={nameId} className="field-label">
            标签名称
          </label>
          <input
            id={nameId}
            className="text-input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：景色"
            maxLength={40}
            autoComplete="off"
            autoFocus
          />
        </div>
        <div className="field-group">
          <label htmlFor={groupSelectId} className="field-label">
            所属标签组
          </label>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                id={groupSelectId}
                type="button"
                className="select-menu-trigger"
                aria-label={`所属标签组：${selectedGroup?.name ?? "未分组"}`}
              >
                <span
                  className={`select-menu-value${selectedGroup ? "" : " is-placeholder"}`}
                >
                  {selectedGroup?.name ?? "未分组"}
                </span>
                <ChevronDown size={16} aria-hidden="true" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                className="menu-content tag-group-select-menu"
                sideOffset={6}
                align="start"
                collisionPadding={10}
                style={{ width: "var(--radix-dropdown-menu-trigger-width)" }}
              >
                <DropdownMenu.Label className="menu-label">
                  所属标签组
                </DropdownMenu.Label>
                <DropdownMenu.RadioGroup
                  value={groupId || "__mvo_ungrouped__"}
                  onValueChange={(value) =>
                    setGroupId(value === "__mvo_ungrouped__" ? "" : value)
                  }
                >
                  <DropdownMenu.RadioItem className="menu-item" value="__mvo_ungrouped__">
                    <span
                      className="select-menu-option-dot"
                      style={{ backgroundColor: "var(--text-tertiary)" }}
                      aria-hidden="true"
                    />
                    <span>未分组</span>
                    <DropdownMenu.ItemIndicator className="menu-check">
                      <Check size={15} aria-hidden="true" />
                    </DropdownMenu.ItemIndicator>
                  </DropdownMenu.RadioItem>
                  {groups.map((group) => (
                    <DropdownMenu.RadioItem
                      className="menu-item"
                      key={group.id}
                      value={group.id}
                    >
                      <span
                        className="select-menu-option-dot"
                        style={{ backgroundColor: group.color }}
                        aria-hidden="true"
                      />
                      <span>{group.name}</span>
                      <DropdownMenu.ItemIndicator className="menu-check">
                        <Check size={15} aria-hidden="true" />
                      </DropdownMenu.ItemIndicator>
                    </DropdownMenu.RadioItem>
                  ))}
                </DropdownMenu.RadioGroup>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
        <div className="field-group">
          <span className="field-label">标签颜色</span>
          <ColorPalette value={color} onChange={setColor} />
        </div>
        {error ? <InlineError message={error} /> : null}
      </form>
    </DialogShell>
  );
}
