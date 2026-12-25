import {
  ArrowLeft,
  CheckCircle2,
  Cloud,
  FolderOpen,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";
import { useEffect, useMemo } from "react";

import { AssetBrowser } from "../components/AssetBrowser";
import { Inspector } from "../components/Inspector";
import { SettingsButton } from "../components/Primitives";
import { WindowHeader } from "../components/WindowHeader";
import { TagSidebar } from "../components/TagSidebar";
import { TimelinePanel } from "../components/TimelinePanel";
import { visibleAssets } from "../lib/filtering";
import { formatRelativeTime } from "../lib/format";
import { useAppStore } from "../store";
import { useRemoteStore } from "../remoteStore";

export function WorkspaceView() {
  const snapshot = useAppStore((state) => state.snapshot);
  const filters = useAppStore((state) => state.filters);
  const sortDirection = useAppStore((state) => state.sortDirection);
  const scan = useAppStore((state) => state.scan);
  const inspectorOpen = useAppStore((state) => state.inspectorOpen);
  const closeProject = useAppStore((state) => state.closeProject);
  const scanWorkspace = useAppStore((state) => state.scanWorkspace);
  const openWorkspaceFolder = useAppStore((state) => state.openWorkspaceFolder);
  const closeInspector = useAppStore((state) => state.closeInspector);
  const pruneSelection = useAppStore((state) => state.pruneSelection);
  const openRemoteDialog = useRemoteStore((state) => state.openDialog);
  const remoteActive = useRemoteStore(
    (state) => Boolean(state.server?.running) || state.client.status === "connected",
  );

  const filtered = useMemo(
    () => (snapshot ? visibleAssets(snapshot, filters, sortDirection) : []),
    [snapshot, filters, sortDirection],
  );
  const visibleIds = useMemo(() => new Set(filtered.map((asset) => asset.id)), [filtered]);

  useEffect(() => {
    if (!snapshot) return;
    pruneSelection(filtered.map((asset) => asset.id));
  }, [filtered, pruneSelection, snapshot]);

  useEffect(() => {
    if (!snapshot) return;
    document.title = `${snapshot.workspace.name} · MVO`;
    return () => {
      document.title = "MVO · Multiple Video Organizer";
    };
  }, [snapshot]);

  if (!snapshot) return null;
  const { workspace } = snapshot;
  const progress =
    scan.total > 0 ? Math.min(100, Math.round((scan.processed / scan.total) * 100)) : 0;

  return (
    <div className="workspace-shell">
      <WindowHeader project={
        <div className="topbar-project">
          <button
            type="button"
            className="icon-button"
            aria-label="返回项目列表"
            title="返回项目列表"
            onClick={() => void closeProject()}
          >
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          <div className="topbar-project-copy">
            <h1 title={workspace.name}>{workspace.name}</h1>
            <p title={workspace.path}>{workspace.path}</p>
          </div>
        </div>
      }>
        <div className="topbar-status">
          {scan.running ? (
            <div
              className="scan-pill scan-pill-running"
              role="status"
              aria-label={
                scan.total > 0
                  ? `正在整理素材，已处理 ${scan.processed} / ${scan.total} 个文件`
                  : "正在查找素材"
              }
            >
              <LoaderCircle size={15} className="spin" aria-hidden="true" />
              <span>
                {scan.total > 0
                  ? `正在整理 ${scan.processed} / ${scan.total}`
                  : "正在查找素材"}
              </span>
              <span className="scan-pill-bar" aria-hidden="true">
                <i style={{ width: `${progress}%` }} />
              </span>
            </div>
          ) : (
            <div className="scan-pill scan-pill-ready" role="status" aria-live="polite">
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>
                {workspace.lastScannedAtMs
                  ? `素材已更新 · ${formatRelativeTime(workspace.lastScannedAtMs)}`
                  : "尚未整理素材"}
              </span>
            </div>
          )}
        </div>

        <div className="topbar-actions" data-light="tools">
          <button
            type="button"
            className={`icon-button remote-topbar-button${remoteActive ? " is-active" : ""}`}
            aria-label="连接远程工作区"
            title="连接远程工作区"
            onClick={() => openRemoteDialog("server")}
          >
            <Cloud size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="button button-secondary button-compact topbar-folder-button"
            onClick={() => void openWorkspaceFolder()}
            title="在系统文件管理器中打开工作区文件夹"
            aria-label="打开文件夹"
          >
            <FolderOpen size={15} aria-hidden="true" />
            <span>打开文件夹</span>
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={scan.running ? "正在重新扫描素材" : "重新扫描素材"}
            title="重新扫描并检查新增、变化的文件"
            disabled={scan.running}
            onClick={() => void scanWorkspace()}
          >
            <RefreshCw
              size={17}
              className={scan.running ? "spin" : ""}
              aria-hidden="true"
            />
          </button>
          <SettingsButton />
        </div>
      </WindowHeader>

      <div className="workspace-body">
        <TagSidebar />
        <AssetBrowser assets={filtered} />
        <Inspector />
        {inspectorOpen ? (
          <button
            type="button"
            className="inspector-backdrop"
            aria-label="关闭素材详情栏"
            onClick={closeInspector}
          />
        ) : null}
      </div>

      <TimelinePanel key={workspace.id} visibleIds={visibleIds} />
    </div>
  );
}
