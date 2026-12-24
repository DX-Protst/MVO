import { useEffect, useRef } from "react";

import { useControlMotion } from "./components/useControlMotion";
import { GlassFilters } from "./components/GlassFilters";
import { Toaster } from "./components/Primitives";
import { AiAnalyzeDialog } from "./components/AiAnalyzeDialog";
import { AiSettingsDialog } from "./components/AiSettingsDialog";
import { SettingsDialog } from "./components/SettingsDialog";
import { AboutDialog } from "./components/AboutDialog";
import { RemoteDialog } from "./components/RemoteDialog";
import { startRemoteTicker } from "./remoteStore";
import { api } from "./lib/api";
import { startDomTranslation } from "./lib/domI18n";
import { useAppStore } from "./store";
import { HomeView } from "./views/HomeView";
import { WorkspaceView } from "./views/WorkspaceView";

function useThemeEffect() {
  const theme = useAppStore((state) => state.theme);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved = theme === "system" ? (media.matches ? "dark" : "light") : theme;
      document.documentElement.dataset.theme = resolved;
      document.documentElement.style.colorScheme = resolved;
    };
    apply();
    if (theme !== "system") return;
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
}

export default function App() {
  const view = useAppStore((state) => state.view);
  const bootstrap = useAppStore((state) => state.bootstrap);
  const language = useAppStore((state) => state.language);
  const bootedRef = useRef(false);
  const autoUpdateCheckedRef = useRef(false);
  const autoUpdateCheck = useAppStore((state) => state.autoUpdateCheck);
  const booting = useAppStore((state) => state.booting);
  useThemeEffect();
  useControlMotion();

  useEffect(() => {
    document.documentElement.lang = language;
    return startDomTranslation(language);
  }, [language]);

  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (booting || !autoUpdateCheck || autoUpdateCheckedRef.current) return;
    autoUpdateCheckedRef.current = true;
    void useAppStore.getState().checkForUpdates(false);
  }, [booting, autoUpdateCheck]);

  useEffect(() => startRemoteTicker(), []);

  useEffect(() => {
    let disposed = false;
    let stopScan: (() => void) | undefined;
    let stopWorkspace: (() => void) | undefined;
    let fsTimer: number | undefined;

    void api
      .subscribeScanProgress((progress) => {
        useAppStore.getState().receiveScanProgress(progress);
      })
      .then((stop) => {
        if (disposed) stop();
        else stopScan = stop;
      });

    void api
      .subscribeWorkspaceChanges((event) => {
        const state = useAppStore.getState();
        if (state.snapshot?.workspace.id !== event.workspaceId) return;
        if (fsTimer !== undefined) window.clearTimeout(fsTimer);
        fsTimer = window.setTimeout(() => {
          fsTimer = undefined;
          const latest = useAppStore.getState();
          if (latest.snapshot?.workspace.id === event.workspaceId) {
            void latest.scanWorkspace();
          }
        }, 900);
      })
      .then((stop) => {
        if (disposed) stop();
        else stopWorkspace = stop;
      });

    return () => {
      disposed = true;
      stopScan?.();
      stopWorkspace?.();
      if (fsTimer !== undefined) window.clearTimeout(fsTimer);
    };
  }, []);

  return (
    <div className="app-root">
      <GlassFilters />
      {view === "home" ? <HomeView /> : <WorkspaceView />}
      <Toaster />
      <SettingsDialog />
      <AiSettingsDialog />
      <AiAnalyzeDialog />
      <RemoteDialog />
      <AboutDialog />
    </div>
  );
}
