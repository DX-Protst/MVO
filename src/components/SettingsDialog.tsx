import { GlassLens } from "../vendor/liquid-glass/glass-lens";
import { Info, Languages, Monitor, Moon, Sun, Sparkles } from "lucide-react";

import packageJson from "../../package.json";
import { useAppStore } from "../store";
import type { Locale, ThemeMode } from "../types";
import { DialogShell } from "./Primitives";

const themeOptions: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
  { value: "system", label: "跟随系统", icon: Monitor },
  { value: "light", label: "浅色", icon: Sun },
  { value: "dark", label: "深色", icon: Moon },
];

const languageOptions: { value: Locale; label: string }[] = [
  { value: "zh-CN", label: "简体中文" },
  { value: "en-US", label: "English" },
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
            </div>
          </div>
          <div className="segmented settings-options" data-light="pill" data-glass-host="" role="radiogroup" aria-label="外观">
            <GlassLens value={theme} />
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
                  {checked && <span data-glass-highlight="" aria-hidden="true" />}
                  <Icon size={17} aria-hidden="true" />
                  <span>{option.label}</span>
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
            </div>
          </div>
          <div className="segmented settings-options" data-light="pill" data-glass-host="" role="radiogroup" aria-label="界面语言">
            <GlassLens value={language} />
            {languageOptions.map((option) => {
              const checked = language === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  className={`settings-option${checked ? " is-selected" : ""}`}
                  onClick={() => setLanguage(option.value)}
                >
                  {checked && <span data-glass-highlight="" aria-hidden="true" />}
                  {option.label}
                </button>
              );
            })}
          </div>
        </section>
        <section className="settings-card" aria-labelledby="settings-ai-heading">
          <div className="settings-card-heading">
            <span className="settings-card-icon" aria-hidden="true">
              <Sparkles size={17} />
            </span>
            <div>
              <h3 id="settings-ai-heading">AI 服务</h3>
              <p>
                {aiSettings
                  ? `${aiSettings.mode === "local" ? "本地" : "云端"} · ${aiSettings.provider} · ${aiSettings.visionModel || aiSettings.audioModel || "未选择模型"}`
                  : "AI 服务尚未配置"}
              </p>
            </div>
          </div>
          <button type="button" className="button button-secondary button-compact" onClick={openAiSettings}>
            配置 AI 服务
          </button>
        </section>
        <section className="settings-card" aria-labelledby="settings-about-heading">
          <div className="settings-card-heading">
            <span className="settings-card-icon" aria-hidden="true">
              <Info size={17} />
            </span>
            <div>
              <h3 id="settings-about-heading">关于 MVO</h3>
              <p>版本 {packageJson.version} · 作者 GodWen · 社交链接与版本更新。</p>
            </div>
          </div>
          <button type="button" className="button button-secondary button-compact" onClick={openAbout}>
            信息与更新
          </button>
        </section>
      </div>
    </DialogShell>
  );
}
