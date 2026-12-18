use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

use base64::Engine as _;
use foundry_local_sdk::{
    AudioSession, Catalog, CatalogType, ChatCompletionRequestMessage,
    ChatCompletionRequestSystemMessage, ChatCompletionRequestUserMessage, ChatResponseFormat,
    FoundryLocalConfig, FoundryLocalManager, Item, Model,
};
use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};

use crate::ai::{ImageInput, MediaInput};

pub const VISION_ALIAS: &str = "qwen3.5-4b";
pub const AUDIO_ALIAS: &str = "whisper-base";

struct RuntimeState {
    manager: Arc<FoundryLocalManager>,
    vision: Option<Arc<Model>>,
    audio: Option<Arc<Model>>,
}

static RUNTIME: OnceLock<Mutex<Option<RuntimeState>>> = OnceLock::new();

fn runtime() -> &'static Mutex<Option<RuntimeState>> {
    RUNTIME.get_or_init(|| Mutex::new(None))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuiltinModelInfo {
    pub alias: String,
    pub role: String,
    pub size_mb: Option<u64>,
    pub cached: bool,
    pub loaded: bool,
    pub input_modalities: String,
    pub task: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuiltinModelStatus {
    pub engine_available: bool,
    pub message: Option<String>,
    pub vision: BuiltinModelInfo,
    pub audio: BuiltinModelInfo,
    pub providers: Vec<String>,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuiltinModelProgress {
    pub model: String,
    pub phase: String,
    pub percent: f64,
}

fn find_runtime_dir_in(root: &Path) -> Option<PathBuf> {
    if root.join("foundry_local.dll").is_file() {
        return Some(root.to_path_buf());
    }
    if !root.is_dir() {
        return None;
    }
    for entry in walkdir::WalkDir::new(root)
        .max_depth(7)
        .into_iter()
        .filter_map(Result::ok)
    {
        if entry.file_name() == "foundry_local.dll" {
            return entry.path().parent().map(|path| path.to_path_buf());
        }
    }
    None
}

fn locate_runtime_dir(app: &AppHandle) -> Option<PathBuf> {
    if let Ok(path) = std::env::var("FOUNDRY_LOCAL_LIB_DIR") {
        if let Some(found) = find_runtime_dir_in(Path::new(&path)) {
            return Some(found);
        }
    }
    if let Ok(resource_dir) = app.path().resource_dir() {
        if let Some(found) = find_runtime_dir_in(&resource_dir) {
            return Some(found);
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        for ancestor in cwd.ancestors().take(5) {
            for relative in [
                "src-tauri/resources/foundry-runtime",
                "resources/foundry-runtime",
                "src-tauri/target/debug/build/foundry-local-sdk",
                "target/debug/build/foundry-local-sdk",
            ] {
                if let Some(found) = find_runtime_dir_in(&ancestor.join(relative)) {
                    return Some(found);
                }
            }
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            if let Some(found) = find_runtime_dir_in(parent) {
                return Some(found);
            }
        }
    }
    None
}

fn ensure_manager(app: &AppHandle) -> Result<Arc<FoundryLocalManager>, String> {
    let mut guard = runtime()
        .lock()
        .map_err(|_| "本地模型引擎状态不可用。".to_string())?;
    if let Some(state) = guard.as_ref() {
        return Ok(Arc::clone(&state.manager));
    }
    let runtime_dir =
        locate_runtime_dir(app).ok_or_else(|| "未找到内置模型引擎，请重新安装 MVO。".to_string())?;
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("无法定位应用数据目录：{error}"))?
        .join("builtin-ai");
    std::fs::create_dir_all(&data_dir)
        .map_err(|error| format!("无法创建本地模型数据目录：{error}"))?;
    let config = FoundryLocalConfig::new("MVO")
        .library_path(runtime_dir.to_string_lossy().to_string())
        .app_data_dir(data_dir.to_string_lossy().to_string())
        .model_cache_dir(data_dir.join("models").to_string_lossy().to_string())
        .logs_dir(data_dir.join("logs").to_string_lossy().to_string());
    let manager = FoundryLocalManager::create(config)
        .map_err(|error| format!("无法启动内置模型引擎：{error}"))?;
    *guard = Some(RuntimeState {
        manager: Arc::clone(&manager),
        vision: None,
        audio: None,
    });
    Ok(manager)
}

fn fallback_info(alias: &str, role: &str) -> BuiltinModelInfo {
    BuiltinModelInfo {
        alias: alias.to_string(),
        role: role.to_string(),
        size_mb: None,
        cached: false,
        loaded: false,
        input_modalities: String::new(),
        task: String::new(),
    }
}

fn model_provider(model: &Model) -> String {
    model
        .info()
        .ok()
        .and_then(|info| info.runtime)
        .map(|runtime| runtime.execution_provider)
        .unwrap_or_default()
}

/// Qwen3.5-4B has separate CPU and WebGPU artifacts in the Foundry catalog.
/// The WebGPU artifact has been unstable through the WebGPU execution provider
/// (native crashes during the first multimodal request), so the built-in
/// one-click workflow intentionally selects the deterministic CPU artifact.
async fn recommended_builtin_variant(
    catalog: &Catalog,
    alias: &str,
) -> Result<Arc<Model>, String> {
    let group = catalog
        .get_model(alias)
        .await
        .map_err(|error| format!("找不到推荐模型 {alias}：{error}"))?;
    for variant in group.variants() {
        if model_provider(&variant).eq_ignore_ascii_case("CPUExecutionProvider") {
            return Ok(variant);
        }
    }
    Ok(group)
}

async fn status_for_manager(
    manager: &FoundryLocalManager,
    loaded_vision: bool,
    loaded_audio: bool,
) -> BuiltinModelStatus {
    let mut providers = Vec::new();
    if let Ok(eps) = manager.discover_eps() {
        for ep in eps {
            if ep.is_registered {
                providers.push(ep.name);
            }
        }
    }
    let mut message = None;
    let mut vision = fallback_info(VISION_ALIAS, "vision");
    let mut audio = fallback_info(AUDIO_ALIAS, "audio");
    match manager.get_catalog(CatalogType::Public) {
        Ok(catalog) => {
            for (alias, target, loaded) in [
                (VISION_ALIAS, &mut vision, loaded_vision),
                (AUDIO_ALIAS, &mut audio, loaded_audio),
            ] {
                match recommended_builtin_variant(&catalog, alias).await {
                    Ok(model) => {
                        target.loaded = loaded;
                        if let Ok(info) = model.info() {
                            target.size_mb = info.file_size_mb;
                            target.input_modalities = info.input_modalities.unwrap_or_default();
                            target.task = info.task.unwrap_or_default();
                        }
                        target.cached = model.is_cached().await.unwrap_or(false);
                    }
                    Err(error) => {
                        message = Some(format!("无法读取本地模型目录：{error}"));
                    }
                }
            }
        }
        Err(error) => message = Some(format!("无法读取本地模型目录：{error}")),
    }
    BuiltinModelStatus {
        engine_available: true,
        message,
        vision,
        audio,
        providers,
        active: loaded_vision && loaded_audio,
    }
}

#[tauri::command]
pub async fn get_builtin_model_status(app: AppHandle) -> Result<BuiltinModelStatus, String> {
    match ensure_manager(&app) {
        Ok(manager) => {
            let (vision, audio) = {
                let guard = runtime()
                    .lock()
                    .map_err(|_| "本地模型引擎状态不可用。".to_string())?;
                guard.as_ref().map_or((false, false), |state| {
                    (state.vision.is_some(), state.audio.is_some())
                })
            };
            Ok(status_for_manager(&manager, vision, audio).await)
        }
        Err(message) => {
            let mut unavailable = fallback_info(VISION_ALIAS, "vision");
            unavailable.size_mb = Some(3100);
            let mut audio = fallback_info(AUDIO_ALIAS, "audio");
            audio.size_mb = Some(205);
            Ok(BuiltinModelStatus {
                engine_available: false,
                message: Some(message),
                vision: unavailable,
                audio,
                providers: Vec::new(),
                active: false,
            })
        }
    }
}

#[tauri::command]
pub async fn download_builtin_models(app: AppHandle) -> Result<BuiltinModelStatus, String> {
    let manager = ensure_manager(&app)?;
    let catalog = manager
        .get_catalog(CatalogType::Public)
        .map_err(|error| format!("无法读取本地模型目录：{error}"))?;
    for (alias, role) in [(VISION_ALIAS, "vision"), (AUDIO_ALIAS, "audio")] {
        let model = recommended_builtin_variant(&catalog, alias).await?;
        if model.is_cached().await.unwrap_or(false) {
            continue;
        }
        let _ = app.emit(
            "builtin-model-progress",
            BuiltinModelProgress {
                model: alias.to_string(),
                phase: "prepare".to_string(),
                percent: 0.0,
            },
        );
        let app_for_progress = app.clone();
        let alias_for_progress = alias.to_string();
        model
            .download(Some(move |percent| {
                let _ = app_for_progress.emit(
                    "builtin-model-progress",
                    BuiltinModelProgress {
                        model: alias_for_progress.clone(),
                        phase: "download".to_string(),
                        percent,
                    },
                );
            }))
            .await
            .map_err(|error| format!("下载本地模型 {alias}（{role}）失败：{error}"))?;
        let _ = app.emit(
            "builtin-model-progress",
            BuiltinModelProgress {
                model: alias.to_string(),
                phase: "download".to_string(),
                percent: 100.0,
            },
        );
    }
    let (vision, audio) = {
        let guard = runtime()
            .lock()
            .map_err(|_| "本地模型引擎状态不可用。".to_string())?;
        guard.as_ref().map_or((false, false), |state| {
            (state.vision.is_some(), state.audio.is_some())
        })
    };
    Ok(status_for_manager(&manager, vision, audio).await)
}

#[tauri::command]
pub async fn load_builtin_models(app: AppHandle) -> Result<BuiltinModelStatus, String> {
    let manager = ensure_manager(&app)?;
    let catalog = manager
        .get_catalog(CatalogType::Public)
        .map_err(|error| format!("无法读取本地模型目录：{error}"))?;
    let vision = recommended_builtin_variant(&catalog, VISION_ALIAS).await?;
    let audio = recommended_builtin_variant(&catalog, AUDIO_ALIAS).await?;
    if !vision.is_cached().await.unwrap_or(false) || !audio.is_cached().await.unwrap_or(false) {
        return Err("推荐模型尚未下载完整，请先点击“下载推荐模型”。".to_string());
    }
    let _ = app.emit(
        "builtin-model-progress",
        BuiltinModelProgress {
            model: VISION_ALIAS.to_string(),
            phase: "load".to_string(),
            percent: 0.0,
        },
    );
    vision
        .load()
        .await
        .map_err(|error| format!("加载视觉模型失败：{error}"))?;
    audio
        .load()
        .await
        .map_err(|error| format!("加载音频转写模型失败：{error}"))?;
    {
        let mut guard = runtime()
            .lock()
            .map_err(|_| "本地模型引擎状态不可用。".to_string())?;
        let state = guard.as_mut().ok_or_else(|| "本地模型引擎未初始化。".to_string())?;
        state.vision = Some(Arc::clone(&vision));
        state.audio = Some(Arc::clone(&audio));
    }
    let _ = crate::ai::activate_builtin_preferences(app.clone());
    let _ = app.emit(
        "builtin-model-progress",
        BuiltinModelProgress {
            model: VISION_ALIAS.to_string(),
            phase: "load".to_string(),
            percent: 100.0,
        },
    );
    Ok(status_for_manager(&manager, true, true).await)
}

#[tauri::command]
pub async fn unload_builtin_models() -> Result<(), String> {
    let (vision, audio) = {
        let mut guard = runtime()
            .lock()
            .map_err(|_| "本地模型引擎状态不可用。".to_string())?;
        match guard.as_mut() {
            Some(state) => (state.vision.take(), state.audio.take()),
            None => return Ok(()),
        }
    };
    if let Some(model) = vision {
        let _ = model.unload().await;
    }
    if let Some(model) = audio {
        let _ = model.unload().await;
    }
    Ok(())
}

fn image_content_parts(user: &str, images: &[ImageInput]) -> Result<serde_json::Value, String> {
    let mut parts = vec![json!({ "type": "text", "text": user })];
    for image in images {
        parts.push(json!({
            "type": "image_url",
            "image_url": { "url": format!("data:{};base64,{}", image.mime, image.data) }
        }));
    }
    Ok(serde_json::Value::Array(parts))
}

/// Run a chat completion against the built-in loaded models. Images go directly
/// to the Foundry multimodal chat session; audio is first transcribed locally
/// and then summarized by the same local chat model.
#[allow(deprecated)]
pub(crate) async fn complete_chat(
    system: &str,
    user: &str,
    media: &MediaInput,
    max_tokens: u32,
    json_output: bool,
) -> Result<String, String> {
    let (vision, audio) = {
        let guard = runtime()
            .lock()
            .map_err(|_| "本地模型引擎状态不可用。".to_string())?;
        let state = guard
            .as_ref()
            .ok_or_else(|| "本地模型引擎尚未初始化。".to_string())?;
        (state.vision.clone(), state.audio.clone())
    };
    let vision = vision.ok_or_else(|| "本地模型尚未加载，请先在 AI 服务中点击“加载模型”。".to_string())?;
    let mut prompt = user.to_string();
    let content = match media {
        MediaInput::Audio { data, .. } => {
            let audio = audio.ok_or_else(|| "音频转写模型尚未加载。".to_string())?;
            let bytes = base64::engine::general_purpose::STANDARD
                .decode(data)
                .map_err(|_| "无法解码给本地模型的音频。".to_string())?;
            let session = AudioSession::new(&audio)
                .await
                .map_err(|error| format!("无法启动本地音频转写：{error}"))?;
            let transcript = session
                .transcribe(Item::audio_data(bytes, Some("mp3"), 16000, 1))
                .await
                .map_err(|error| format!("本地音频转写失败：{error}"))?;
            prompt = format!(
                "{prompt}\n\nA local speech-to-text model produced the following transcript for the complete recording. The audio itself is not available to this text-only reasoning pass. If the transcript is empty, say that no speech was recognized and be conservative about any environmental sound claims.\n\n{transcript}"
            );
            image_content_parts(&prompt, &[])?
        }
        MediaInput::Images(images) => image_content_parts(&prompt, images)?,
        MediaInput::None => image_content_parts(&prompt, &[])?,
    };
    let user_message: ChatCompletionRequestUserMessage = serde_json::from_value(json!({
        "content": content
    }))
    .map_err(|error| format!("无法构造本地模型请求：{error}"))?;
    let messages: Vec<ChatCompletionRequestMessage> = vec![
        ChatCompletionRequestSystemMessage::from(system.to_string()).into(),
        user_message.into(),
    ];
    let mut client = vision
        .create_chat_client()
        .temperature(0.15)
        .max_tokens(max_tokens);
    if json_output {
        client = client.response_format(ChatResponseFormat::JsonObject);
    }
    let response = client
        .complete_chat(&messages, None)
        .await
        .map_err(|error| format!("内置本地模型推理失败：{error}"))?;
    response
        .choices
        .first()
        .and_then(|choice| choice.message.content.as_deref())
        .filter(|text| !text.trim().is_empty())
        .map(str::to_string)
        .ok_or_else(|| "内置本地模型没有返回可用文本。".to_string())
}
