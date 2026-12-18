import {
  ArrowRight,
  Clock3,
  Cloud,
  Database,
  FolderOpen,
  FolderPlus,
  HardDrive,
  History,
  Info,
  Layers3,
  MoreHorizontal,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useState } from "react";

import packageJson from "../../package.json";
import { LogoMark, SettingsButton } from "../components/Primitives";
import { NewWorkspaceDialog } from "../components/WorkspaceDialogs";
import { api, isTauriRuntime } from "../lib/api";
import { formatRelativeTime, getErrorMessage } from "../lib/format";
import { useAppStore } from "../store";
import { useRemoteStore } from "../remoteStore";
import type { RecentProject } from "../types";

function ProjectMark() {
  return (
    <div className="project-mark" aria-hidden="true">
      <FolderOpen size={20} />
    </div>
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
      <header className="home-header">
        <div className="brand-inline">
          <LogoMark size={34} />
          <div className="brand-copy">
            <span className="brand-name">MVO</span>
            <span className="brand-tagline">Multiple Video Organizer</span>
          </div>
        </div>
        <div className="home-header-actions">
          <span className="local-badge">
            <ShieldCheck size={14} aria-hidden="true" />
            本地离线使用
          </span>
          <button
            type="button"
            className="button button-secondary button-compact"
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
      </header>

      <main className="home-main">
        <section className="home-hero" aria-labelledby="home-title">
          <div className="home-hero-copy">
            <p className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              先整理，再开剪
            </p>
            <h1 id="home-title">
              让每一段素材，
              <br />
              都在该在的位置。
            </h1>
            <p className="home-lead">
              把一次旅拍的视频放进一个项目工作区。用标签分类，用时间轴看清多机位素材的先后与重叠，不用先打开笨重的剪辑软件。
            </p>
            <div className="home-actions">
              <button
                type="button"
                className="button button-accent button-large"
                onClick={() => setNewWorkspaceOpen(true)}
                disabled={busy}
              >
                <FolderPlus size={18} aria-hidden="true" />
                新建项目工作区
              </button>
              <button
                type="button"
                className="button button-secondary button-large"
                onClick={() => void chooseAndOpen("选择已有工作区文件夹")}
                disabled={busy || choosing}
              >
                <FolderOpen size={18} aria-hidden="true" />
                {choosing ? "正在选择…" : "打开已有工作区"}
              </button>
            </div>
            <p className="home-footnote">
              <HardDrive size={15} aria-hidden="true" />
              原文件留在你的硬盘、移动硬盘或 U 盘中。MVO 只整理信息，不转码、不修改素材。
            </p>
          </div>

          <div className="home-visual" aria-hidden="true">
            <div className="visual-window">
              <div className="visual-window-bar">
                <span className="visual-window-dots">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="visual-window-title">冰岛环岛 · 2025</span>
                <span className="visual-pill">128 条素材</span>
              </div>
              <div className="visual-content">
                <div className="visual-side">
                  <span className="visual-side-label">标签</span>
                  <span className="visual-tag is-active">
                    <i />
                    景色 <b>42</b>
                  </span>
                  <span className="visual-tag">
                    <i />
                    人物 <b>18</b>
                  </span>
                  <span className="visual-tag">
                    <i />
                    航拍 <b>24</b>
                  </span>
                  <span className="visual-tag">
                    <i />
                    精选 <b>15</b>
                  </span>
                </div>
                <div className="visual-main">
                  <div className="visual-cards">
                    <div className="visual-card">
                      <div className="visual-thumb visual-thumb-a">
                        <span>0:42</span>
                      </div>
                      <i />
                      <i className="short" />
                    </div>
                    <div className="visual-card">
                      <div className="visual-thumb visual-thumb-b">
                        <span>1:18</span>
                      </div>
                      <i />
                      <i className="short" />
                    </div>
                    <div className="visual-card">
                      <div className="visual-thumb visual-thumb-c">
                        <span>0:27</span>
                      </div>
                      <i />
                      <i className="short" />
                    </div>
                  </div>
                  <div className="visual-timeline">
                    <div className="visual-ruler">
                      <span>08:00</span>
                      <span>08:30</span>
                      <span>09:00</span>
                      <span>09:30</span>
                    </div>
                    <div className="visual-track">
                      <i className="visual-clip clip-teal" style={{ left: "2%", width: "39%" }} />
                      <i className="visual-clip clip-orange" style={{ left: "47%", width: "24%" }} />
                      <i className="visual-clip clip-teal" style={{ left: "77%", width: "19%" }} />
                    </div>
                    <div className="visual-track">
                      <i className="visual-clip clip-blue" style={{ left: "9%", width: "31%" }} />
                      <i className="visual-clip clip-muted" style={{ left: "45%", width: "14%" }} />
                    </div>
                    <i className="visual-playhead" />
                  </div>
                </div>
              </div>
            </div>
            <div className="visual-note visual-note-one">
              <Layers3 size={15} />
              多条轨道，重叠不遮挡
            </div>
            <div className="visual-note visual-note-two">
              <Clock3 size={15} />
              自动按拍摄时间排列
            </div>
          </div>
        </section>

        <section className="recent-section" aria-labelledby="recent-title">
          <div className="section-heading">
            <div>
              <h2 id="recent-title">最近项目</h2>
              <p>每个项目都是一个独立文件夹，可以放在本机或可移动磁盘。</p>
            </div>
            <button
              type="button"
              className="button button-ghost button-compact"
              onClick={() => void refreshRecents()}
              disabled={booting}
            >
              <RefreshCw size={15} aria-hidden="true" />
              刷新列表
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
                    <div className="recent-topline">
                      <ProjectMark />
                      <span
                        className={`availability${record.available ? "" : " is-missing"}`}
                      >
                        <span className="status-dot" aria-hidden="true" />
                        {record.available ? "可打开" : "位置不可用"}
                      </span>
                    </div>
                    <h3>{record.name}</h3>
                    <p className="recent-path" title={record.path}>
                      {record.path}
                    </p>
                    <div className="recent-meta">
                      <span>
                        <History size={14} aria-hidden="true" />
                        {formatRelativeTime(record.lastOpenedAtMs)}
                      </span>
                      <span>
                        <Database size={14} aria-hidden="true" />
                        {record.assetCount} 条素材
                      </span>
                    </div>
                    {!record.available ? (
                      <span className="sr-only">点击以重新选择文件夹位置</span>
                    ) : null}
                  </button>
                  <div className="recent-footer">
                    <span className="recent-open-hint">
                      {record.available ? "打开项目" : "选择新的文件夹位置"}
                      <ArrowRight size={14} aria-hidden="true" />
                    </span>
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
          {!isTauriRuntime() ? (
            <p className="demo-note">当前是浏览器演示模式，素材、缩略图与标签均为示例数据。</p>
          ) : null}
        </section>
      </main>

      <footer className="home-footer">
        <span>
          <ShieldCheck size={14} aria-hidden="true" />
          数据只保存在你的电脑和工作区文件夹中
        </span>
        <span>MVO {packageJson.version} · Multiple Video Organizer</span>
      </footer>

      <NewWorkspaceDialog open={newWorkspaceOpen} onOpenChange={setNewWorkspaceOpen} />
    </div>
  );
}
