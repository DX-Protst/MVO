import { create } from "zustand";

import { api } from "./lib/api";
import { getErrorMessage } from "./lib/format";
import { useAppStore } from "./store";
import type {
  RemotePeerSnapshotView,
  RemoteServerView,
  WorkspaceSnapshot,
} from "./types";

export interface RemoteClientState {
  status: "idle" | "waiting" | "connected" | "error";
  host: string;
  port: number;
  requestId: string | null;
  token: string | null;
  snapshot: WorkspaceSnapshot | null;
  serverName: string | null;
  lastSyncedAt: number | null;
  lastAttemptAt: number | null;
  syncing: boolean;
  message: string | null;
  mergeRequestId: string | null;
  mergeBusy: boolean;
  mergeMessage: string | null;
}

const idleClient = (host = "", port = 8765): RemoteClientState => ({
  status: "idle",
  host,
  port,
  requestId: null,
  token: null,
  snapshot: null,
  serverName: null,
  lastSyncedAt: null,
  lastAttemptAt: null,
  syncing: false,
  message: null,
  mergeRequestId: null,
  mergeBusy: false,
  mergeMessage: null,
});

interface RemoteStore {
  dialogOpen: boolean;
  mode: "server" | "client";
  server: RemoteServerView | null;
  serverError: string | null;
  serverPeerSnapshots: RemotePeerSnapshotView[];
  client: RemoteClientState;
  lastServerRevision: number;

  openDialog: (mode?: "server" | "client") => void;
  closeDialog: () => void;
  setMode: (mode: "server" | "client") => void;
  startServer: (port: number) => Promise<void>;
  stopServer: () => Promise<void>;
  refreshServer: () => Promise<void>;
  approveRequest: (id: string, accept: boolean) => Promise<void>;
  connectClient: (host: string, port: number) => Promise<void>;
  disconnectClient: () => void;
  syncNow: () => Promise<void>;
  requestMerge: () => Promise<void>;
  tick: () => Promise<void>;
}

let ticking = false;
const SYNC_INTERVAL_MS = 30_000;

export const useRemoteStore = create<RemoteStore>()((set, get) => ({
  dialogOpen: false,
  mode: "server",
  server: null,
  serverError: null,
  serverPeerSnapshots: [],
  client: idleClient(),
  lastServerRevision: -1,

  openDialog: (mode) =>
    set((state) => ({ dialogOpen: true, mode: mode ?? state.mode })),
  closeDialog: () => set({ dialogOpen: false }),
  setMode: (mode) => set({ mode }),

  startServer: async (port) => {
    set({ serverError: null });
    try {
      const server = await api.startRemoteServer(port);
      set({ server });
      await get().refreshServer();
    } catch (error) {
      set({ serverError: getErrorMessage(error) });
    }
  },

  stopServer: async () => {
    try {
      await api.stopRemoteServer();
      set({
        server: null,
        serverPeerSnapshots: [],
        lastServerRevision: -1,
        serverError: null,
      });
    } catch (error) {
      set({ serverError: getErrorMessage(error) });
    }
  },

  refreshServer: async () => {
    if (!get().server?.running) return;
    try {
      const server = await api.getRemoteServerState();
      set({ server });
      if (server.running && server.revision !== get().lastServerRevision) {
        const peers = await api.getRemotePeerSnapshots();
        set({
          serverPeerSnapshots: peers,
          lastServerRevision: server.revision,
        });
        // A merge can also update existing local records (newer description /
        // tags for the same fingerprint). Reload the local snapshot too, not
        // only the peer overlay, so those updates become visible immediately.
        const snapshot = await api.currentSnapshot();
        if (snapshot) useAppStore.setState({ snapshot });
      }
    } catch (error) {
      set({ serverError: getErrorMessage(error) });
    }
  },

  approveRequest: async (id, accept) => {
    try {
      const server = await api.approveRemoteRequest(id, accept);
      set({ server, serverError: null });
      if (accept) {
        useAppStore.getState().pushToast("success", "已同意远程请求");
      }
    } catch (error) {
      set({ serverError: getErrorMessage(error) });
    }
  },

  connectClient: async (host, port) => {
    set({
      client: {
        ...idleClient(host, port),
        status: "waiting",
        message: "已发送连接申请，等待服务端同意…",
      },
    });
    try {
      const requestId = await api.remoteConnect(host, port);
      set((state) => ({
        client: { ...state.client, requestId, message: "等待服务端同意…" },
      }));
    } catch (error) {
      set((state) => ({
        client: {
          ...state.client,
          status: "error",
          message: getErrorMessage(error),
        },
      }));
    }
  },

  disconnectClient: () => set({ client: idleClient() }),

  syncNow: async () => {
    const client = get().client;
    if (client.status !== "connected" || !client.token || client.syncing) return;
    set((state) => ({
      client: { ...state.client, syncing: true, lastAttemptAt: Date.now() },
    }));
    try {
      const snapshot = await api.remoteFetchSnapshot(
        client.host,
        client.port,
        client.token,
      );
      set((state) => ({
        client: {
          ...state.client,
          syncing: false,
          snapshot,
          lastSyncedAt: Date.now(),
          message: null,
        },
      }));
    } catch (error) {
      set((state) => ({
        client: {
          ...state.client,
          syncing: false,
          message: getErrorMessage(error),
        },
      }));
    }
  },

  requestMerge: async () => {
    const client = get().client;
    if (client.status !== "connected" || !client.token || client.mergeBusy) return;
    set((state) => ({
      client: { ...state.client, mergeBusy: true, mergeMessage: null },
    }));
    try {
      const mergeRequestId = await api.remoteRequestMerge(
        client.host,
        client.port,
        client.token,
      );
      set((state) => ({
        client: {
          ...state.client,
          mergeRequestId,
          mergeMessage: "已申请向服务端合并本机素材信息，等待同意…",
        },
      }));
    } catch (error) {
      set((state) => ({
        client: {
          ...state.client,
          mergeBusy: false,
          mergeMessage: getErrorMessage(error),
        },
      }));
    }
  },

  tick: async () => {
    if (ticking) return;
    ticking = true;
    try {
      const state = get();
      if (state.server?.running) await get().refreshServer();

      const current = get().client;
      if (current.status === "waiting" && current.requestId) {
        try {
          const poll = await api.remotePollRequest(
            current.host,
            current.port,
            current.requestId,
          );
          if (poll.status === "approved" && poll.token) {
            set((state2) => ({
              client: {
                ...state2.client,
                status: "connected",
                token: poll.token,
                requestId: null,
                message: null,
              },
            }));
            await get().syncNow();
            useAppStore.getState().pushToast("success", "已连接远程服务端");
          } else if (poll.status === "rejected") {
            set((state2) => ({
              client: {
                ...state2.client,
                status: "error",
                requestId: null,
                message: "服务端拒绝了连接请求。",
              },
            }));
          }
        } catch (error) {
          set((state2) => ({
            client: { ...state2.client, message: getErrorMessage(error) },
          }));
        }
      }

      const connected = get().client;
      if (
        connected.status === "connected" &&
        connected.token &&
        !connected.syncing &&
        (connected.lastSyncedAt === null ||
          Date.now() - (connected.lastAttemptAt ?? 0) >= SYNC_INTERVAL_MS)
      ) {
        await get().syncNow();
      }

      const merging = get().client;
      if (merging.status === "connected" && merging.mergeRequestId) {
        try {
          const poll = await api.remotePollRequest(
            merging.host,
            merging.port,
            merging.mergeRequestId,
          );
          if (poll.status === "consumed") {
            // The server processed our push but the response was lost (for
            // example the connection was briefly interrupted). The approval is
            // single-use, so treat "consumed" as success instead of leaving
            // the merge stuck waiting for another approval.
            set((state2) => ({
              client: {
                ...state2.client,
                mergeRequestId: null,
                mergeBusy: false,
                mergeMessage: "服务端已处理这次合并申请，正在确认结果…",
              },
            }));
            await get().syncNow();
          } else if (poll.status === "approved" && merging.token) {
            const result = await api.remotePushSnapshot(
              merging.host,
              merging.port,
              merging.token,
              merging.mergeRequestId,
            );
            const updatedCount = result.updated ?? 0;
            set((state2) => ({
              client: {
                ...state2.client,
                mergeRequestId: null,
                mergeBusy: false,
                mergeMessage: `已发送：新增 ${result.added} 项，更新 ${updatedCount} 项，跳过 ${result.skipped} 项无变化素材。`,
              },
            }));
            useAppStore.getState().pushToast(
              "success",
              `服务端已合并：新增 ${result.added} 项，更新 ${updatedCount} 项素材信息`,
            );
          } else if (poll.status === "rejected") {
            set((state2) => ({
              client: {
                ...state2.client,
                mergeRequestId: null,
                mergeBusy: false,
                mergeMessage: "服务端拒绝了这次合并申请。",
              },
            }));
          }
        } catch (error) {
          // Keep the request pending so the next tick can retry after a
          // transient socket reset. Clearing it here used to make a single
          // failed push abandon an already-approved merge permanently.
          set((state2) => ({
            client: {
              ...state2.client,
              mergeMessage: `合并发送暂时中断，正在重试：${getErrorMessage(error)}`,
            },
          }));
        }
      }
    } finally {
      ticking = false;
    }
  },
}));

export function startRemoteTicker(): () => void {
  void useRemoteStore.getState().tick();
  const timer = window.setInterval(() => {
    void useRemoteStore.getState().tick();
  }, 1000);
  return () => window.clearInterval(timer);
}
