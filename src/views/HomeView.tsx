import {
  Cloud,
  FolderOpen,
  FolderPlus,
  Info,
  MoreHorizontal,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useId, useState } from "react";

import packageJson from "../../package.json";
import { HomeGlass } from "../components/HomeGlass";
import { SettingsButton } from "../components/Primitives";
import { WindowHeader } from "../components/WindowHeader";
import { NewWorkspaceDialog } from "../components/WorkspaceDialogs";
import { api, isTauriRuntime } from "../lib/api";
import { formatRelativeTime, getErrorMessage } from "../lib/format";
import { useAppStore } from "../store";
import { useRemoteStore } from "../remoteStore";
import type { RecentProject } from "../types";

function ProjectFolder({ available }: { available: boolean }) {
  const face = useId();
  return (
    <svg className="project-mark" width="32" height="28" viewBox="0 0 32 28" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={face} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={available ? "#96e4ff" : "#e3eaf0"} />
          <stop offset="1" stopColor={available ? "#39a7ff" : "#aebac6"} />
        </linearGradient>
      </defs>
      <path fill="currentColor" d="M1 6a3 3 0 0 1 3-3h7c2 0 3 3 5 3h12a3 3 0 0 1 3 3v13H1z" />
      <rect className="folder-paper" x="3" y="8" width="26" height="13" rx="1.75" fill="white" fillOpacity=".92" />
      <rect className="folder-cover" fill={`url(#${face})`} stroke="#ffffff50" strokeWidth=".5" x="1" y="9.5" width="30" height="16" rx="3" />
      {!available && <path d="m13.5 15 5 5m0-5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />}
    </svg>
  );
}

export function HomeView() {
  const recents = useAppStore((state) => state.recents);
  const booting = useAppStore((state) => state.booting);
  const busy = useAppStore((state) => state.busy);
  const openProject = useAppStore((state) => state.openProject);
  const forgetRecent = useAppStore((state) => state.forgetRecent);
  const refreshRecents = useAppStore((state) => state.refreshRecents);
  const pushToast = useAppStore((state) => state.pushToast);
  const [newWorkspaceOpen, setNewWorkspaceOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const openRemoteDialog = useRemoteStore((state) => state.openDialog);
  const openAbout = useAppStore((state) => state.openAbout);

  const chooseAndOpen = async (title: string) => {
    setChoosing(true);
    try {
      const path = await api.chooseDirectory(title);
      if (path) await openProject(path);
    } catch (error) {
      pushToast("error", getErrorMessage(error));
    } finally {
      setChoosing(false);
    }
  };

  const openRecent = async (record: RecentProject) => {
    if (record.available) {
      await openProject(record.path);
      return;
    }
    await chooseAndOpen("重新定位工作区所在的文件夹");
  };

  return (
    <div className="home-shell">
      <HomeGlass />
      <WindowHeader>
        <div className="home-header-actions" data-lens="tools">
          <button
            type="button"
            className="button button-ghost button-compact"
            onClick={() => openRemoteDialog("server")}
          >
            <Cloud size={14} aria-hidden="true" />
            连接远程工作区
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="信息与更新"
            title="信息与更新"
            onClick={openAbout}
          >
            <Info size={17} aria-hidden="true" />
          </button>
          <SettingsButton />
        </div>
      </WindowHeader>

      <div className="home-scroll">
        <main className="home-main">
          <section className="home-hero" aria-labelledby="home-title">
            <h1 id="home-title">素材工作区</h1>
            <div className="home-actions">
              <button
                type="button"
                className="button button-accent button-large"
                data-lens="create"
                onClick={() => setNewWorkspaceOpen(true)}
                disabled={busy}
              >
                <FolderPlus size={18} aria-hidden="true" />
                新建项目工作区
              </button>
              <button
                type="button"
                className="button button-secondary button-large"
                data-lens="open"
                onClick={() => void chooseAndOpen("选择已有工作区文件夹")}
                disabled={busy || choosing}
              >
                <FolderOpen size={18} aria-hidden="true" />
                {choosing ? "正在选择…" : "打开已有工作区"}
              </button>
            </div>
          </section>

          <section className="recent-section" data-lens="recents" aria-labelledby="recent-title">
            <div className="section-heading">
              <h2 id="recent-title">
                最近项目
                {recents.length > 0 && <span className="project-count">{recents.length}</span>}
              </h2>
              <button
                type="button"
                className="icon-button"
                aria-label="刷新列表"
                title="刷新列表"
                onClick={() => void refreshRecents()}
                disabled={booting}
              >
                <RefreshCw size={15} aria-hidden="true" />
              </button>
            </div>

            {booting ? (
              <div
                className="recent-grid"
                role="status"
                aria-busy="true"
                aria-label="正在读取最近项目"
              >
                {[0, 1, 2].map((item) => (
                  <div className="recent-card recent-card-skeleton" key={item}>
                    <span className="skeleton-line skeleton-title" />
                    <span className="skeleton-line" />
                    <span className="skeleton-line skeleton-short" />
                  </div>
                ))}
              </div>
            ) : recents.length === 0 ? (
              <div className="empty-recents">
                <div className="empty-icon" aria-hidden="true">
                  <FolderPlus size={24} />
                </div>
                <h3>还没有项目工作区</h3>
                <p>新建一个工作区，再把这次旅拍的素材从相机或手机放进对应文件夹。</p>
                <button
                  type="button"
                  className="button button-accent"
                  onClick={() => setNewWorkspaceOpen(true)}
                >
                  <FolderPlus size={16} aria-hidden="true" />
                  新建第一个工作区
                </button>
              </div>
            ) : (
              <div className="recent-grid">
                {recents.map((record) => (
                  <article
                    className={`recent-card${record.available ? "" : " is-unavailable"}`}
                    key={`${record.workspaceId}:${record.path}`}
                  >
                    <button
                      type="button"
                      className="recent-main"
                      onClick={() => void openRecent(record)}
                      disabled={busy}
                    >
                      <span className="sr-only">
                        {record.available ? "打开项目：" : "重新定位项目："}
                      </span>
                      <ProjectFolder available={record.available} />
                      <span className="recent-info" data-no-translate="">
                        <strong>{record.name}</strong>
                        <span className="recent-path" title={record.path}>{record.path}</span>
                      </span>
                      {record.available ? (
                        <span className="recent-count">{record.assetCount} 条素材</span>
                      ) : (
                        <span className="recent-missing">位置不可用</span>
                      )}
                      <span className="recent-date">{formatRelativeTime(record.lastOpenedAtMs)}</span>
                      {!record.available ? (
                        <span className="sr-only">点击以重新选择文件夹位置</span>
                      ) : null}
                    </button>
                    <div className="recent-footer">
                      <DropdownMenu.Root>
                        <DropdownMenu.Trigger asChild>
                          <button
                            type="button"
                            className="icon-button icon-button-quiet icon-button-small"
                            aria-label={`项目 ${record.name} 的更多操作`}
                          >
                            <MoreHorizontal size={17} aria-hidden="true" />
                          </button>
                        </DropdownMenu.Trigger>
                        <DropdownMenu.Portal>
                          <DropdownMenu.Content className="menu-content" sideOffset={5} align="end">
                            <DropdownMenu.Item
                              className="menu-item menu-item-danger"
                              onSelect={() => void forgetRecent(record.path)}
                            >
                              <Trash2 size={15} aria-hidden="true" />
                              移出最近项目列表
                            </DropdownMenu.Item>
                          </DropdownMenu.Content>
                        </DropdownMenu.Portal>
                      </DropdownMenu.Root>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </main>

        <footer className="home-footer">
          {isTauriRuntime() ? (
            <span>
              <ShieldCheck size={14} aria-hidden="true" />
              数据只保存在你的电脑和工作区文件夹中
            </span>
          ) : (
            <span>当前是浏览器演示模式，素材、缩略图与标签均为示例数据。</span>
          )}
          <span>MVO {packageJson.version}</span>
        </footer>
      </div>

      <NewWorkspaceDialog open={newWorkspaceOpen} onOpenChange={setNewWorkspaceOpen} />
    </div>
  );
}
