import { create } from "zustand";

import { api } from "./lib/api";
import { getErrorMessage } from "./lib/format";
import type {
  AiApplyItem,
  AiConnectionTest,
  AiSettingsInput,
  AiSettingsView,
  AssetFilters,
  Locale,
  MediaTypeFilter,
  RecentProject,
  ScanProgress,
  SortDirection,
  TagGroupInput,
  TagInput,
  TagMode,
  ThemeMode,
  UpdateTagGroupInput,
  UpdateTagInput,
  UpdateCheck,
  ViewMode,
  WorkspaceSnapshot,
} from "./types";

type ToastTone = "success" | "error" | "info";

export interface ToastMessage {
  id: number;
  tone: ToastTone;
  message: string;
}

export interface ScanState {
  running: boolean;
  phase: ScanProgress["phase"] | "idle";
  processed: number;
  total: number;
  currentName: string | null;
}

const idleScan: ScanState = {
  running: false,
  phase: "idle",
  processed: 0,
  total: 0,
  currentName: null,
};

const emptyFilters = (): AssetFilters => ({
  query: "",
  selectedTagIds: [],
  tagMode: "any",
  untaggedOnly: false,
  favoriteOnly: false,
  mediaType: "all",
});

function storedTheme(): ThemeMode {
  if (typeof window === "undefined") return "system";
  const value = window.localStorage.getItem("jingxu.theme");
  return value === "light" || value === "dark" ? value : "system";
}

function storedViewMode(): ViewMode {
  if (typeof window === "undefined") return "grid";
  return window.localStorage.getItem("jingxu.view-mode") === "list" ? "list" : "grid";
}

function storedLanguage(): Locale {
  if (typeof window === "undefined") return "zh-CN";
  return window.localStorage.getItem("mvo.language") === "en-US" ? "en-US" : "zh-CN";
}

function smallViewport(): boolean {
  return typeof window !== "undefined" && window.innerWidth < 1280;
}

function storedTimelineHeight(): number {
  if (typeof window === "undefined") return 236;
  const stored = Number(window.localStorage.getItem("jingxu.timeline-height"));
  if (Number.isFinite(stored) && stored >= 170 && stored <= 520) return stored;
  return window.innerHeight < 780 ? 232 : 288;
}

let toastCounter = 0;
let scrollRequestCounter = 0;

export interface AppStore {
  booting: boolean;
  recents: RecentProject[];
  snapshot: WorkspaceSnapshot | null;
  view: "home" | "workspace";
  busy: boolean;
  theme: ThemeMode;
  language: Locale;
  settingsOpen: boolean;
  aiSettings: AiSettingsView | null;
  aiSettingsOpen: boolean;
  aiDialogOpen: boolean;
  aboutOpen: boolean;
  autoUpdateCheck: boolean;
  updateStatus: "idle" | "checking" | "up-to-date" | "available" | "downloading" | "installing" | "error";
  updateInfo: UpdateCheck | null;
  updateError: string | null;
  updateProgress: number;
  updateMessage: string | null;
  filters: AssetFilters;
  sortDirection: SortDirection;
  viewMode: ViewMode;
  selectedIds: string[];
  selectionAnchorId: string | null;
  sidebarOpen: boolean;
  inspectorOpen: boolean;
  timelineHeight: number;
  scan: ScanState;
  scanQueued: boolean;
  tagBusy: boolean;
  toasts: ToastMessage[];
  scrollRequest: { assetId: string; token: number } | null;

  bootstrap: () => Promise<void>;
  refreshRecents: () => Promise<void>;
  forgetRecent: (path: string) => Promise<void>;
  openProject: (path: string) => Promise<boolean>;
  createProject: (parent: string, name: string) => Promise<boolean>;
  closeProject: () => Promise<void>;
  scanWorkspace: () => Promise<void>;
  receiveScanProgress: (progress: ScanProgress) => void;
  markWorkspaceChanged: () => void;

  setTheme: (theme: ThemeMode) => void;
  setLanguage: (language: Locale) => void;
  openSettings: () => void;
  closeSettings: () => void;
  openAiSettings: () => void;
  closeAiSettings: () => void;
  openAiDialog: () => void;
  closeAiDialog: () => void;
  openAbout: () => void;
  closeAbout: () => void;
  setAutoUpdateCheck: (enabled: boolean) => void;
  checkForUpdates: (manual?: boolean) => Promise<void>;
  downloadAndInstallUpdate: () => Promise<void>;
  loadAiSettings: () => Promise<void>;
  saveAiSettings: (input: AiSettingsInput) => Promise<boolean>;
  clearAiApiKey: (provider: string) => Promise<boolean>;
  testAiConnection: () => Promise<AiConnectionTest>;
  setAssetDescription: (assetId: string, description: string) => Promise<boolean>;
  applyAiResults: (items: AiApplyItem[]) => Promise<boolean>;
  setViewMode: (mode: ViewMode) => void;
  setSortDirection: (direction: SortDirection) => void;
  toggleSortDirection: () => void;
  setQuery: (query: string) => void;
  toggleTagFilter: (tagId: string) => void;
  setTagMode: (mode: TagMode) => void;
  toggleUntaggedOnly: () => void;
  toggleFavoriteOnly: () => void;
  setMediaType: (mediaType: MediaTypeFilter) => void;
  clearFilters: () => void;

  setSelection: (ids: string[], anchorId?: string | null) => void;
  selectOnly: (id: string) => void;
  selectFromTimeline: (id: string) => void;
  toggleSelection: (id: string) => void;
  selectAll: (ids: string[]) => void;
  clearSelection: () => void;
  pruneSelection: (validIds: string[]) => void;
  toggleSidebar: () => void;
  closeSidebar: () => void;
  toggleInspector: () => void;
  closeInspector: () => void;
  setTimelineHeight: (height: number) => void;

  pushToast: (tone: ToastTone, message: string) => void;
  dismissToast: (id: number) => void;
  openAsset: (id: string) => Promise<void>;
  revealAsset: (id: string) => Promise<void>;
  openWorkspaceFolder: () => Promise<void>;
  applyTags: (addTagIds: string[], removeTagIds: string[]) => Promise<boolean>;
  createTagGroup: (input: TagGroupInput) => Promise<boolean>;
  updateTagGroup: (input: UpdateTagGroupInput) => Promise<boolean>;
  deleteTagGroup: (id: string) => Promise<boolean>;
  createTag: (input: TagInput) => Promise<boolean>;
  updateTag: (input: UpdateTagInput) => Promise<boolean>;
  deleteTag: (id: string) => Promise<boolean>;
  rebuildThumbnail: (id: string) => Promise<void>;
  toggleAssetFavorite: (id: string) => Promise<void>;
  renameAsset: (id: string, newFileName: string) => Promise<boolean>;
  copySelectedAssets: () => Promise<void>;
}

export const useAppStore = create<AppStore>()((set, get) => {
  const commitSnapshot = (snapshot: WorkspaceSnapshot): boolean => {
    const current = get().snapshot;
    if (!current || current.workspace.id !== snapshot.workspace.id) return false;
    set({ snapshot });
    return true;
  };

  const fail = (error: unknown) => {
    const message = getErrorMessage(error);
    get().pushToast("error", message);
  };

  const applyMutation = async (
    operation: () => Promise<WorkspaceSnapshot>,
    successMessage: string,
  ): Promise<boolean> => {
    try {
      const snapshot = await operation();
      if (!commitSnapshot(snapshot)) return false;
      get().pushToast("success", successMessage);
      return true;
    } catch (error) {
      fail(error);
      return false;
    }
  };

  return {
    booting: true,
    recents: [],
    snapshot: null,
    view: "home",
    busy: false,
    theme: storedTheme(),
    language: storedLanguage(),
    settingsOpen: false,
    aiSettings: null,
    aiSettingsOpen: false,
    aiDialogOpen: false,
    aboutOpen: false,
    autoUpdateCheck: typeof window !== "undefined" && window.localStorage.getItem("mvo.auto-update-check") === "1",
    updateStatus: "idle",
    updateInfo: null,
    updateError: null,
    updateProgress: 0,
    updateMessage: null,
    filters: emptyFilters(),
    sortDirection: "desc",
    viewMode: storedViewMode(),
    selectedIds: [],
    selectionAnchorId: null,
    sidebarOpen: typeof window === "undefined" ? true : window.innerWidth >= 1180,
    inspectorOpen: false,
    timelineHeight: storedTimelineHeight(),
    scan: idleScan,
    scanQueued: false,
    tagBusy: false,
    toasts: [],
    scrollRequest: null,

    bootstrap: async () => {
      void get().loadAiSettings();
      try {
        const [recents, current] = await Promise.all([
          api.listRecentProjects(),
          api.currentSnapshot(),
        ]);
        if (current) {
          set({
            recents,
            booting: false,
            snapshot: current,
            view: "workspace",
            filters: emptyFilters(),
            sortDirection: "desc",
            selectedIds: [],
            selectionAnchorId: null,
            inspectorOpen: false,
            sidebarOpen: typeof window === "undefined" ? true : window.innerWidth >= 1180,
            scan: idleScan,
            scanQueued: false,
            tagBusy: false,
            toasts: [],
            scrollRequest: null,
          });
          void get().scanWorkspace();
        } else {
          set({ recents, booting: false });
        }
      } catch (error) {
        set({ booting: false });
        fail(error);
      }
    },

    refreshRecents: async () => {
      try {
        set({ recents: await api.listRecentProjects() });
      } catch (error) {
        fail(error);
      }
    },

    forgetRecent: async (path) => {
      try {
        await api.forgetRecentProject(path);
        await get().refreshRecents();
      } catch (error) {
        fail(error);
      }
    },

    openProject: async (path) => {
      set({ busy: true });
      try {
        const snapshot = await api.openWorkspace(path);
        set({
          snapshot,
          view: "workspace",
          busy: false,
          filters: emptyFilters(),
          sortDirection: "desc",
          selectedIds: [],
          selectionAnchorId: null,
          inspectorOpen: false,
          aiDialogOpen: false,
          aiSettingsOpen: false,
          sidebarOpen: typeof window === "undefined" ? true : window.innerWidth >= 1180,
          scan: idleScan,
          scanQueued: false,
          tagBusy: false,
          toasts: [],
          scrollRequest: null,
        });
        void get().scanWorkspace();
        return true;
      } catch (error) {
        set({ busy: false });
        fail(error);
        return false;
      }
    },

    createProject: async (parent, name) => {
      set({ busy: true });
      try {
        const snapshot = await api.createWorkspace(parent, name);
        set({
          snapshot,
          view: "workspace",
          busy: false,
          filters: emptyFilters(),
          sortDirection: "desc",
          selectedIds: [],
          selectionAnchorId: null,
          inspectorOpen: false,
          aiDialogOpen: false,
          aiSettingsOpen: false,
          scan: idleScan,
          scanQueued: false,
          tagBusy: false,
          toasts: [],
          scrollRequest: null,
        });
        void get().scanWorkspace();
        return true;
      } catch (error) {
        set({ busy: false });
        fail(error);
        return false;
      }
    },

    closeProject: async () => {
      try {
        const recents = await api.closeWorkspace();
        set({
          view: "home",
          snapshot: null,
          recents,
          selectedIds: [],
          selectionAnchorId: null,
          scan: idleScan,
          scanQueued: false,
          filters: emptyFilters(),
          inspectorOpen: false,
          aiDialogOpen: false,
          aiSettingsOpen: false,
          sidebarOpen: typeof window === "undefined" ? true : window.innerWidth >= 1180,
          scrollRequest: null,
        });
      } catch (error) {
        fail(error);
      }
    },

    scanWorkspace: async () => {
      const current = get();
      if (!current.snapshot) return;
      if (current.scan.running) {
        set({ scanQueued: true });
        return;
      }
      const workspaceId = current.snapshot.workspace.id;
      set({
        scan: {
          running: true,
          phase: "walking",
          processed: 0,
          total: 0,
          currentName: null,
        },
      });
      try {
        const snapshot = await api.runScan();
        const now = get();
        if (now.snapshot?.workspace.id !== workspaceId) return;
        set({ snapshot, scan: idleScan });
        const queued = now.scanQueued;
        set({ scanQueued: false });
        if (queued) {
          window.setTimeout(() => {
            if (get().snapshot?.workspace.id === workspaceId) void get().scanWorkspace();
          }, 120);
        }
      } catch (error) {
        const now = get();
        if (now.snapshot?.workspace.id !== workspaceId) return;
        const message = getErrorMessage(error);
        if (message === "SCAN_BUSY") {
          set({ scan: idleScan });
          window.setTimeout(() => {
            const latest = get();
            if (latest.snapshot?.workspace.id === workspaceId && !latest.scan.running) {
              void latest.scanWorkspace();
            }
          }, 650);
          return;
        }
        if (message === "NO_WORKSPACE" || message === "WORKSPACE_CHANGED") {
          set({ scan: idleScan });
          return;
        }
        set({ scan: idleScan });
        fail(error);
      }
    },

    receiveScanProgress: (progress) => {
      const current = get();
      if (!current.snapshot || progress.workspaceId !== current.snapshot.workspace.id) return;
      set({
        scan: {
          running: progress.phase !== "complete",
          phase: progress.phase,
          processed: progress.processed,
          total: progress.total,
          currentName: progress.currentName,
        },
      });
    },

    markWorkspaceChanged: () => {
      const state = get();
      if (!state.snapshot) return;
      if (state.scan.running) {
        set({ scanQueued: true });
      } else {
        window.setTimeout(() => {
          if (get().snapshot && !get().scan.running) void get().scanWorkspace();
        }, 900);
      }
    },

    setTheme: (theme) => {
      window.localStorage.setItem("jingxu.theme", theme);
      set({ theme });
    },

    setLanguage: (language) => {
      window.localStorage.setItem("mvo.language", language);
      set({ language });
    },
    openSettings: () => set({ settingsOpen: true }),
    closeSettings: () => set({ settingsOpen: false }),
    openAiSettings: () => set({ settingsOpen: false, aiSettingsOpen: true }),
    closeAiSettings: () => set({ aiSettingsOpen: false }),
    openAiDialog: () => {
      if (get().snapshot && get().selectedIds.length > 0) set({ aiDialogOpen: true });
    },
    closeAiDialog: () => set({ aiDialogOpen: false }),
    openAbout: () => set({ aboutOpen: true }),
    closeAbout: () => set({ aboutOpen: false }),
    setAutoUpdateCheck: (enabled) => {
      window.localStorage.setItem("mvo.auto-update-check", enabled ? "1" : "0");
      set({ autoUpdateCheck: enabled });
    },
    checkForUpdates: async (manual = false) => {
      if (get().updateStatus === "checking" || get().updateStatus === "downloading" || get().updateStatus === "installing") return;
      set({ updateStatus: "checking", updateError: null });
      try {
        const updateInfo = await api.checkForUpdates();
        const available = updateInfo.available;
        set({
          updateInfo,
          updateStatus: available ? "available" : "up-to-date",
          aboutOpen: available ? true : get().aboutOpen,
        });
        if (manual && !available) get().pushToast("success", "当前已是最新版本");
      } catch (error) {
        const message = getErrorMessage(error);
        set({ updateStatus: "error", updateError: message });
        if (manual) get().pushToast("error", message);
      }
    },
    downloadAndInstallUpdate: async () => {
      const info = get().updateInfo;
      if (!info?.available || !info.assetUrl || !info.assetName) return;
      set({ updateStatus: "downloading", updateError: null, updateProgress: 5, updateMessage: "正在下载更新…" });
      let unlisten: (() => void) | undefined;
      try {
        unlisten = await api.subscribeUpdateProgress((progress) => {
          set({ updateProgress: progress.percent, updateMessage: progress.message });
        });
        const path = await api.downloadUpdate(info.assetUrl, info.assetName, info.digest);
        set({ updateStatus: "installing", updateProgress: 100, updateMessage: "正在安装更新并重启 MVO…" });
        unlisten?.();
        await api.installUpdateAndRestart(path);
      } catch (error) {
        unlisten?.();
        const message = getErrorMessage(error);
        set({ updateStatus: "error", updateError: message, updateMessage: null });
        get().pushToast("error", message);
      }
    },
    loadAiSettings: async () => {
      try {
        set({ aiSettings: await api.getAiSettings() });
      } catch (error) {
        fail(error);
      }
    },
    saveAiSettings: async (input) => {
      try {
        const aiSettings = await api.saveAiSettings(input);
        set({ aiSettings });
        get().pushToast("success", "AI 设置已保存");
        return true;
      } catch (error) {
        fail(error);
        return false;
      }
    },
    clearAiApiKey: async (provider) => {
      try {
        await api.clearAiApiKey(provider);
        const current = get().aiSettings;
        if (current) set({ aiSettings: { ...current, apiKeyStored: false } });
        get().pushToast("success", "已清除保存的 API Key");
        return true;
      } catch (error) {
        fail(error);
        return false;
      }
    },
    testAiConnection: () => api.testAiConnection(),
    setAssetDescription: (assetId, description) =>
      applyMutation(() => api.setAssetDescription(assetId, description), "描述已保存"),
    applyAiResults: (items) =>
      applyMutation(() => api.applyAiResults(items), "已应用 AI 描述和标签"),

    setViewMode: (mode) => {
      window.localStorage.setItem("jingxu.view-mode", mode);
      set({ viewMode: mode });
    },

    setSortDirection: (sortDirection) => set({ sortDirection }),
    toggleSortDirection: () =>
      set((state) => ({
        sortDirection: state.sortDirection === "desc" ? "asc" : "desc",
      })),

    setQuery: (query) =>
      set((state) => ({ filters: { ...state.filters, query } })),
    toggleTagFilter: (tagId) =>
      set((state) => {
        const active = state.filters.selectedTagIds.includes(tagId);
        return {
          filters: {
            ...state.filters,
            untaggedOnly: false,
            selectedTagIds: active
              ? state.filters.selectedTagIds.filter((id) => id !== tagId)
              : [...state.filters.selectedTagIds, tagId],
          },
        };
      }),
    setTagMode: (tagMode) =>
      set((state) => ({ filters: { ...state.filters, tagMode } })),
    toggleUntaggedOnly: () =>
      set((state) => {
        const next = !state.filters.untaggedOnly;
        return {
          filters: {
            ...state.filters,
            untaggedOnly: next,
            selectedTagIds: next ? [] : state.filters.selectedTagIds,
          },
        };
      }),
    toggleFavoriteOnly: () =>
      set((state) => ({
        filters: {
          ...state.filters,
          favoriteOnly: !state.filters.favoriteOnly,
        },
      })),
    setMediaType: (mediaType) =>
      set((state) => ({
        filters: {
          ...state.filters,
          mediaType: state.filters.mediaType === mediaType ? "all" : mediaType,
        },
      })),
    clearFilters: () => set({ filters: emptyFilters() }),

    setSelection: (ids, anchorId = null) =>
      set({ selectedIds: [...new Set(ids)], selectionAnchorId: anchorId }),
    selectOnly: (id) => {
      set({
        selectedIds: [id],
        selectionAnchorId: id,
        inspectorOpen: smallViewport() ? true : get().inspectorOpen,
        sidebarOpen: smallViewport() ? false : get().sidebarOpen,
      });
    },
    selectFromTimeline: (id) => {
      scrollRequestCounter += 1;
      set({
        selectedIds: [id],
        selectionAnchorId: id,
        inspectorOpen: smallViewport() ? true : get().inspectorOpen,
        sidebarOpen: smallViewport() ? false : get().sidebarOpen,
        scrollRequest: { assetId: id, token: scrollRequestCounter },
      });
    },
    toggleSelection: (id) => {
      const selected = get().selectedIds;
      set({
        selectedIds: selected.includes(id)
          ? selected.filter((item) => item !== id)
          : [...selected, id],
        selectionAnchorId: id,
        inspectorOpen: get().inspectorOpen,
      });
    },
    selectAll: (ids) => set({ selectedIds: [...ids], selectionAnchorId: null }),
    clearSelection: () => set({ selectedIds: [], selectionAnchorId: null }),
    pruneSelection: (validIds) => {
      const valid = new Set(validIds);
      const selectedIds = get().selectedIds.filter((id) => valid.has(id));
      const selectionAnchorId =
        get().selectionAnchorId && valid.has(get().selectionAnchorId as string)
          ? get().selectionAnchorId
          : null;
      if (
        selectedIds.length !== get().selectedIds.length ||
        selectionAnchorId !== get().selectionAnchorId
      ) {
        set({ selectedIds, selectionAnchorId });
      }
    },
    toggleSidebar: () =>
      set((state) => {
        const next = !state.sidebarOpen;
        return smallViewport()
          ? { sidebarOpen: next, inspectorOpen: next ? false : state.inspectorOpen }
          : { sidebarOpen: next };
      }),
    closeSidebar: () => set({ sidebarOpen: false }),
    toggleInspector: () =>
      set((state) => {
        const next = !state.inspectorOpen;
        return smallViewport()
          ? { inspectorOpen: next, sidebarOpen: next ? false : state.sidebarOpen }
          : { inspectorOpen: next };
      }),
    closeInspector: () => set({ inspectorOpen: false }),
    setTimelineHeight: (height) => {
      const clamped = Math.round(Math.min(520, Math.max(170, height)));
      window.localStorage.setItem("jingxu.timeline-height", String(clamped));
      set({ timelineHeight: clamped });
    },

    pushToast: (tone, message) => {
      toastCounter += 1;
      const toast: ToastMessage = { id: toastCounter, tone, message };
      set((state) => ({
        toasts: [
          ...state.toasts.filter((item) => !(tone !== "error" && item.tone !== "error")),
          toast,
        ].slice(-3),
      }));
      window.setTimeout(
        () => get().dismissToast(toast.id),
        tone === "error" ? 6500 : 3800,
      );
    },
    dismissToast: (id) =>
      set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),

    openAsset: async (id) => {
      try {
        await api.openAsset(id);
      } catch (error) {
        fail(error);
      }
    },
    revealAsset: async (id) => {
      try {
        await api.revealAsset(id);
      } catch (error) {
        fail(error);
      }
    },
    openWorkspaceFolder: async () => {
      try {
        await api.openWorkspaceFolder();
      } catch (error) {
        fail(error);
      }
    },

    applyTags: async (addTagIds, removeTagIds) => {
      const state = get();
      if (!state.snapshot || state.selectedIds.length === 0) return false;
      if (state.tagBusy) return false;
      if (addTagIds.length === 0 && removeTagIds.length === 0) return true;
      const workspaceId = state.snapshot.workspace.id;
      const assetIds = state.selectedIds;
      set({ tagBusy: true });
      try {
        const snapshot = await api.updateAssetTags({
          assetIds,
          addTagIds: [...new Set(addTagIds)],
          removeTagIds: [...new Set(removeTagIds)],
        });
        if (get().snapshot?.workspace.id !== workspaceId) return false;
        set({ snapshot, tagBusy: false });
        get().pushToast(
          "success",
          `已更新 ${assetIds.length} 条素材的标签。`,
        );
        return true;
      } catch (error) {
        set({ tagBusy: false });
        fail(error);
        return false;
      }
    },

    createTagGroup: async (input) => {
      try {
        set({ tagBusy: true });
        return await applyMutation(
          () => api.createTagGroup(input),
          `已创建标签组「${input.name.trim()}」。`,
        );
      } finally {
        set({ tagBusy: false });
      }
    },
    updateTagGroup: async (input) => {
      try {
        set({ tagBusy: true });
        return await applyMutation(
          () => api.updateTagGroup(input),
          `已更新标签组「${input.name.trim()}」。`,
        );
      } finally {
        set({ tagBusy: false });
      }
    },
    deleteTagGroup: async (id) => {
      try {
        set({ tagBusy: true });
        return await applyMutation(() => api.deleteTagGroup(id), "已删除标签组，组内标签已保留。");
      } finally {
        set({ tagBusy: false });
      }
    },
    createTag: async (input) => {
      try {
        set({ tagBusy: true });
        return await applyMutation(
          () => api.createTag(input),
          `已创建标签「${input.name.trim()}」。`,
        );
      } finally {
        set({ tagBusy: false });
      }
    },
    updateTag: async (input) => {
      try {
        set({ tagBusy: true });
        return await applyMutation(
          () => api.updateTag(input),
          `已更新标签「${input.name.trim()}」。`,
        );
      } finally {
        set({ tagBusy: false });
      }
    },
    deleteTag: async (id) => {
      try {
        set({ tagBusy: true });
        const ok = await applyMutation(
          () => api.deleteTag(id),
          "已删除标签，素材和其他标签不受影响。",
        );
        if (ok) {
          set((state) => ({
            filters: {
              ...state.filters,
              selectedTagIds: state.filters.selectedTagIds.filter((tagId) => tagId !== id),
            },
          }));
        }
        return ok;
      } finally {
        set({ tagBusy: false });
      }
    },

    rebuildThumbnail: async (id) => {
      try {
        const snapshot = await api.rebuildThumbnail(id);
        if (commitSnapshot(snapshot)) get().pushToast("success", "缩略图已重新生成。");
      } catch (error) {
        fail(error);
      }
    },

    toggleAssetFavorite: async (id) => {
      const asset = get().snapshot?.assets.find((item) => item.id === id);
      if (!asset) return;
      try {
        const snapshot = await api.setAssetFavorite(id, !asset.isFavorite);
        if (commitSnapshot(snapshot)) {
          get().pushToast(
            "success",
            !asset.isFavorite
              ? `已收藏「${asset.name}」。`
              : `已取消收藏「${asset.name}」。`,
          );
        }
      } catch (error) {
        fail(error);
      }
    },

    renameAsset: async (id, newFileName) => {
      const state = get();
      if (!state.snapshot) return false;
      if (state.scan.running) {
        get().pushToast("error", "正在整理素材，请等整理完成后再重命名。");
        return false;
      }
      const workspaceId = state.snapshot.workspace.id;
      try {
        const snapshot = await api.renameAsset(id, newFileName);
        if (get().snapshot?.workspace.id !== workspaceId) return false;
        set({ snapshot });
        get().pushToast("success", `已重命名为「${newFileName.trim()}」。`);
        return true;
      } catch (error) {
        fail(error);
        return false;
      }
    },

    copySelectedAssets: async () => {
      const ids = get().selectedIds;
      if (ids.length === 0) {
        get().pushToast("error", "请先选择要复制的素材。");
        return;
      }
      try {
        const count = await api.copyAssetsToClipboard(ids);
        get().pushToast(
          "success",
          `已复制 ${count} 个素材到剪贴板，可直接粘贴到剪辑软件。`,
        );
      } catch (error) {
        fail(error);
      }
    },
  };
});

// A development-only handle used by the native WebView smoke tests. Vite
// removes this branch from the production bundle.
if (import.meta.env.DEV && typeof window !== "undefined") {
  (window as Window & { __JINGXU_STORE__?: typeof useAppStore }).__JINGXU_STORE__ =
    useAppStore;
}
