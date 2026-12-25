import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState, type ReactNode } from "react";

import { isTauriRuntime } from "../lib/api";
import { useAppStore } from "../store";
import { LogoMark } from "./Primitives";

function WindowControls() {
  const [maximized, setMaximized] = useState(false);
  const pushToast = useAppStore(state => state.pushToast);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    const appWindow = getCurrentWindow();
    let timer = 0, disposed = false;
    // Re-read the OS state after double-click, snapping and keyboard shortcuts.
    const readState = async () => {
      try {
        const value = await appWindow.isMaximized();
        if (!disposed) setMaximized(value);
      } catch (error) {
        if (!disposed) console.warn("Cannot read window state", error);
      }
    };
    const resized = () => {
      clearTimeout(timer);
      timer = window.setTimeout(readState, 60);
    };
    void readState();
    window.addEventListener("resize", resized);
    return () => {
      disposed = true;
      clearTimeout(timer);
      window.removeEventListener("resize", resized);
    };
  }, []);

  async function perform(action: "close" | "minimize" | "toggleMaximize") {
    if (!isTauriRuntime()) {
      pushToast("info", "窗口控制仅在桌面版中可用。");
      return;
    }
    try {
      const appWindow = getCurrentWindow();
      await appWindow[action]();
    } catch (error) {
      console.error("Window command failed", error);
      pushToast("error", "窗口操作失败，请重试。");
    }
  }

  const zoom = maximized ? "还原窗口" : "最大化窗口";
  return (
    <div className="window-controls" role="group" aria-label="窗口控制"
      data-tauri-drag-region="false" data-light="round">
      <button className="window-light light-close" type="button" title="关闭窗口"
        aria-label="关闭窗口" onClick={() => void perform("close")}>
        <span><svg viewBox="0 0 12 12" aria-hidden="true"><path d="m3 3 6 6m0-6L3 9" /></svg></span>
      </button>
      <button className="window-light light-minimize" type="button" title="最小化窗口"
        aria-label="最小化窗口" onClick={() => void perform("minimize")}>
        <span><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.4 6h7.2" /></svg></span>
      </button>
      <button className="window-light light-zoom" type="button" title={zoom}
        aria-label={zoom} onClick={() => void perform("toggleMaximize")}>
        <span><svg viewBox="0 0 12 12" aria-hidden="true">
          <path d={maximized ? "M1 5h4V1ZM11 7H7v4Z" : "M2 2h6L2 8ZM10 10H4l6-6Z"} />
        </svg></span>
      </button>
    </div>
  );
}

type HeaderProps = { project?: ReactNode; children: ReactNode };

export function WindowHeader({ project, children }: HeaderProps) {
  return (
    <header className={project ? "workspace-topbar" : "home-header"} data-tauri-drag-region="deep">
      <div className="window-leading">
        <WindowControls />
        {project}
      </div>
      <div className="brand-inline">
        <LogoMark size={project ? 24 : 32} />
        <span className="brand-name">MVO</span>
        {!project && <span className="brand-tagline">Multiple Video Organizer</span>}
      </div>
      <div className="window-trailing">{children}</div>
    </header>
  );
}
