import * as Dialog from "@radix-ui/react-dialog";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Info,
  Settings,
  X,
} from "lucide-react";
import type { ReactNode } from "react";

import { useAppStore } from "../store";
import type { Tag } from "../types";

export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg
      className="logo-mark"
      width={size}
      height={size}
      viewBox="0 0 40 40"
      role="img"
      aria-label="MVO"
    >
      <rect x="1" y="1" width="38" height="38" rx="11" fill="#0B2B2A" />
      <rect x="1.5" y="1.5" width="37" height="37" rx="10.5" fill="none" stroke="#1F4A46" />
      <rect x="8" y="9" width="15" height="14" rx="2.4" fill="#DFF5EF" />
      <path d="M14 12.4v7.2l6.2-3.6z" fill="#0D9488" />
      <rect x="8" y="26.2" width="16" height="2" rx="1" fill="#5BC8B7" />
      <rect x="25.6" y="26.2" width="6.4" height="2" rx="1" fill="#2A5D58" />
      <rect x="8" y="30" width="9" height="2" rx="1" fill="#2A5D58" />
      <rect x="18.8" y="30" width="13.2" height="2" rx="1" fill="#5BC8B7" />
      <rect x="23.4" y="7.4" width="1.6" height="25" rx="0.8" fill="#FF8A4C" />
      <circle cx="24.2" cy="6.5" r="2.7" fill="#FF8A4C" />
      <circle cx="24.2" cy="6.5" r="0.9" fill="#0B2B2A" />
    </svg>
  );
}

export function SettingsButton() {
  const openSettings = useAppStore((state) => state.openSettings);
  return (
    <button
      type="button"
      className="icon-button"
      aria-label="打开设置"
      title="设置：外观与界面语言"
      onClick={openSettings}
    >
      <Settings size={17} aria-hidden="true" />
    </button>
  );
}

export function Toaster() {
  const toasts = useAppStore((state) => state.toasts);
  const dismiss = useAppStore((state) => state.dismissToast);
  return (
    <section className="toast-region" aria-label="通知">
      {toasts.map((toast) => {
        const Icon =
          toast.tone === "error"
            ? AlertCircle
            : toast.tone === "success"
              ? CheckCircle2
              : Info;
        return (
          <div
            key={toast.id}
            className={`toast toast-${toast.tone}`}
            role={toast.tone === "error" ? "alert" : "status"}
          >
            <Icon size={17} aria-hidden="true" />
            <span className="toast-text">{toast.message}</span>
            <button
              type="button"
              className="toast-close"
              aria-label="关闭通知"
              onClick={() => dismiss(toast.id)}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </section>
  );
}

interface DialogShellProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg";
}

export function DialogShell({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = "md",
}: DialogShellProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className={`dialog-content dialog-${size}`}>
          <div className="dialog-header">
            <div>
              <Dialog.Title className="dialog-title">{title}</Dialog.Title>
              {description ? (
                <Dialog.Description className="dialog-description">
                  {description}
                </Dialog.Description>
              ) : null}
            </div>
            <Dialog.Close asChild>
              <button type="button" className="icon-button icon-button-quiet" aria-label="关闭对话框">
                <X size={17} aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>
          <div className="dialog-body">{children}</div>
          {footer ? <div className="dialog-footer">{footer}</div> : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  busy = false,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <DialogShell
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <button type="button" className="button button-secondary" onClick={() => onOpenChange(false)}>
            取消
          </button>
          <button
            type="button"
            className="button button-danger"
            disabled={busy}
            onClick={() => void onConfirm()}
          >
            <AlertTriangle size={16} aria-hidden="true" />
            {busy ? "正在处理…" : confirmLabel}
          </button>
        </>
      }
    >
      <p className="confirm-note">此操作会立即生效，但不会修改或删除任何原始视频文件。</p>
    </DialogShell>
  );
}

export const TAG_COLORS = [
  { value: "#0d9488", label: "青绿" },
  { value: "#2563eb", label: "海蓝" },
  { value: "#7c3aed", label: "紫罗兰" },
  { value: "#c026d3", label: "洋红" },
  { value: "#dc2626", label: "朱红" },
  { value: "#ea580c", label: "橙" },
  { value: "#ca8a04", label: "金黄" },
  { value: "#65a30d", label: "草绿" },
  { value: "#0891b2", label: "湖蓝" },
  { value: "#64748b", label: "岩灰" },
];

export function ColorPalette({
  value,
  onChange,
}: {
  value: string;
  onChange: (color: string) => void;
}) {
  return (
    <div className="color-palette" role="group" aria-label="标签颜色">
      {TAG_COLORS.map((color) => (
        <button
          key={color.value}
          type="button"
          className={`color-swatch${value.toLowerCase() === color.value ? " is-selected" : ""}`}
          style={{ backgroundColor: color.value }}
          aria-label={`${color.label} ${color.value}`}
          aria-pressed={value.toLowerCase() === color.value}
          onClick={() => onChange(color.value)}
        >
          {value.toLowerCase() === color.value ? (
            <Check size={14} strokeWidth={3} aria-hidden="true" />
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function TagPill({
  tag,
  onRemove,
  disabled = false,
}: {
  tag: Tag;
  onRemove?: () => void;
  disabled?: boolean;
}) {
  return (
    <span
      className={`tag-pill${onRemove ? " has-remove" : ""}`}
      style={{ "--tag-color": tag.color } as React.CSSProperties}
    >
      <span className="tag-pill-dot" aria-hidden="true" />
      <span className="tag-pill-name">{tag.name}</span>
      {onRemove ? (
        <button
          type="button"
          className="tag-pill-remove"
          aria-label={`移除标签 ${tag.name}`}
          disabled={disabled}
          onClick={onRemove}
        >
          <X size={12} aria-hidden="true" />
        </button>
      ) : null}
    </span>
  );
}

export function InlineError({ message }: { message: string }) {
  return (
    <p className="inline-error" role="alert">
      <AlertCircle size={14} aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}
