import { GlassLens } from "../vendor/liquid-glass/glass-lens";
import {
  Check,
  Cloud,
  Copy,
  LoaderCircle,
  MonitorUp,
  RefreshCw,
  Server,
  Unplug,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";

import { useRemoteStore } from "../remoteStore";
import { DialogShell } from "./Primitives";

export function RemoteDialog() {
  const open = useRemoteStore((state) => state.dialogOpen);
  const mode = useRemoteStore((state) => state.mode);
  const server = useRemoteStore((state) => state.server);
  const serverError = useRemoteStore((state) => state.serverError);
  const client = useRemoteStore((state) => state.client);
  const setMode = useRemoteStore((state) => state.setMode);
  const close = useRemoteStore((state) => state.closeDialog);
  const startServer = useRemoteStore((state) => state.startServer);
  const stopServer = useRemoteStore((state) => state.stopServer);
  const approve = useRemoteStore((state) => state.approveRequest);
  const connect = useRemoteStore((state) => state.connectClient);
  const disconnect = useRemoteStore((state) => state.disconnectClient);
  const syncNow = useRemoteStore((state) => state.syncNow);
  const requestMerge = useRemoteStore((state) => state.requestMerge);
  const [port, setPort] = useState("8765");
  const [host, setHost] = useState("");
  const [clientPort, setClientPort] = useState("8765");
  const [copied, setCopied] = useState(false);
  const [startBusy, setStartBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setPort(server?.port ? String(server.port) : "8765");
      setHost(client.status === "idle" ? "" : client.host);
      setClientPort(String(client.port || 8765));
      setCopied(false);
    }
    // Only reset inputs when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const serverRunning = Boolean(server?.running);
  const serverPort = Number(port);
  const clientPortNumber = Number(clientPort);
  const canConnect = host.trim().length > 0 && Number.isInteger(clientPortNumber) && clientPortNumber >= 1024 && clientPortNumber <= 65535;
  const canStart = Number.isInteger(serverPort) && serverPort >= 1024 && serverPort <= 65535;

  const copyAddresses = async () => {
    if (!server?.addresses.length) return;
    try {
      await navigator.clipboard.writeText(server.addresses.join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <DialogShell
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title="连接远程工作区"
      description="只同步素材的标签、描述、拍摄时间等信息，不传输视频、照片或音频文件。"
      size="lg"
      footer={
        <button type="button" className="button button-primary" onClick={close}>
          完成
        </button>
      }
    >
      <div className="remote-dialog-body form-stack">
        <div className="ai-mode-switch" data-glass-host="" role="radiogroup" aria-label="远程工作区角色">
          <GlassLens value={mode} />
          <button
            type="button"
            role="radio"
            aria-checked={mode === "server"}
            className={`ai-mode-card${mode === "server" ? " is-selected" : ""}`}
            onClick={() => setMode("server")}
          >
            <span className="ai-mode-icon" aria-hidden="true"><Server size={19} /></span>
            <span>
              <strong>作为服务端</strong>
              <small>同意客户端连接并分享当前工作区的素材信息。</small>
            </span>
            {mode === "server" && <span data-glass-highlight="" aria-hidden="true" />}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={mode === "client"}
            className={`ai-mode-card${mode === "client" ? " is-selected" : ""}`}
            onClick={() => setMode("client")}
          >
            <span className="ai-mode-icon" aria-hidden="true"><MonitorUp size={19} /></span>
            <span>
              <strong>作为客户端</strong>
              <small>输入服务端的 IP 和端口，经服务端同意后同步信息。</small>
            </span>
            {mode === "client" && <span data-glass-highlight="" aria-hidden="true" />}
          </button>
        </div>

        {mode === "server" ? (
          <div className="remote-panel">
            {!serverRunning ? (
              <>
                <div className="remote-intro-card">
                  <Server size={18} aria-hidden="true" />
                  <div>
                    <strong>让其他电脑连接这台电脑</strong>
                    <p>服务端每次都会先显示客户端的 IP、主机名和系统信息。只有你点击同意后，对方才能读取信息或合并它自己的素材记录。</p>
                  </div>
                </div>
                <div className="remote-form-row">
                  <div className="field-group">
                    <label className="field-label" htmlFor="remote-server-port">监听端口</label>
                    <input
                      id="remote-server-port"
                      className="text-input"
                      type="number"
                      min={1024}
                      max={65535}
                      value={port}
                      onChange={(event) => setPort(event.target.value)}
                    />
                    <p className="field-hint">同一局域网内的客户端填写你的 IP 和这个端口。Windows 防火墙可能询问是否允许访问。</p>
                  </div>
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={!canStart || startBusy}
                    onClick={() => {
                      if (!canStart) return;
                      setStartBusy(true);
                      void startServer(serverPort).finally(() => setStartBusy(false));
                    }}
                  >
                    {startBusy ? <LoaderCircle className="spin" size={15} aria-hidden="true" /> : <Server size={15} aria-hidden="true" />}
                    {startBusy ? "正在启动…" : "启动服务端"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="remote-running-card">
                  <div className="remote-running-title">
                    <span className="remote-live-dot" aria-hidden="true" />
                    <strong>服务端正在监听</strong>
                  </div>
                  <div className="remote-address-block">
                    <span>让客户端填写以下地址</span>
                    <code>{server?.addresses.join("  ·  ") || `127.0.0.1:${server?.port}`}</code>
                    <div className="remote-address-actions">
                      <button type="button" className="button button-secondary button-compact" onClick={() => void copyAddresses()}>
                        {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                        {copied ? "已复制" : "复制地址"}
                      </button>
                      <button type="button" className="button button-ghost button-compact" onClick={() => void stopServer()}>
                        <Unplug size={14} aria-hidden="true" />停止服务端
                      </button>
                    </div>
                  </div>
                  <p className="field-hint">{`当前电脑：${server?.hostname ?? ""}。关闭 MVO 后服务端会自动停止。`}</p>
                </div>

                <div className="remote-requests">
                  <div className="remote-section-heading">
                    <h4>待处理申请</h4>
                    <span>{server?.pending.length ?? 0}</span>
                  </div>
                  {server && server.pending.length === 0 ? (
                    <p className="remote-empty">还没有待同意的请求。客户端连接或申请合并时，会在这里出现。</p>
                  ) : null}
                  {server?.pending.map((request) => (
                    <article className="remote-request-card" key={request.id}>
                      <div className="remote-request-icon" aria-hidden="true">
                        {request.kind === "merge" ? <RefreshCw size={16} /> : <Users size={16} />}
                      </div>
                      <div className="remote-request-copy">
                        <strong>{request.hostname}</strong>
                        <span>{request.kind === "merge" ? "申请将其本机素材记录合并到服务端" : "申请查看并同步服务端的素材信息"}</span>
                        <small>{request.ip} · {request.os} · MVO {request.appVersion}</small>
                      </div>
                      <div className="remote-request-actions">
                        <button type="button" className="button button-ghost button-compact" onClick={() => void approve(request.id, false)}>
                          <X size={14} aria-hidden="true" />拒绝
                        </button>
                        <button type="button" className="button button-primary button-compact" onClick={() => void approve(request.id, true)}>
                          <Check size={14} aria-hidden="true" />同意
                        </button>
                      </div>
                    </article>
                  ))}
                </div>

                <div className="remote-requests">
                  <div className="remote-section-heading">
                    <h4>已同意连接的客户端</h4>
                    <span>{server?.clients.length ?? 0}</span>
                  </div>
                  {server && server.clients.length === 0 ? (
                    <p className="remote-empty">尚无已连接客户端。</p>
                  ) : null}
                  {server?.clients.map((client) => (
                    <div className="remote-client-row" key={client.clientId}>
                      <span className="remote-client-name">{client.hostname}</span>
                      <span>{client.ip}</span>
                      <span>{client.os}</span>
                      <span>{client.lastMergeAtMs ? "已合并素材记录" : "仅查看中"}</span>
                    </div>
                  ))}
                </div>
                {serverError ? <p className="inline-error" role="alert">{serverError}</p> : null}
              </>
            )}
          </div>
        ) : (
          <div className="remote-panel">
            {client.status === "idle" || client.status === "error" ? (
              <>
                <div className="remote-intro-card">
                  <MonitorUp size={18} aria-hidden="true" />
                  <div>
                    <strong>连接服务端的素材时间轴</strong>
                    <p>连接后会先请求服务端同意。同意后，每 30 秒自动同步；也可以随时立即同步或申请将本机的素材信息合并给服务端。</p>
                  </div>
                </div>
                <div className="remote-form-row">
                  <div className="field-group">
                    <label className="field-label" htmlFor="remote-client-host">服务端 IP 或主机名</label>
                    <input
                      id="remote-client-host"
                      className="text-input"
                      value={host}
                      onChange={(event) => setHost(event.target.value)}
                      placeholder="例如 192.168.1.20"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </div>
                  <div className="field-group remote-port-field">
                    <label className="field-label" htmlFor="remote-client-port">端口</label>
                    <input
                      id="remote-client-port"
                      className="text-input"
                      type="number"
                      min={1024}
                      max={65535}
                      value={clientPort}
                      onChange={(event) => setClientPort(event.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={!canConnect}
                    onClick={() => void connect(host.trim(), clientPortNumber)}
                  >
                    <Cloud size={15} aria-hidden="true" />连接服务端
                  </button>
                </div>
                {client.message ? <p className="inline-error" role="alert">{client.message}</p> : null}
              </>
            ) : client.status === "waiting" ? (
              <div className="remote-waiting-card" role="status">
                <LoaderCircle className="spin" size={24} aria-hidden="true" />
                <div>
                  <strong>等待服务端同意…</strong>
                  <p>{`已向 ${client.host}:${client.port} 发送连接申请。请让服务端在“待处理申请”中点击“同意”。`}</p>
                </div>
                <button type="button" className="button button-secondary" onClick={disconnect}>取消连接</button>
              </div>
            ) : (
              <>
                <div className="remote-connected-card">
                  <div className="remote-address-block">
                    <div className="remote-running-title">
                      <span className="remote-live-dot" aria-hidden="true" />
                      <strong>{`已连接 ${client.host}:${client.port}`}</strong>
                    </div>
                    <p>{`服务端工作区：${client.snapshot?.workspace.name ?? "等待同步"} · ${client.lastSyncedAt ? `上次同步 ${new Date(client.lastSyncedAt).toLocaleTimeString()}` : "尚未同步"}`}</p>
                    <p className="field-hint">{`已获取 ${client.snapshot?.assets.length ?? 0} 项素材信息；这些远程素材只用于显示，不会修改本机文件。`}</p>
                  </div>
                  <div className="remote-connected-actions">
                    <button type="button" className="button button-secondary button-compact" onClick={() => void syncNow()} disabled={client.syncing}>
                      <RefreshCw className={client.syncing ? "spin" : ""} size={14} aria-hidden="true" />
                      {client.syncing ? "正在同步…" : "立即同步"}
                    </button>
                    <button type="button" className="button button-secondary button-compact" onClick={() => void requestMerge()} disabled={client.mergeBusy}>
                      <MonitorUp size={14} aria-hidden="true" />
                      {client.mergeBusy ? "等待服务端回复…" : "申请合并本机信息"}
                    </button>
                    <button type="button" className="button button-ghost button-compact" onClick={disconnect}>
                      <Unplug size={14} aria-hidden="true" />断开
                    </button>
                  </div>
                </div>
                <p className="field-hint">连接成功后会自动同步。合并只发送素材信息；内容相同（按指纹和大小）不会重复记录，只会把本机较新的描述或标签合并到服务端已有素材。</p>
                {client.message ? <p className="inline-error" role="alert">{client.message}</p> : null}
                {client.mergeMessage ? <p className="remote-merge-status" role="status">{client.mergeMessage}</p> : null}
              </>
            )}
          </div>
        )}
      </div>
    </DialogShell>
  );
}
