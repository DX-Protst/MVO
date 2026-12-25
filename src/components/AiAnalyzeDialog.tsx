import {
  AlertTriangle,
  Check,
  CircleAlert,
  LoaderCircle,
  RefreshCw,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { api } from "../lib/api";
import { formatDuration, getErrorMessage, mediaTypeLabel } from "../lib/format";
import { useAppStore } from "../store";
import type { AiAnalysisResult, AiTagSuggestion, Asset } from "../types";
import { MediaKindIcon } from "./MediaKind";
import { ConfirmDialog, DialogShell } from "./Primitives";

type Phase = "configure" | "running" | "review";

interface Progress {
  done: number;
  total: number;
  currentId: string | null;
}

interface RunError {
  assetId: string;
  name: string;
  message: string;
}

interface Decision {
  description: string;
  applyDescription: boolean;
  selectedTags: Set<string>;
}

function tagKey(tag: AiTagSuggestion): string {
  return `${tag.groupName}\u0001${tag.name}`;
}

function initialDecision(result: AiAnalysisResult, asset: Asset | undefined): Decision {
  return {
    description: result.description,
    applyDescription: !(asset?.description.trim()),
    selectedTags: new Set(result.tags.map(tagKey)),
  };
}

function clampDescription(value: string): string {
  return Array.from(value).slice(0, 100).join("");
}

function groupedTags(tags: AiTagSuggestion[]): { name: string; tags: AiTagSuggestion[] }[] {
  const groups = new Map<string, AiTagSuggestion[]>();
  for (const tag of tags) {
    const name = tag.groupName || "未分组";
    const list = groups.get(name) ?? [];
    list.push(tag);
    groups.set(name, list);
  }
  return [...groups.entries()].map(([name, list]) => ({ name, tags: list }));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : getErrorMessage(error);
}

export function AiAnalyzeDialog() {
  const open = useAppStore((state) => state.aiDialogOpen);
  const close = useAppStore((state) => state.closeAiDialog);
  const snapshot = useAppStore((state) => state.snapshot);
  const selectedIds = useAppStore((state) => state.selectedIds);
  const aiSettings = useAppStore((state) => state.aiSettings);
  const openAiSettings = useAppStore((state) => state.openAiSettings);
  const applyAiResults = useAppStore((state) => state.applyAiResults);

  const [phase, setPhase] = useState<Phase>("configure");
  const [runIds, setRunIds] = useState<string[]>([]);
  const [progress, setProgress] = useState<Progress>({ done: 0, total: 0, currentId: null });
  const [results, setResults] = useState<AiAnalysisResult[]>([]);
  const [errors, setErrors] = useState<RunError[]>([]);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [wasCanceled, setWasCanceled] = useState(false);
  const [applying, setApplying] = useState(false);
  const [stopConfirmOpen, setStopConfirmOpen] = useState(false);
  const cancelRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setPhase("configure");
    setRunIds([]);
    setProgress({ done: 0, total: 0, currentId: null });
    setResults([]);
    setErrors([]);
    setDecisions({});
    setWasCanceled(false);
    setApplying(false);
    setStopConfirmOpen(false);
    cancelRef.current = false;
  }, [open]);

  const selectedAssets = useMemo(
    () => snapshot?.assets.filter((asset) => selectedIds.includes(asset.id)) ?? [],
    [snapshot, selectedIds],
  );
  const readySelected = useMemo(
    () => selectedAssets.filter((asset) => asset.status === "ready"),
    [selectedAssets],
  );
  const skippedDescribed = aiSettings?.skipDescribed
    ? readySelected.filter((asset) => asset.description.trim()).length
    : 0;
  const candidates = useMemo(() => {
    const skip = Boolean(aiSettings?.skipDescribed);
    return readySelected.filter((asset) => !skip || !asset.description.trim());
  }, [readySelected, aiSettings?.skipDescribed]);
  const canConfigure = Boolean(
    aiSettings &&
      aiSettings.baseUrl.trim() &&
      (aiSettings.visionModel.trim() || aiSettings.audioModel.trim()) &&
      !(
        aiSettings.mode === "cloud" &&
        aiSettings.provider !== "custom" &&
        !aiSettings.apiKeyStored
      ),
  );
  const needsKey = Boolean(
    aiSettings &&
      aiSettings.mode === "cloud" &&
      aiSettings.provider !== "custom" &&
      !aiSettings.apiKeyStored,
  );
  const resultsById = useMemo(
    () => new Map(results.map((result) => [result.assetId, result])),
    [results],
  );
  const assetsById = useMemo(
    () => new Map((snapshot?.assets ?? []).map((asset) => [asset.id, asset])),
    [snapshot],
  );
  const errorIds = useMemo(() => new Set(errors.map((error) => error.assetId)), [errors]);
  const successfulCount = results.length;
  const decisionItems = useMemo(() => {
    const items = [];
    for (const result of results) {
      const decision = decisions[result.assetId];
      if (!decision) continue;
      const tags = result.tags
        .filter((tag) => decision.selectedTags.has(tagKey(tag)))
        .map((tag) => ({ name: tag.name, groupName: tag.groupName }));
      const description = decision.applyDescription ? decision.description.trim() : null;
      if (!tags.length && description === null) continue;
      items.push({ assetId: result.assetId, description, tags });
    }
    return items;
  }, [results, decisions]);

  const startAnalysis = async (ids: string[], retry: boolean) => {
    if (ids.length === 0 || !snapshot) return;
    cancelRef.current = false;
    setWasCanceled(false);
    setPhase("running");
    setRunIds(ids);
    setProgress({ done: 0, total: ids.length, currentId: ids[0] ?? null });
    if (retry) {
      setErrors((current) => current.filter((error) => !ids.includes(error.assetId)));
    } else {
      setResults([]);
      setErrors([]);
      setDecisions({});
    }
    const knownAssets = new Map(snapshot.assets.map((asset) => [asset.id, asset]));
    const completed: AiAnalysisResult[] = [];
    for (let index = 0; index < ids.length; index += 1) {
      const assetId = ids[index];
      if (cancelRef.current) {
        setWasCanceled(true);
        break;
      }
      setProgress({ done: index, total: ids.length, currentId: assetId });
      try {
        const result = await api.analyzeAiAsset(assetId);
        completed.push(result);
        setResults((current) => [...current.filter((item) => item.assetId !== assetId), result]);
        setDecisions((current) => ({
          ...current,
          [assetId]: initialDecision(result, knownAssets.get(assetId)),
        }));
      } catch (error) {
        setErrors((current) => [
          ...current.filter((item) => item.assetId !== assetId),
          { assetId, name: knownAssets.get(assetId)?.name ?? assetId, message: errorMessage(error) },
        ]);
      }
      setProgress({ done: index + 1, total: ids.length, currentId: null });
    }
    setPhase("review");
  };

  const requestCancel = () => {
    cancelRef.current = true;
  };

  const updateDecision = (assetId: string, update: (current: Decision) => Decision) => {
    setDecisions((current) => {
      const decision = current[assetId];
      if (!decision) return current;
      return { ...current, [assetId]: update(decision) };
    });
  };

  const applyResults = async () => {
    if (applying || decisionItems.length === 0) return;
    setApplying(true);
    const ok = await applyAiResults(decisionItems);
    setApplying(false);
    if (ok) close();
  };

  const failedIds = errors.map((error) => error.assetId);
  const progressPercent = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
  const onOpenChange = (next: boolean) => {
    if (next) return;
    if (phase === "running") {
      setStopConfirmOpen(true);
      return;
    }
    close();
  };

  const description =
    phase === "configure"
      ? "选择一次素材，一次生成描述和分组标签。先预览，确认后才会写入工作区。"
      : phase === "running"
        ? "正在逐项分析，完成的素材会立即出现在结果中。关闭会停止后续分析。"
        : "请核对描述和标签。未勾选的内容不会写入；已有标签不会被删除。";

  const footer =
    phase === "configure" ? (
      <>
        <button type="button" className="button button-secondary" onClick={close}>取消</button>
        {!canConfigure ? (
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              close();
              openAiSettings();
            }}
          >
            <Sparkles size={15} aria-hidden="true" />
            配置 AI 服务
          </button>
        ) : candidates.length === 0 ? (
          <button type="button" className="button button-primary" disabled>
            <Sparkles size={15} aria-hidden="true" />
            没有待分析素材
          </button>
        ) : (
          <button
            type="button"
            className="button button-primary"
            onClick={() => void startAnalysis(candidates.map((asset) => asset.id), false)}
          >
            <Sparkles size={15} aria-hidden="true" />
            {`开始分析 ${candidates.length} 项`}
          </button>
        )}
      </>
    ) : phase === "running" ? (
      <>
        <button
          type="button"
          className="button button-secondary"
          onClick={requestCancel}
          disabled={cancelRef.current}
        >
          {cancelRef.current ? "正在停止…" : "取消分析"}
        </button>
        <button type="button" className="button button-primary" disabled>
          <LoaderCircle className="spin" size={15} aria-hidden="true" />
          正在分析
        </button>
      </>
    ) : (
      <>
        <button type="button" className="button button-secondary" onClick={close}>关闭</button>
        <button
          type="button"
          className="button button-primary"
          onClick={() => void applyResults()}
          disabled={applying || decisionItems.length === 0}
        >
          {applying ? "正在应用…" : `应用选中的 ${decisionItems.length} 项`}
        </button>
      </>
    );

  return (
    <>
      <DialogShell
        open={open}
        onOpenChange={onOpenChange}
        title="AI 整理"
        description={description}
        size="lg"
        footer={footer}
      >
        {phase === "configure" ? (
          <div className="ai-analyze-configure form-stack">
            <div className="ai-selection-summary">
              <div className="ai-selection-heading">
                <span className="ai-selection-icon" aria-hidden="true"><Sparkles size={17} /></span>
                <div>
                  <strong>{`已选择 ${selectedAssets.length} 项素材`}</strong>
                  <span>为所选素材生成描述和标签建议</span>
                </div>
              </div>
              <div className="ai-count-chips">
                {(["video", "photo", "audio"] as const).map((type) => {
                  const count = candidates.filter((asset) => asset.mediaType === type).length;
                  return count > 0 ? (
                    <span key={type} className="ai-count-chip">
                      <MediaKindIcon mediaType={type} />
                      {mediaTypeLabel(type)} {count}
                    </span>
                  ) : null;
                })}
              </div>
              {skippedDescribed > 0 ? (
                <p className="ai-skip-note">
                  {`其中 ${skippedDescribed} 项已有描述，已按 AI 设置跳过。可在 AI 服务中关闭“跳过已有描述”。`}
                </p>
              ) : null}
              {selectedAssets.length > readySelected.length ? (
                <p className="ai-skip-note">
                  {`${selectedAssets.length - readySelected.length} 项尚不可用，不会发送给 AI。`}
                </p>
              ) : null}
            </div>

            {!aiSettings ? (
              <p className="ai-config-warning">正在读取 AI 设置…</p>
            ) : !canConfigure ? (
              <div className="ai-config-warning" role="status">
                <AlertTriangle size={16} aria-hidden="true" />
                <span>
                  {needsKey
                    ? "尚未保存 API Key。请先在 AI 服务中填写密钥并测试连接。"
                    : "AI 服务尚未配置完整。请填写 Base URL 和模型。"}
                </span>
              </div>
            ) : (
              <div className="ai-engine-card">
                <div className="ai-engine-icon" aria-hidden="true">
                  {aiSettings.mode === "local" ? <Sparkles size={18} /> : <Sparkles size={18} />}
                </div>
                <div>
                  <strong>
                    {`${aiSettings.mode === "local" ? "本地 AI" : "云端 AI"} · ${aiSettings.provider}`}
                  </strong>
                  <span>
                    {aiSettings.visionModel || "未设置视觉模型"}
                    {aiSettings.audioModel ? ` · ${aiSettings.audioModel}` : ""}
                  </span>
                </div>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    close();
                    openAiSettings();
                  }}
                >
                  更改
                </button>
              </div>
            )}

            {candidates.length === 0 && selectedAssets.length > 0 ? (
              <div className="ai-config-warning" role="status">
                <CircleAlert size={16} aria-hidden="true" />
                <span>
                  所选素材没有需要分析的项目。可在 AI 服务中关闭“跳过已有描述”，或先清空已有描述。
                </span>
              </div>
            ) : null}

            <div className="ai-consent-note">
              <strong>数据如何发送</strong>
              <p>
                {aiSettings?.mode === "cloud"
                  ? "开始后，MVO 会把视频关键帧、缩放后的照片或压缩后的完整音频以及必要元数据发送给上面的云端提供方。原视频不会上传。"
                  : "开始后，MVO 在本机用 FFmpeg 提取画面并调用本地模型。不会向任何云端服务发送媒体或文字。"}
              </p>
              <p>每个视频默认取 4 张等间隔画面，与标签建议共用同一批帧和同一次模型请求；描述最多 100 字。</p>
            </div>
          </div>
        ) : phase === "running" ? (
          <div className="ai-run-panel">
            <div className="ai-progress-head">
              <div>
                <strong>{wasCanceled ? "正在停止分析…" : "正在分析素材"}</strong>
                <span>{`${progress.done} / ${progress.total} 项完成`}</span>
              </div>
              <span>{progressPercent}%</span>
            </div>
            <div
              className="ai-progress-track"
              role="progressbar"
              aria-label="AI 分析进度"
              aria-valuemin={0}
              aria-valuemax={progress.total}
              aria-valuenow={progress.done}
            >
              <span style={{ width: `${progressPercent}%` }} />
            </div>
            <ul className="ai-run-list" aria-live="polite">
              {runIds.map((id) => {
                const asset = assetsById.get(id);
                const current = progress.currentId === id;
                const done = resultsById.has(id);
                const failed = errorIds.has(id);
                return (
                  <li key={id} className={current ? "is-current" : done ? "is-done" : failed ? "is-failed" : ""}>
                    <span className="ai-run-icon" aria-hidden="true">
                      {current ? <LoaderCircle className="spin" size={15} /> : done ? <Check size={15} /> : failed ? <XCircle size={15} /> : null}
                    </span>
                    <span className="ai-run-name">{asset?.name ?? id}</span>
                    <span className="ai-run-state">
                      {current ? "正在分析" : done ? "已完成" : failed ? "失败" : "等待中"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <div className="ai-review">
            {errors.length > 0 ? (
              <div className="ai-error-panel" role="alert">
                <div className="ai-error-heading">
                  <strong>{`${errors.length} 项失败`}</strong>
                  <span>其他成功项仍可审核并应用。</span>
                </div>
                <ul>
                  {errors.map((error) => (
                    <li key={error.assetId}>
                      <span>{error.name}</span>
                      <span>{error.message}</span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="button button-secondary button-compact"
                  onClick={() => void startAnalysis(failedIds, true)}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  重试失败项
                </button>
              </div>
            ) : null}
            {wasCanceled ? (
              <p className="ai-cancel-note">分析已取消，仅显示已经完成的结果。</p>
            ) : null}
            {results.length === 0 && errors.length === 0 ? (
              <p className="ai-config-warning">分析没有返回结果。</p>
            ) : null}
            {results.map((result) => {
              const asset = assetsById.get(result.assetId);
              const decision = decisions[result.assetId] ?? initialDecision(result, asset);
              return (
                <ReviewResultCard
                  key={result.assetId}
                  result={result}
                  asset={asset}
                  decision={decision}
                  onChange={(update) => updateDecision(result.assetId, update)}
                />
              );
            })}
            {successfulCount > 0 && decisionItems.length === 0 ? (
              <p className="ai-cancel-note">至少保留一项描述或标签，才能应用结果。</p>
            ) : null}
          </div>
        )}
      </DialogShell>
      <ConfirmDialog
        open={stopConfirmOpen}
        onOpenChange={setStopConfirmOpen}
        title="停止分析并关闭？"
        description="当前请求返回后就会停止。已完成的结果不会保存到工作区，需要时需重新分析。"
        confirmLabel="停止并关闭"
        onConfirm={() => {
          cancelRef.current = true;
          setStopConfirmOpen(false);
          close();
        }}
      />
    </>
  );
}

function ReviewResultCard({
  result,
  asset,
  decision,
  onChange,
}: {
  result: AiAnalysisResult;
  asset: Asset | undefined;
  decision: Decision;
  onChange: (update: (current: Decision) => Decision) => void;
}) {
  const groups = groupedTags(result.tags);
  const count = Array.from(decision.description).length;
  const assetHasDescription = Boolean(asset?.description.trim());
  return (
    <article className="ai-result-card">
      <header className="ai-result-heading">
        <div className="ai-result-title">
          <MediaKindIcon mediaType={result.mediaType} size={15} />
          <strong>{asset?.name ?? result.assetId}</strong>
        </div>
        <label className="ai-description-apply">
          <input
            type="checkbox"
            checked={decision.applyDescription}
            onChange={(event) => {
              const checked = event.target.checked;
              onChange((current) => ({ ...current, applyDescription: checked }));
            }}
          />
          <span>{assetHasDescription ? "替换已有描述" : "采用生成描述"}</span>
        </label>
      </header>
      {result.frames.length > 0 ? (
        <div className="ai-frame-strip" aria-label="AI 分析的画面">
          {result.frames.map((frame, index) => (
            <figure key={`${frame.timestampMs}-${index}`}>
              <img src={frame.dataUrl} alt={`从素材截取的第 ${index + 1} 帧`} />
              <figcaption>{formatDuration(frame.timestampMs)}</figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <div className="ai-audio-strip">
          <MediaKindIcon mediaType="audio" size={18} />
          <span>{`完整录音 · ${formatDuration(asset?.durationMs ?? null)}`}</span>
        </div>
      )}
      <div className="field-group">
        <label className="field-label" htmlFor={`ai-description-${result.assetId}`}>描述</label>
        <textarea
          id={`ai-description-${result.assetId}`}
          className="description-input"
          value={decision.description}
          onChange={(event) => {
            const description = clampDescription(event.target.value);
            onChange((current) => ({ ...current, description, applyDescription: true }));
          }}
          rows={3}
        />
        <p className={`ai-result-desc-meta${count > 100 ? " is-over" : ""}`}>
          <span>{`${count}/100 字`}</span>
          {result.descriptionTruncated ? <span> · 模型原文超过 100 字，已自动截短</span> : null}
          {assetHasDescription && decision.applyDescription ? <span> · 应用后替换已有描述</span> : null}
        </p>
      </div>
      <div className="ai-suggestions">
        <div className="ai-suggestions-heading">
          <strong>建议标签</strong>
          <span>{`${decision.selectedTags.size} / ${result.tags.length} 已选`}</span>
        </div>
        {groups.length === 0 ? (
          <p className="field-hint">这次没有建议标签。</p>
        ) : (
          groups.map((group) => {
            const newGroup = group.tags.some((tag) => tag.isNew && !tag.existingGroupId && tag.groupName);
            return (
              <div className="ai-suggestion-group" key={group.name}>
                <div className="ai-suggestion-group-name">
                  <span data-no-translate={group.tags.some(tag => tag.groupName) ? "" : undefined}>{group.name}</span>
                  {newGroup ? <em>新建标签组</em> : null}
                </div>
                <div className="ai-suggestion-tags" role="group" aria-label={`${group.name} 建议标签`}>
                  {group.tags.map((tag) => {
                    const key = tagKey(tag);
                    const selected = decision.selectedTags.has(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        className={`ai-tag-choice${selected ? " is-selected" : ""}`}
                        aria-pressed={selected}
                        onClick={() => onChange((current) => {
                          const next = new Set(current.selectedTags);
                          if (next.has(key)) next.delete(key);
                          else next.add(key);
                          return { ...current, selectedTags: next };
                        })}
                      >
                        <span className="ai-tag-check" aria-hidden="true">
                          {selected ? <Check size={12} /> : null}
                        </span>
                        <span>{tag.name}</span>
                        {tag.isNew ? <em>新标签</em> : <em className="is-existing">已有</em>}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </article>
  );
}
