import { Check, Info, Languages, Monitor, Moon, Sun, Sparkles } from "lucide-react";

import packageJson from "../../package.json";
import { useAppStore } from "../store";
import type { Locale, ThemeMode } from "../types";
import { DialogShell } from "./Primitives";

const themeOptions: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
  { value: "system", label: "跟随系统", icon: Monitor },
  { value: "light", label: "浅色", icon: Sun },
  { value: "dark", label: "深色", icon: Moon },
];

const languageOptions: { value: Locale; label: string; hint: string }[] = [
  { value: "zh-CN", label: "简体中文", hint: "中文界面" },
  { value: "en-US", label: "English", hint: "English interface" },
];

export function SettingsDialog() {
  const open = useAppStore((state) => state.settingsOpen);
  const close = useAppStore((state) => state.closeSettings);
  const theme = useAppStore((state) => state.theme);
  const setTheme = useAppStore((state) => state.setTheme);
  const language = useAppStore((state) => state.language);
  const setLanguage = useAppStore((state) => state.setLanguage);
  const aiSettings = useAppStore((state) => state.aiSettings);
  const openAiSettings = useAppStore((state) => state.openAiSettings);
  const openAbout = useAppStore((state) => state.openAbout);
  return (
    <DialogShell
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      title="设置"
      description="外观和界面语言会立即生效，并保存在这台电脑上。"
      footer={
        <button type="button" className="button button-primary" onClick={close}>
          完成
        </button>
      }
    >
      <div className="settings-grid">
        <section className="settings-card" aria-labelledby="settings-theme-heading">
          <div className="settings-card-heading">
            <span className="settings-card-icon" aria-hidden="true">
              <Sun size={17} />
            </span>
            <div>
              <h3 id="settings-theme-heading">外观</h3>
              <p>选择界面的明暗主题。</p>
            </div>
          </div>
          <div className="settings-options" role="radiogroup" aria-label="外观">
            {themeOptions.map((option) => {
              const Icon = option.icon;
              const checked = theme === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  className={`settings-option${checked ? " is-selected" : ""}`}
                  onClick={() => setTheme(option.value)}
                >
                  <Icon size={17} aria-hidden="true" />
                  <span>{option.label}</span>
                  {checked ? <Check size={15} aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
        </section>
        <section className="settings-card" aria-labelledby="settings-language-heading">
          <div className="settings-card-heading">
            <span className="settings-card-icon" aria-hidden="true">
              <Languages size={17} />
            </span>
            <div>
              <h3 id="settings-language-heading">界面语言</h3>
              <p>选择菜单、标签和提示文字的语言。</p>
            </div>
          </div>
          <div className="settings-options" role="radiogroup" aria-label="界面语言">
            {languageOptions.map((option) => {
              const checked = language === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  className={`settings-option settings-language-option${checked ? " is-selected" : ""}`}
                  onClick={() => setLanguage(option.value)}
                >
                  <span className="settings-language-copy">
                    <strong>{option.label}</strong>
                    <small>{option.hint}</small>
                  </span>
                  {checked ? <Check size={15} aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
        </section>
        <section className="settings-card settings-card-wide settings-ai-card" aria-labelledby="settings-ai-heading">
          <div className="settings-card-heading">
            <span className="settings-card-icon" aria-hidden="true">
              <Sparkles size={17} />
            </span>
            <div>
              <h3 id="settings-ai-heading">AI 服务</h3>
              <p>使用本地或云端模型，为视频、照片和音频生成描述和分组标签。</p>
            </div>
          </div>
          <div className="settings-ai-summary">
            <span>
              {aiSettings
                ? `${aiSettings.mode === "local" ? "本地" : "云端"} · ${aiSettings.provider} · ${aiSettings.visionModel || aiSettings.audioModel || "未选择模型"}`
                : "AI 服务尚未配置"}
            </span>
            <button type="button" className="button button-secondary button-compact" onClick={openAiSettings}>
              配置 AI 服务
            </button>
          </div>
        </section>
        <section className="settings-card settings-card-wide" aria-labelledby="settings-about-heading">
          <div className="settings-card-heading">
            <span className="settings-card-icon" aria-hidden="true">
              <Info size={17} />
            </span>
            <div>
              <h3 id="settings-about-heading">关于 MVO</h3>
              <p>版本 {packageJson.version} · 作者 GodWen · 社交链接与版本更新。</p>
            </div>
          </div>
          <div className="settings-ai-summary">
            <span>MVO {packageJson.version}</span>
            <button type="button" className="button button-secondary button-compact" onClick={openAbout}>
              信息与更新
            </button>
          </div>
        </section>
      </div>
    </DialogShell>
  );
}
