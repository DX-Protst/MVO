import {
  Check,
  Download,
  ExternalLink,
  Info,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { SiBilibili, SiGithub, SiGmail, SiX, SiYoutube } from "react-icons/si";
import { useEffect, useRef } from "react";

import packageJson from "../../package.json";
import { api } from "../lib/api";
import { useAppStore } from "../store";
import { DialogShell, LogoMark } from "./Primitives";

const REPO_URL = "https://github.com/tuowen0528/MVO";
const SOCIALS = [
  { label: "YouTube", url: "https://www.youtube.com/@TuoWen-0528", Icon: SiYoutube },
  { label: "X", url: "https://x.com/TuoWen0528", Icon: SiX },
  { label: "bilibili", url: "https://space.bilibili.com/430024579", Icon: SiBilibili },
  { label: "Gmail", url: "mailto:tuowen0528@gmail.com", Icon: SiGmail },
];

function openExternal(url: string) {
  void api.openExternalUrl(url);
}

export function AboutDialog() {
  const open = useAppStore((state) => state.aboutOpen);
  const close = useAppStore((state) => state.closeAbout);
  const autoUpdateCheck = useAppStore((state) => state.autoUpdateCheck);
  const setAutoUpdateCheck = useAppStore((state) => state.setAutoUpdateCheck);
  const updateStatus = useAppStore((state) => state.updateStatus);
  const updateInfo = useAppStore((state) => state.updateInfo);
  const updateError = useAppStore((state) => state.updateError);
  const updateProgress = useAppStore((state) => state.updateProgress);
  const updateMessage = useAppStore((state) => state.updateMessage);
  const checkForUpdates = useAppStore((state) => state.checkForUpdates);
  const downloadAndInstall = useAppStore((state) => state.downloadAndInstallUpdate);
  const aboutScrollRef = useRef<HTMLDivElement>(null);

  const busy = updateStatus === "checking" || updateStatus === "downloading" || updateStatus === "installing";
  const updateFirst =
    updateStatus === "available" ||
    updateStatus === "downloading" ||
    updateStatus === "installing";

  useEffect(() => {
    if (!open || !updateFirst) return;
    const scroller = aboutScrollRef.current?.parentElement;
    if (scroller) scroller.scrollTop = 0;
  }, [open, updateFirst]);

  const updateCard = (
        <section className="about-card" aria-labelledby="about-update-heading">
          <div className="about-card-heading">
            <RefreshCw size={17} aria-hidden="true" />
            <h4 id="about-update-heading">版本更新</h4>
          </div>
          <div className="about-version-row">
            <div>
              <strong>{`当前版本 ${packageJson.version}`}</strong>
              <p>{updateInfo?.latestVersion ? `GitHub 最新版本 ${updateInfo.latestVersion}` : "从 GitHub Releases 检查新版本。"}</p>
            </div>
            <button
              type="button"
              className="button button-secondary button-compact"
              onClick={() => void checkForUpdates(true)}
              disabled={busy}
            >
              {updateStatus === "checking" ? <LoaderCircle className="spin" size={14} aria-hidden="true" /> : <RefreshCw size={14} aria-hidden="true" />}
              {updateStatus === "checking" ? "正在检查…" : "检查更新"}
            </button>
          </div>
          <label className="ai-check-row about-auto-check">
            <input
              type="checkbox"
              checked={autoUpdateCheck}
              onChange={(event) => setAutoUpdateCheck(event.target.checked)}
            />
            <span>
              <strong>每次启动时自动检查更新</strong>
              <small>只在启动时访问 GitHub 的公开版本信息，不会上传工作区内容。</small>
            </span>
          </label>
          {updateStatus === "up-to-date" ? (
            <p className="about-status about-status-ok" role="status"><Check size={15} aria-hidden="true" />当前已是最新版本。</p>
          ) : null}
          {updateStatus === "error" && updateError ? (
            <p className="about-status about-status-error" role="alert">{updateError}</p>
          ) : null}
          {updateStatus === "available" && updateInfo ? (
            <div className="about-update-available" role="status">
              <div className="about-update-heading">
                <Download size={17} aria-hidden="true" />
                <div>
                  <strong>发现新版本 {updateInfo.latestVersion}</strong>
                  <p>安装会保留工作区、设置和已下载的本地模型。</p>
                </div>
              </div>
              {updateInfo.notes ? <div className="about-release-notes">{updateInfo.notes.slice(0, 2400)}</div> : null}
              <div className="about-update-actions">
                <button
                  type="button"
                  className="button button-secondary button-compact"
                  onClick={() => {
                    if (updateInfo.releaseUrl) openExternal(updateInfo.releaseUrl);
                  }}
                  disabled={!updateInfo.releaseUrl}
                >
                  <ExternalLink size={14} aria-hidden="true" />查看 Release
                </button>
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => void downloadAndInstall()}
                >
                  <Download size={15} aria-hidden="true" />下载并安装，然后重启
                </button>
              </div>
            </div>
          ) : null}
          {updateStatus === "downloading" || updateStatus === "installing" ? (
            <div className="about-update-progress" role="status" aria-live="polite">
              <div className="about-progress-head">
                <span>{updateMessage ?? "正在更新…"}</span>
                <span>{Math.round(updateProgress)}%</span>
              </div>
              <div className="ai-progress-track" role="progressbar" aria-label="更新进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(updateProgress)}>
                <span style={{ width: `${updateProgress}%` }} />
              </div>
            </div>
          ) : null}
          <p className="about-update-note"><ShieldCheck size={14} aria-hidden="true" />更新包会校验 SHA-256，并在原安装位置静默安装后自动重启 MVO。</p>
        </section>
  );

  return (
    <DialogShell
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title="信息与更新"
      description="关于 MVO、作者链接和版本更新。"
      size="lg"
      footer={
        <button type="button" className="button button-primary" onClick={close}>
          完成
        </button>
      }
    >
      <div className="about-page form-stack" ref={aboutScrollRef}>
        <section className="about-hero">
          <LogoMark size={48} />
          <div>
            <h3>MVO <small>Multiple Video Organizer</small></h3>
            <p>{`版本 ${packageJson.version} · 本地优先的素材整理与时间轴工作台`}</p>
          </div>
        </section>

        {updateFirst ? updateCard : null}

        <section className="about-card" aria-labelledby="about-author-heading">
          <div className="about-card-heading">
            <Info size={17} aria-hidden="true" />
            <h4 id="about-author-heading">作者</h4>
          </div>
          <div className="about-author-row">
            <div>
              <strong>GodWen</strong>
              <p>开发者 · 欢迎交流反馈</p>
            </div>
            <a
              className="about-icon-link"
              href={REPO_URL}
              aria-label="打开 GodWen 的 GitHub 仓库"
              title="GitHub 仓库"
              onClick={(event) => {
                event.preventDefault();
                openExternal(REPO_URL);
              }}
            >
              <SiGithub aria-hidden="true" />
              <span>GitHub 仓库</span>
            </a>
          </div>
          <div className="about-socials" aria-label="作者社交链接">
            {SOCIALS.map(({ label, url, Icon }) => (
              <a
                key={label}
                className="about-icon-link"
                href={url}
                aria-label={label}
                title={label === "Gmail" ? "tuowen0528@gmail.com" : label}
                onClick={(event) => {
                  event.preventDefault();
                  openExternal(url);
                }}
              >
                <Icon aria-hidden="true" />
                <span>{label}</span>
              </a>
            ))}
          </div>
          <p className="about-email">联系我：<button type="button" className="text-button" onClick={() => openExternal("mailto:tuowen0528@gmail.com")}>tuowen0528@gmail.com</button></p>
        </section>

        {updateFirst ? null : updateCard}
      </div>
    </DialogShell>
  );
}
