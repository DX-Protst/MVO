import { GlassLens } from "../vendor/liquid-glass/glass-lens";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  Check,
  ChevronDown,
  Cloud,
  HardDrive,
  KeyRound,
  LoaderCircle,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { api } from "../lib/api";
import { useAppStore } from "../store";
import type {
  AiSettingsInput,
  AiSettingsView,
  BuiltinModelProgress,
  BuiltinModelStatus,
} from "../types";
import { ConfirmDialog, DialogShell } from "./Primitives";

type AiForm = Omit<AiSettingsInput, "apiKey">;

interface ProviderPreset {
  id: string;
  label: string;
  mode: "local" | "cloud";
  baseUrl: string;
  visionModel: string;
  audioModel: string;
}

const PROVIDERS: ProviderPreset[] = [
  {
    id: "ollama",
    label: "Ollama（本地）",
    mode: "local",
    baseUrl: "http://127.0.0.1:11434/v1",
    visionModel: "qwen3-vl:4b",
    audioModel: "",
  },
  {
    id: "lm-studio",
    label: "LM Studio（本地）",
    mode: "local",
    baseUrl: "http://127.0.0.1:1234/v1",
    visionModel: "qwen3-vl-4b",
    audioModel: "",
  },
  {
    id: "foundry-local",
    label: "内置本地模型（Foundry Local）",
    mode: "local",
    baseUrl: "builtin://foundry-local",
    visionModel: "qwen3.5-4b",
    audioModel: "whisper-base",
  },
  {
    id: "openai",
    label: "OpenAI",
    mode: "cloud",
    baseUrl: "https://api.openai.com/v1",
    visionModel: "gpt-4o-mini",
    audioModel: "",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    mode: "cloud",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    visionModel: "gemini-2.5-flash",
    audioModel: "gemini-2.5-flash",
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    mode: "cloud",
    baseUrl: "https://api.anthropic.com/v1",
    visionModel: "claude-sonnet-4-5",
    audioModel: "",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    mode: "cloud",
    baseUrl: "https://openrouter.ai/api/v1",
    visionModel: "google/gemini-2.5-flash",
    audioModel: "",
  },
  {
    id: "dashscope",
    label: "通义千问 DashScope",
    mode: "cloud",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    visionModel: "qwen-vl-max",
    audioModel: "",
  },
  {
    id: "custom",
    label: "自定义提供方",
    mode: "cloud",
    baseUrl: "",
    visionModel: "",
    audioModel: "",
  },
  {
    id: "custom",
    label: "自定义本地服务",
    mode: "local",
    baseUrl: "",
    visionModel: "",
    audioModel: "",
  },
];

const DEFAULT_FORM: AiForm = {
  mode: "local",
  provider: "ollama",
  baseUrl: PROVIDERS[0].baseUrl,
  visionModel: PROVIDERS[0].visionModel,
  audioModel: "",
  outputLanguage: "zh-CN",
  skipDescribed: true,
};

function fromSettings(settings: AiSettingsView): AiForm {
  return {
    mode: settings.mode,
    provider: settings.provider,
    baseUrl: settings.baseUrl,
    visionModel: settings.visionModel,
    audioModel: settings.audioModel,
    outputLanguage: settings.outputLanguage,
    skipDescribed: settings.skipDescribed,
  };
}

function providersFor(mode: "local" | "cloud"): ProviderPreset[] {
  return PROVIDERS.filter((provider) => provider.mode === mode);
}

export function AiSettingsDialog() {
  const open = useAppStore((state) => state.aiSettingsOpen);
  const close = useAppStore((state) => state.closeAiSettings);
  const saved = useAppStore((state) => state.aiSettings);
  const save = useAppStore((state) => state.saveAiSettings);
  const clearKey = useAppStore((state) => state.clearAiApiKey);
  const testConnection = useAppStore((state) => state.testAiConnection);
  const loadAiSettings = useAppStore((state) => state.loadAiSettings);
  const [form, setForm] = useState<AiForm>(DEFAULT_FORM);
  const [apiKey, setApiKey] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<"saving" | "testing" | "clearing" | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [status, setStatus] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [builtinStatus, setBuiltinStatus] = useState<BuiltinModelStatus | null>(null);
  const [builtinError, setBuiltinError] = useState<string | null>(null);
  const [builtinBusy, setBuiltinBusy] = useState<"download" | "load" | "unload" | "use" | null>(null);
  const [builtinProgress, setBuiltinProgress] = useState<BuiltinModelProgress | null>(null);

  useEffect(() => {
    if (!open) return;
    setForm(saved ? fromSettings(saved) : DEFAULT_FORM);
    setApiKey("");
    setDirty(false);
    setFormError(null);
    setStatus(null);
    setBusy(null);
    setDiscardOpen(false);
    // Only reset when the dialog opens; saving or testing must not discard the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open || dirty || !saved) return;
    setForm(fromSettings(saved));
  }, [open, saved, dirty]);

  useEffect(() => {
    if (!open) return;
    let disposed = false;
    let stopProgress: (() => void) | undefined;
    setBuiltinStatus(null);
    setBuiltinError(null);
    setBuiltinBusy(null);
    setBuiltinProgress(null);
    void api
      .getBuiltinModelStatus()
      .then((status) => {
        if (!disposed) setBuiltinStatus(status);
      })
      .catch((error) => {
        if (!disposed) setBuiltinError(error instanceof Error ? error.message : String(error));
      });
    void api
      .subscribeBuiltinModelProgress((progress) => {
        if (!disposed) setBuiltinProgress(progress);
      })
      .then((stop) => {
        if (disposed) stop();
        else stopProgress = stop;
      });
    return () => {
      disposed = true;
      stopProgress?.();
    };
  }, [open]);

  const providerOptions = useMemo(() => providersFor(form.mode), [form.mode]);
  const provider = providerOptions.find((item) => item.id === form.provider) ?? providerOptions[0];
  const keyStored = Boolean(
    saved?.apiKeyStored && saved.provider === form.provider && saved.mode === form.mode,
  );

  const update = <K extends keyof AiForm>(key: K, value: AiForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setDirty(true);
    setFormError(null);
    setStatus(null);
  };

  const selectMode = (mode: "local" | "cloud") => {
    if (mode === form.mode) return;
    const preferBuiltin =
      mode === "local" &&
      (builtinStatus?.active ||
        (saved?.mode === "local" && saved.provider === "foundry-local"));
    const preset =
      providersFor(mode).find((item) => preferBuiltin && item.id === "foundry-local") ??
      providersFor(mode)[0];
    setForm((current) => ({
      ...current,
      mode,
      provider: preset.id,
      baseUrl: preset.baseUrl,
      visionModel: preset.visionModel,
      audioModel: preset.audioModel,
    }));
    setDirty(true);
    setStatus(null);
    setFormError(null);
  };

  const selectProvider = (providerId: string) => {
    const preset = providerOptions.find((item) => item.id === providerId);
    if (!preset) return;
    setForm((current) => ({
      ...current,
      provider: preset.id,
      baseUrl: preset.baseUrl,
      visionModel: preset.visionModel,
      audioModel: preset.audioModel,
    }));
    setDirty(true);
    setStatus(null);
    setFormError(null);
  };

  const persist = async (): Promise<boolean> => {
    setBusy("saving");
    setFormError(null);
    const ok = await save({ ...form, apiKey: apiKey.trim() || undefined });
    setBusy(null);
    if (ok) {
      setApiKey("");
      setDirty(false);
    }
    return ok;
  };

  const handleTest = async () => {
    if (busy) return;
    setStatus(null);
    setFormError(null);
    if (dirty) {
      setBusy("saving");
      const ok = await save({ ...form, apiKey: apiKey.trim() || undefined });
      if (!ok) {
        setBusy(null);
        return;
      }
      setApiKey("");
      setDirty(false);
    }
    setBusy("testing");
    try {
      const result = await testConnection();
      setStatus({
        tone: "ok",
        text: `连接成功 · ${result.model} · ${result.latencyMs} ms`,
      });
    } catch (error) {
      setStatus({ tone: "error", text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy(null);
    }
  };

  const handleClearKey = async () => {
    if (busy) return;
    setBusy("clearing");
    const ok = await clearKey(form.provider);
    setBusy(null);
    if (ok) setStatus(null);
  };

  const handleDownloadBuiltin = async () => {
    if (builtinBusy) return;
    setBuiltinBusy("download");
    setBuiltinError(null);
    setBuiltinProgress(null);
    try {
      setBuiltinStatus(await api.downloadBuiltinModels());
    } catch (error) {
      setBuiltinError(error instanceof Error ? error.message : String(error));
    } finally {
      setBuiltinBusy(null);
      setBuiltinProgress(null);
    }
  };

  const handleLoadBuiltin = async () => {
    if (builtinBusy) return;
    setBuiltinBusy("load");
    setBuiltinError(null);
    try {
      setBuiltinStatus(await api.loadBuiltinModels());
      await loadAiSettings();
      const latest = useAppStore.getState().aiSettings;
      if (latest) setForm(fromSettings(latest));
      setDirty(false);
      setApiKey("");
      setStatus({ tone: "ok", text: "内置本地模型已加载，并已设为当前 AI 引擎。" });
    } catch (error) {
      setBuiltinError(error instanceof Error ? error.message : String(error));
    } finally {
      setBuiltinBusy(null);
    }
  };

  const handleUseBuiltin = async () => {
    if (builtinBusy || busy) return;
    setBuiltinBusy("use");
    setBuiltinError(null);
    setFormError(null);
    setStatus(null);
    try {
      const nextForm: AiForm = {
        ...form,
        mode: "local",
        provider: "foundry-local",
        baseUrl: "builtin://foundry-local",
        visionModel: "qwen3.5-4b",
        audioModel: "whisper-base",
      };
      const ok = await save({
        ...nextForm,
        apiKey: apiKey.trim() || undefined,
      });
      if (ok) {
        setForm(nextForm);
        setDirty(false);
        setApiKey("");
        setStatus({ tone: "ok", text: "已切换到已加载的内置本地模型。" });
      }
    } catch (error) {
      setBuiltinError(error instanceof Error ? error.message : String(error));
    } finally {
      setBuiltinBusy(null);
    }
  };

  const handleUnloadBuiltin = async () => {
    if (builtinBusy) return;
    setBuiltinBusy("unload");
    setBuiltinError(null);
    try {
      await api.unloadBuiltinModels();
      setBuiltinStatus(await api.getBuiltinModelStatus());
    } catch (error) {
      setBuiltinError(error instanceof Error ? error.message : String(error));
    } finally {
      setBuiltinBusy(null);
    }
  };

  const requestClose = () => {
    if (dirty && !busy) {
      setDiscardOpen(true);
      return;
    }
    close();
  };

  const builtinAllCached = Boolean(
    builtinStatus?.vision.cached && builtinStatus?.audio.cached,
  );
  const builtinActive = Boolean(builtinStatus?.active);
  const builtinInUse =
    builtinActive && form.mode === "local" && form.provider === "foundry-local";
  const builtinTotalMb =
    (builtinStatus?.vision.sizeMb ?? 0) + (builtinStatus?.audio.sizeMb ?? 0);

  return (
    <>
      <DialogShell
        open={open}
        onOpenChange={(next) => {
          if (!next) requestClose();
        }}
        title="AI 服务"
        description="配置一次，即可在素材详情和批量 AI 整理中使用。API Key 只保存在系统钥匙串，不写入工作区。"
        size="lg"
        footer={
          <>
            <button type="button" className="button button-secondary" onClick={requestClose} disabled={Boolean(busy)}>
              取消
            </button>
            <button
              type="button"
              className="button button-secondary"
              onClick={() => void handleTest()}
              disabled={Boolean(busy) || Boolean(builtinBusy)}
            >
              {busy === "testing" ? <LoaderCircle className="spin" size={15} aria-hidden="true" /> : <Sparkles size={15} aria-hidden="true" />}
              {dirty ? "保存并测试" : "测试连接"}
            </button>
            <button
              type="button"
              className="button button-primary"
              onClick={() => void persist()}
              disabled={Boolean(busy) || Boolean(builtinBusy)}
            >
              {busy === "saving" ? "正在保存…" : "保存设置"}
            </button>
          </>
        }
      >
        <div className="ai-settings-form form-stack">
          <div className="ai-mode-switch" data-glass-host="" role="radiogroup" aria-label="AI 运行方式">
            <GlassLens value={form.mode} />
            {(["local", "cloud"] as const).map((mode) => {
              const selected = form.mode === mode;
              const Icon = mode === "local" ? HardDrive : Cloud;
              return (
                <button
                  type="button"
                  key={mode}
                  role="radio"
                  aria-checked={selected}
                  className={`ai-mode-card${selected ? " is-selected" : ""}`}
                  onClick={() => selectMode(mode)}
                >
                  <span className="ai-mode-icon" aria-hidden="true"><Icon size={19} /></span>
                  <span>
                    <strong>{mode === "local" ? "本地 AI" : "云端 AI"}</strong>
                    <small>{mode === "local" ? "模型和数据留在本机，可离线使用。" : "使用 API Key 连接提供方，上传分析所需的帧或音频。"}</small>
                  </span>
                  {selected && <span data-glass-highlight="" aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          {form.mode === "local" ? (
            <div className="builtin-model-card" aria-labelledby="builtin-model-heading">
              <div className="builtin-model-heading">
                <span className="ai-mode-icon" aria-hidden="true"><Sparkles size={19} /></span>
                <div>
                  <strong id="builtin-model-heading">内置本地模型</strong>
                  <p>{`无需填写 API Key 或地址。推荐模型套件约 ${builtinTotalMb > 0 ? (builtinTotalMb / 1024).toFixed(1) : "3.3"} GB，使用 CPU 稳定推理，避免显卡驱动差异导致崩溃。`}</p>
                </div>
                {builtinActive ? (
                  <span className="builtin-active-badge">
                    <Check size={12} aria-hidden="true" />
                    {builtinInUse ? "正在使用" : "已加载"}
                  </span>
                ) : null}
              </div>
              {builtinError ? <p className="inline-error" role="alert">{builtinError}</p> : null}
              {!builtinStatus && !builtinError ? (
                <p className="builtin-model-loading"><LoaderCircle className="spin" size={15} aria-hidden="true" />正在检测本地模型引擎…</p>
              ) : null}
              {builtinStatus && !builtinStatus.engineAvailable ? (
                <p className="builtin-model-loading">{builtinStatus.message ?? "内置模型引擎当前不可用。"}</p>
              ) : null}
              {builtinStatus?.engineAvailable ? (
                <>
                  <div className="builtin-model-list">
                    <div>
                      <span className="builtin-model-role">视觉 / 视频</span>
                      <strong>Qwen3.5 4B</strong>
                      <small>{builtinStatus.vision.sizeMb ? `${Math.round(builtinStatus.vision.sizeMb / 1024 * 10) / 10} GB` : "约 3.1 GB"} · {builtinStatus.vision.cached ? "已下载" : "未下载"}</small>
                    </div>
                    <div>
                      <span className="builtin-model-role">音频转写</span>
                      <strong>Whisper Base</strong>
                      <small>{builtinStatus.audio.sizeMb ? `${Math.round(builtinStatus.audio.sizeMb)} MB` : "约 205 MB"} · {builtinStatus.audio.cached ? "已下载" : "未下载"}</small>
                    </div>
                  </div>
                  {builtinStatus.providers.length > 0 ? (
                    <p className="builtin-provider-note">已注册加速后端：{builtinStatus.providers.join("、")}</p>
                  ) : null}
                  {builtinBusy === "download" ? (
                    <div className="builtin-progress" role="status">
                      <div>
                        <span>{builtinProgress?.model === "whisper-base" ? "正在下载 Whisper Base…" : "正在下载 Qwen3.5 4B…"}</span>
                        <span>{Math.round(builtinProgress?.percent ?? 0)}%</span>
                      </div>
                      <div className="ai-progress-track" role="progressbar" aria-label="模型下载进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(builtinProgress?.percent ?? 0)}>
                        <span style={{ width: `${builtinProgress?.percent ?? 0}%` }} />
                      </div>
                    </div>
                  ) : builtinBusy === "load" ? (
                    <p className="builtin-model-loading"><LoaderCircle className="spin" size={15} aria-hidden="true" />正在加载模型到本机内存…加载完成后会自动设为当前 AI 引擎。</p>
                  ) : (
                    <div className="builtin-model-actions">
                      {builtinActive ? (
                        <>
                          {!builtinInUse ? (
                            <button
                              type="button"
                              className="button button-primary button-compact"
                              onClick={() => void handleUseBuiltin()}
                              disabled={Boolean(builtinBusy) || Boolean(busy)}
                            >
                              <Check size={14} aria-hidden="true" />
                              {builtinBusy === "use" ? "正在启用…" : "使用已加载的内置模型"}
                            </button>
                          ) : null}
                          <button type="button" className="button button-secondary button-compact" onClick={() => void handleUnloadBuiltin()} disabled={Boolean(builtinBusy) || Boolean(busy)}>
                            {builtinBusy === "unload" ? "正在卸载…" : "卸载模型"}
                          </button>
                        </>
                      ) : !builtinAllCached ? (
                        <button type="button" className="button button-primary" onClick={() => void handleDownloadBuiltin()} disabled={Boolean(builtinBusy)}>
                          <Sparkles size={15} aria-hidden="true" />
                          下载推荐模型
                        </button>
                      ) : (
                        <button type="button" className="button button-primary" onClick={() => void handleLoadBuiltin()} disabled={Boolean(builtinBusy)}>
                          <Sparkles size={15} aria-hidden="true" />
                          加载模型并开始使用
                        </button>
                      )}
                      {!builtinAllCached && !builtinActive ? <span className="field-hint">下载完成后，再点击一次“加载模型并用”。</span> : null}
                      {builtinAllCached && !builtinActive ? <span className="field-hint">模型已下载完成，可以一键加载。</span> : null}
                      {builtinActive && !builtinInUse ? <span className="field-hint">模型仍在内存中；点击“使用已加载的内置模型”即可切换。</span> : null}
                    </div>
                  )}
                </>
              ) : null}
            </div>
          ) : null}

          <div className="ai-form-grid">
            <div className="field-group">
              <label className="field-label" id="ai-provider-label">提供方</label>
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button
                    type="button"
                    className="select-menu-trigger"
                    aria-labelledby="ai-provider-label ai-provider-value"
                  >
                    <span id="ai-provider-value" className="select-menu-value">{provider?.label ?? "请选择提供方"}</span>
                    <ChevronDown size={15} aria-hidden="true" />
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content className="menu-content tag-group-select-menu" align="start" sideOffset={5}>
                    <DropdownMenu.RadioGroup value={form.provider} onValueChange={selectProvider}>
                      {providerOptions.map((item) => (
                        <DropdownMenu.RadioItem key={`${item.mode}-${item.id}`} value={item.id} className="menu-item select-menu-item">
                          <span>{item.label}</span>
                          <DropdownMenu.ItemIndicator>
                            <Check size={14} aria-hidden="true" />
                          </DropdownMenu.ItemIndicator>
                        </DropdownMenu.RadioItem>
                      ))}
                    </DropdownMenu.RadioGroup>
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
              <p className="field-hint">
                {form.provider === "foundry-local"
                  ? "已启用内置模型加载器；加载成功后会自动填写引擎地址和模型。"
                  : form.mode === "local"
                    ? "需要在本机运行 Ollama、LM Studio 或兼容的 OpenAI 服务。不会向云端发送任何数据。"
                    : "云端请求由 MVO 后端直接发送；密钥不会出现在界面、日志或工作区文件中。"}
              </p>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="ai-base-url">Base URL</label>
              <input
                id="ai-base-url"
                className="text-input"
                value={form.baseUrl}
                onChange={(event) => update("baseUrl", event.target.value)}
                placeholder={form.mode === "local" ? "http://127.0.0.1:11434/v1" : "https://api.example.com/v1"}
                spellCheck={false}
                autoComplete="off"
              />
              <p className="field-hint">可修改；云端地址必须使用 HTTPS。自定义提供方可以填写任意 OpenAI 兼容端点。</p>
            </div>
          </div>

          <div className="ai-form-grid">
            <div className="field-group">
              <label className="field-label" htmlFor="ai-vision-model">视觉模型</label>
              <input
                id="ai-vision-model"
                className="text-input"
                value={form.visionModel}
                onChange={(event) => update("visionModel", event.target.value)}
                placeholder={form.mode === "local" ? "qwen3-vl:4b" : "例如 gemini-2.5-flash"}
                spellCheck={false}
                autoComplete="off"
              />
              <p className="field-hint">用于视频关键帧和照片的描述、标签。</p>
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="ai-audio-model">音频模型</label>
              <input
                id="ai-audio-model"
                className="text-input"
                value={form.audioModel}
                onChange={(event) => update("audioModel", event.target.value)}
                placeholder="支持音频输入的模型，可留空"
                spellCheck={false}
                autoComplete="off"
              />
              <p className="field-hint">用于完整录音分析；模型或提供方不支持音频时会明确提示。</p>
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="ai-api-key">API Key</label>
            <div className="ai-key-row">
              <KeyRound size={16} aria-hidden="true" />
              <input
                id="ai-api-key"
                className="text-input"
                type="password"
                value={apiKey}
                onChange={(event) => {
                  setApiKey(event.target.value);
                  setDirty(true);
                  setStatus(null);
                }}
                placeholder={keyStored ? "已保存；留空则保持不变" : "粘贴 API Key（本地服务通常无需填写）"}
                autoComplete="new-password"
                spellCheck={false}
              />
            </div>
            <div className="ai-key-help">
              <p className="field-hint">{keyStored ? "已保存在系统钥匙串中。出于安全考虑不会回显。" : "API Key 不会保存在工作区数据库中。"}</p>
              {keyStored ? (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => void handleClearKey()}
                  disabled={Boolean(busy)}
                >
                  {busy === "clearing" ? "正在清除…" : "清除已保存的 Key"}
                </button>
              ) : null}
            </div>
          </div>

          <div className="ai-option-row">
            <div className="field-group">
              <span className="field-label" id="ai-output-language-label">描述与标签语言</span>
              <div className="segmented ai-segmented" data-glass-host="" role="radiogroup" aria-labelledby="ai-output-language-label">
                <GlassLens value={form.outputLanguage} />
                {(["zh-CN", "en-US"] as const).map((language) => (
                  <button
                    key={language}
                    type="button"
                    role="radio"
                    aria-checked={form.outputLanguage === language}
                    className={form.outputLanguage === language ? "is-selected" : ""}
                    onClick={() => update("outputLanguage", language)}
                  >
                    {form.outputLanguage === language && <span data-glass-highlight="" aria-hidden="true" />}
                    {language === "zh-CN" ? "简体中文" : "English"}
                  </button>
                ))}
              </div>
            </div>
            <label className="ai-check-row">
              <input
                type="checkbox"
                checked={form.skipDescribed}
                onChange={(event) => update("skipDescribed", event.target.checked)}
              />
              <span>
                <strong>批量时跳过已有描述的素材</strong>
                <small>避免重复消耗 token；仍可在单条结果中手动覆盖已有描述。</small>
              </span>
            </label>
          </div>

          {formError ? <p className="inline-error" role="alert">{formError}</p> : null}
          {status ? (
            <p className={`ai-test-status ai-test-${status.tone}`} role="status">
              {status.tone === "ok" ? <Check size={15} aria-hidden="true" /> : null}
              {status.text}
            </p>
          ) : null}
          <p className="ai-privacy-note">本地模式只在本机处理。云端模式只会在你确认后发送压缩帧、缩放照片或压缩音频以及必要元数据，不会发送原始视频。</p>
        </div>
      </DialogShell>
      <ConfirmDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title="放弃未保存的 AI 设置？"
        description="当前表单有新修改尚未保存。丢弃后这些修改将无法恢复。"
        confirmLabel="丢弃修改"
        onConfirm={() => {
          setDiscardOpen(false);
          close();
        }}
      />
    </>
  );
}
