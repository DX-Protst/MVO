use std::collections::{HashMap, HashSet};
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream, UdpSocket};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};
use uuid::Uuid;

use crate::ai::{AiApplyItem, AiApplyTag};
use crate::models::WorkspaceSnapshot;
use crate::AppState;

const DEFAULT_MAX_BODY: usize = 24 * 1024 * 1024;
const CLIENT_TIMEOUT: Duration = Duration::from_secs(20);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteRequestInfo {
    pub id: String,
    pub kind: String,
    pub client_id: String,
    pub hostname: String,
    pub os: String,
    pub app_version: String,
    pub ip: String,
    pub status: String,
    pub requested_at_ms: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteClientInfo {
    pub client_id: String,
    pub hostname: String,
    pub os: String,
    pub app_version: String,
    pub ip: String,
    pub approved_at_ms: i64,
    pub last_merge_at_ms: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemotePeerSnapshotView {
    pub peer_id: String,
    pub hostname: String,
    pub snapshot: WorkspaceSnapshot,
    pub received_at_ms: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteServerView {
    pub running: bool,
    pub port: Option<u16>,
    pub hostname: String,
    pub addresses: Vec<String>,
    pub pending: Vec<RemoteRequestInfo>,
    pub clients: Vec<RemoteClientInfo>,
    pub revision: u64,
    pub last_activity_at_ms: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemotePollResult {
    pub status: String,
    pub token: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ClientHello {
    client_id: String,
    hostname: String,
    os: String,
    app_version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteMergeResult {
    added: usize,
    #[serde(default)]
    updated: usize,
    skipped: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MergePayload {
    token: String,
    request_id: String,
    snapshot: WorkspaceSnapshot,
}

struct RemoteRequest {
    id: String,
    kind: String,
    client_id: String,
    hostname: String,
    os: String,
    app_version: String,
    ip: String,
    status: String,
    token: Option<String>,
    requested_at_ms: i64,
}

struct PeerRecord {
    client_id: String,
    hostname: String,
    os: String,
    app_version: String,
    ip: String,
    token: String,
    approved_at_ms: i64,
    last_merge_at_ms: Option<i64>,
    snapshot: Option<WorkspaceSnapshot>,
    received_at_ms: i64,
}

struct ServerRuntime {
    port: u16,
    hostname: String,
    addresses: Vec<String>,
    stop: Arc<AtomicBool>,
    requests: Vec<RemoteRequest>,
    peers: HashMap<String, PeerRecord>,
    revision: u64,
    last_activity_at_ms: Option<i64>,
}

static SERVER: OnceLock<Mutex<Option<ServerRuntime>>> = OnceLock::new();
static CLIENT_ID: OnceLock<String> = OnceLock::new();

fn server_state() -> &'static Mutex<Option<ServerRuntime>> {
    SERVER.get_or_init(|| Mutex::new(None))
}

fn now_ms() -> i64 {
    crate::db::now_ms()
}

fn hostname() -> String {
    std::env::var("COMPUTERNAME")
        .or_else(|_| std::env::var("HOSTNAME"))
        .unwrap_or_else(|_| "This computer".to_string())
}

fn local_ip() -> Option<String> {
    let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("8.8.8.8:80").ok()?;
    socket.local_addr().ok().map(|addr| addr.ip().to_string())
}

fn client_id() -> String {
    CLIENT_ID
        .get_or_init(|| Uuid::new_v4().to_string())
        .clone()
}

fn empty_server_view() -> RemoteServerView {
    RemoteServerView {
        running: false,
        port: None,
        hostname: hostname(),
        addresses: Vec::new(),
        pending: Vec::new(),
        clients: Vec::new(),
        revision: 0,
        last_activity_at_ms: None,
    }
}

fn server_view(state: &ServerRuntime) -> RemoteServerView {
    RemoteServerView {
        running: true,
        port: Some(state.port),
        hostname: state.hostname.clone(),
        addresses: state.addresses.clone(),
        pending: state
            .requests
            .iter()
            .filter(|request| request.status == "pending")
            .map(|request| RemoteRequestInfo {
                id: request.id.clone(),
                kind: request.kind.clone(),
                client_id: request.client_id.clone(),
                hostname: request.hostname.clone(),
                os: request.os.clone(),
                app_version: request.app_version.clone(),
                ip: request.ip.clone(),
                status: request.status.clone(),
                requested_at_ms: request.requested_at_ms,
            })
            .collect(),
        clients: state
            .peers
            .values()
            .map(|peer| RemoteClientInfo {
                client_id: peer.client_id.clone(),
                hostname: peer.hostname.clone(),
                os: peer.os.clone(),
                app_version: peer.app_version.clone(),
                ip: peer.ip.clone(),
                approved_at_ms: peer.approved_at_ms,
                last_merge_at_ms: peer.last_merge_at_ms,
            })
            .collect(),
        revision: state.revision,
        last_activity_at_ms: state.last_activity_at_ms,
    }
}

fn snapshot_from_app(app: &AppHandle) -> Result<WorkspaceSnapshot, String> {
    let state = app.state::<AppState>();
    let guard = state
        .inner
        .lock()
        .map_err(|_| "无法读取工作区状态。".to_string())?;
    let session = guard
        .as_ref()
        .ok_or_else(|| "尚未打开工作区，无法提供素材信息。".to_string())?;
    crate::snapshot_of(session).map_err(|error| error.to_string())
}

fn response_json(stream: &mut TcpStream, status: u16, value: &impl Serialize) {
    let body = serde_json::to_vec(value).unwrap_or_else(|_| b"{}".to_vec());
    let reason = match status {
        200 => "OK",
        201 => "Created",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        405 => "Method Not Allowed",
        413 => "Payload Too Large",
        _ => "Error",
    };
    let header = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(&body);
    let _ = stream.flush();
}

fn response_error(stream: &mut TcpStream, status: u16, message: &str) {
    response_json(stream, status, &json!({ "error": message }));
}

struct ParsedRequest {
    method: String,
    path: String,
    query: HashMap<String, String>,
    body: Vec<u8>,
}

fn parse_http(stream: &mut TcpStream) -> Result<ParsedRequest, String> {
    let mut buffer = Vec::new();
    let mut chunk = [0u8; 8192];
    let header_end;
    loop {
        let read = stream
            .read(&mut chunk)
            .map_err(|error| format!("读取请求失败：{error}"))?;
        if read == 0 {
            return Err("连接提前结束。".to_string());
        }
        buffer.extend_from_slice(&chunk[..read]);
        if let Some(position) = buffer.windows(4).position(|window| window == b"\r\n\r\n") {
            header_end = position + 4;
            break;
        }
        if buffer.len() > 64 * 1024 {
            return Err("请求头过大。".to_string());
        }
    }
    let headers = String::from_utf8_lossy(&buffer[..header_end]).to_string();
    let mut lines = headers.split("\r\n");
    let request_line = lines.next().unwrap_or_default();
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or_default().to_string();
    let target = parts.next().unwrap_or_default().to_string();
    let (raw_path, query_string) = target.split_once('?').unwrap_or((&target, ""));
    let path = raw_path.to_string();
    let query = query_string
        .split('&')
        .filter_map(|part| part.split_once('='))
        .map(|(key, value)| (key.to_string(), value.to_string()))
        .collect();
    let content_length = lines
        .filter_map(|line| line.split_once(':'))
        .find(|(key, _)| key.eq_ignore_ascii_case("content-length"))
        .and_then(|(_, value)| value.trim().parse::<usize>().ok())
        .unwrap_or(0);
    if content_length > DEFAULT_MAX_BODY {
        return Err("请求内容过大。".to_string());
    }
    let mut body = buffer[header_end..].to_vec();
    while body.len() < content_length {
        let read = stream
            .read(&mut chunk)
            .map_err(|error| format!("读取请求内容失败：{error}"))?;
        if read == 0 {
            break;
        }
        body.extend_from_slice(&chunk[..read]);
    }
    body.truncate(content_length);
    Ok(ParsedRequest {
        method,
        path,
        query,
        body,
    })
}

fn handle_request(app: AppHandle, mut stream: TcpStream, address: SocketAddr) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(15)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(15)));
    let request = match parse_http(&mut stream) {
        Ok(request) => request,
        Err(message) => {
            response_error(&mut stream, 400, &message);
            return;
        }
    };
    let client_ip = address.ip().to_string();
    match (request.method.as_str(), request.path.as_str()) {
        ("POST", "/api/connect") => {
            let hello = match serde_json::from_slice::<ClientHello>(&request.body) {
                Ok(value) => value,
                Err(_) => return response_error(&mut stream, 400, "客户端信息格式不正确。"),
            };
            let request_id = Uuid::new_v4().to_string();
            let mut guard = match server_state().lock() {
                Ok(value) => value,
                Err(_) => return response_error(&mut stream, 500, "服务端状态不可用。"),
            };
            let Some(state) = guard.as_mut() else {
                return response_error(&mut stream, 403, "服务端当前未开启。");
            };
            state.requests.push(RemoteRequest {
                id: request_id.clone(),
                kind: "connect".to_string(),
                client_id: hello.client_id,
                hostname: hello.hostname,
                os: hello.os,
                app_version: hello.app_version,
                ip: client_ip,
                status: "pending".to_string(),
                token: None,
                requested_at_ms: now_ms(),
            });
            state.last_activity_at_ms = Some(now_ms());
            response_json(&mut stream, 200, &json!({ "requestId": request_id }));
        }
        ("POST", "/api/merge-request") => {
            let payload: Value = match serde_json::from_slice(&request.body) {
                Ok(value) => value,
                Err(_) => return response_error(&mut stream, 400, "请求格式不正确。"),
            };
            let Some(token) = payload.get("token").and_then(Value::as_str) else {
                return response_error(&mut stream, 400, "缺少会话令牌。");
            };
            let request_id = Uuid::new_v4().to_string();
            let mut guard = match server_state().lock() {
                Ok(value) => value,
                Err(_) => return response_error(&mut stream, 500, "服务端状态不可用。"),
            };
            let Some(state) = guard.as_mut() else {
                return response_error(&mut stream, 403, "服务端当前未开启。");
            };
            let Some(peer) = state.peers.values().find(|peer| peer.token == token) else {
                return response_error(&mut stream, 401, "连接未获批准或已失效。");
            };
            state.requests.push(RemoteRequest {
                id: request_id.clone(),
                kind: "merge".to_string(),
                client_id: peer.client_id.clone(),
                hostname: peer.hostname.clone(),
                os: peer.os.clone(),
                app_version: peer.app_version.clone(),
                ip: peer.ip.clone(),
                status: "pending".to_string(),
                token: Some(token.to_string()),
                requested_at_ms: now_ms(),
            });
            state.last_activity_at_ms = Some(now_ms());
            response_json(&mut stream, 200, &json!({ "requestId": request_id }));
        }
        ("POST", "/api/merge") => {
            let payload = match serde_json::from_slice::<MergePayload>(&request.body) {
                Ok(value) => value,
                Err(_) => return response_error(&mut stream, 400, "合并数据格式不正确。"),
            };
            let local = match snapshot_from_app(&app) {
                Ok(value) => value,
                Err(message) => return response_error(&mut stream, 409, &message),
            };
            let mut guard = match server_state().lock() {
                Ok(value) => value,
                Err(_) => return response_error(&mut stream, 500, "服务端状态不可用。"),
            };
            let Some(state) = guard.as_mut() else {
                return response_error(&mut stream, 403, "服务端当前未开启。");
            };
            let (approved, client_id) = {
                let Some(request) = state
                    .requests
                    .iter_mut()
                    .find(|candidate| candidate.id == payload.request_id)
                else {
                    return response_error(&mut stream, 404, "合并申请不存在。");
                };
                if request.kind != "merge"
                    || request.status != "approved"
                    || request.token.as_deref() != Some(payload.token.as_str())
                {
                    return response_error(&mut stream, 403, "服务端尚未同意这次合并申请。");
                }
                (request.status == "approved", request.client_id.clone())
            };
            let token_valid = state
                .peers
                .values()
                .any(|peer| peer.client_id == client_id && peer.token == payload.token);
            if !approved || !token_valid {
                return response_error(&mut stream, 401, "连接未获批准或已失效。");
            }
            // Server-side dedupe: never accept a media record that already
            // exists locally or in another trusted peer. Fingerprint + size is
            // the same content identity used by the scanner for renamed files.
            let mut seen: HashSet<(String, i64)> = local
                .assets
                .iter()
                .map(|asset| (asset.fingerprint.clone(), asset.file_size))
                .collect();
            for peer in state.peers.values() {
                if peer.client_id == client_id {
                    continue;
                }
                if let Some(snapshot) = &peer.snapshot {
                    for asset in &snapshot.assets {
                        seen.insert((asset.fingerprint.clone(), asset.file_size));
                    }
                }
            }
            let local_by_key: HashMap<(String, i64), &crate::models::AssetDto> = local
                .assets
                .iter()
                .map(|asset| ((asset.fingerprint.clone(), asset.file_size), asset))
                .collect();
            let remote_tags_by_id: HashMap<&str, &crate::models::TagDto> = payload
                .snapshot
                .tags
                .iter()
                .map(|tag| (tag.id.as_str(), tag))
                .collect();
            let remote_groups_by_id: HashMap<&str, &crate::models::TagGroupDto> = payload
                .snapshot
                .tag_groups
                .iter()
                .map(|group| (group.id.as_str(), group))
                .collect();
            let mut metadata_updates: Vec<AiApplyItem> = Vec::new();
            let mut metadata_seen: HashSet<String> = HashSet::new();
            let mut accepted_assets = Vec::new();
            let mut skipped = 0usize;
            for asset in payload.snapshot.assets.clone() {
                let key = (asset.fingerprint.clone(), asset.file_size);
                if seen.insert(key.clone()) {
                    accepted_assets.push(asset);
                    continue;
                }
                // Same content as a local server asset. Do not create a second
                // copy; merge the client's non-file metadata into the existing
                // local record so its description/tags also reach the server.
                let Some(local_asset) = local_by_key.get(&key).copied() else {
                    skipped += 1;
                    continue;
                };
                if !metadata_seen.insert(local_asset.id.clone()) {
                    skipped += 1;
                    continue;
                }
                let incoming_description = asset.description.trim();
                let local_description = local_asset.description.trim();
                let incoming_updated = asset.description_updated_at_ms.unwrap_or(0);
                let local_updated = local_asset.description_updated_at_ms.unwrap_or(0);
                let description = if !incoming_description.is_empty()
                    && incoming_description != local_description
                    && (local_description.is_empty() || incoming_updated > local_updated)
                    && incoming_description.chars().count() <= 100
                {
                    Some(incoming_description.to_string())
                } else {
                    None
                };
                let local_attached_names: HashSet<String> = local_asset
                    .tag_ids
                    .iter()
                    .filter_map(|tag_id| local.tags.iter().find(|tag| &tag.id == tag_id))
                    .map(|tag| tag.name.to_lowercase())
                    .collect();
                let mut incoming_tags: Vec<AiApplyTag> = Vec::new();
                let mut incoming_tag_names: HashSet<String> = HashSet::new();
                for tag_id in &asset.tag_ids {
                    let Some(tag) = remote_tags_by_id.get(tag_id.as_str()) else {
                        continue;
                    };
                    let lower_name = tag.name.to_lowercase();
                    if incoming_tag_names.len() >= 64
                        || !incoming_tag_names.insert(lower_name)
                    {
                        continue;
                    }
                    let group_name = tag
                        .group_id
                        .as_deref()
                        .and_then(|group_id| remote_groups_by_id.get(group_id))
                        .map(|group| group.name.clone())
                        .unwrap_or_default();
                    incoming_tags.push(AiApplyTag {
                        name: tag.name.clone(),
                        group_name,
                    });
                }
                let adds_tag = incoming_tags
                    .iter()
                    .any(|tag| !local_attached_names.contains(&tag.name.to_lowercase()));
                if description.is_some() || adds_tag {
                    let description_source = description.as_ref().map(|_| {
                        if asset.description_source == "ai" {
                            "ai".to_string()
                        } else {
                            "manual".to_string()
                        }
                    });
                    metadata_updates.push(AiApplyItem {
                        asset_id: local_asset.id.clone(),
                        description,
                        description_source,
                        tags: if adds_tag { incoming_tags } else { Vec::new() },
                    });
                } else {
                    skipped += 1;
                }
            }
            let updated = metadata_updates.len();
            if updated > 0 {
                let app_state = app.state::<AppState>();
                if let Err(error) = crate::ai::apply_ai_results(app_state, metadata_updates) {
                    return response_error(&mut stream, 500, &error);
                }
            }
            let used_tags: HashSet<String> = accepted_assets
                .iter()
                .flat_map(|asset| asset.tag_ids.iter().cloned())
                .collect();
            let used_groups: HashSet<String> = accepted_assets
                .iter()
                .flat_map(|asset| asset.tag_ids.iter())
                .filter_map(|tag_id| payload.snapshot.tags.iter().find(|tag| &tag.id == tag_id))
                .filter_map(|tag| tag.group_id.clone())
                .collect();
            let accepted = WorkspaceSnapshot {
                assets: accepted_assets,
                tags: payload
                    .snapshot
                    .tags
                    .iter()
                    .filter(|tag| used_tags.contains(&tag.id))
                    .cloned()
                    .collect(),
                tag_groups: payload
                    .snapshot
                    .tag_groups
                    .iter()
                    .filter(|group| used_groups.contains(&group.id))
                    .cloned()
                    .collect(),
                ..payload.snapshot
            };
            let added = accepted.assets.len();
            if let Some(peer) = state.peers.get_mut(&client_id) {
                let count = accepted.assets.len();
                peer.snapshot = Some(accepted);
                peer.last_merge_at_ms = Some(now_ms());
                peer.received_at_ms = now_ms();
                state.revision = state.revision.wrapping_add(1);
                state.last_activity_at_ms = Some(now_ms());
                let changed = count > 0 || updated > 0;
                if changed {
                    let _ = app.emit("remote-workspace-updated", state.revision);
                }
            }
            if let Some(request) = state
                .requests
                .iter_mut()
                .find(|candidate| candidate.id == payload.request_id)
            {
                request.status = "consumed".to_string();
            }
            response_json(
                &mut stream,
                200,
                &RemoteMergeResult {
                    added,
                    updated,
                    skipped,
                },
            );
        }
        ("GET", path) if path.starts_with("/api/requests/") => {
            let request_id = path.trim_start_matches("/api/requests/");
            let guard = match server_state().lock() {
                Ok(value) => value,
                Err(_) => return response_error(&mut stream, 500, "服务端状态不可用。"),
            };
            let Some(state) = guard.as_ref() else {
                return response_error(&mut stream, 403, "服务端当前未开启。");
            };
            let Some(request) = state.requests.iter().find(|request| request.id == request_id) else {
                return response_error(&mut stream, 404, "请求不存在。");
            };
            response_json(
                &mut stream,
                200,
                &RemotePollResult {
                    status: request.status.clone(),
                    token: if request.status == "approved" { request.token.clone() } else { None },
                },
            );
        }
        ("GET", "/api/snapshot") => {
            let token = request.query.get("token").map(String::as_str).unwrap_or_default();
            {
                let guard = match server_state().lock() {
                    Ok(value) => value,
                    Err(_) => return response_error(&mut stream, 500, "服务端状态不可用。"),
                };
                let Some(state) = guard.as_ref() else {
                    return response_error(&mut stream, 403, "服务端当前未开启。");
                };
                if !state.peers.values().any(|peer| peer.token == token) {
                    return response_error(&mut stream, 401, "连接未获批准或已失效。");
                }
            }
            match snapshot_from_app(&app) {
                Ok(snapshot) => response_json(&mut stream, 200, &snapshot),
                Err(message) => response_error(&mut stream, 409, &message),
            }
        }
        _ => response_error(&mut stream, 404, "未知的远程接口。"),
    }
}

#[tauri::command]
pub fn start_remote_server(app: AppHandle, port: u16) -> Result<RemoteServerView, String> {
    if port < 1024 {
        return Err("端口必须在 1024 到 65535 之间。".to_string());
    }
    let mut guard = server_state()
        .lock()
        .map_err(|_| "服务端状态不可用。".to_string())?;
    if let Some(state) = guard.as_ref() {
        return Ok(server_view(state));
    }
    let listener = TcpListener::bind(("0.0.0.0", port))
        .map_err(|error| format!("无法监听端口 {port}：{error}"))?;
    listener
        .set_nonblocking(true)
        .map_err(|error| format!("无法设置服务器：{error}"))?;
    let stop = Arc::new(AtomicBool::new(false));
    let stop_clone = Arc::clone(&stop);
    let app_clone = app.clone();
    std::thread::spawn(move || {
        while !stop_clone.load(Ordering::Relaxed) {
            match listener.accept() {
                Ok((stream, address)) => {
                    let app = app_clone.clone();
                    std::thread::spawn(move || handle_request(app, stream, address));
                }
                Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(80));
                }
                Err(error)
                    if matches!(
                        error.kind(),
                        std::io::ErrorKind::Interrupted
                            | std::io::ErrorKind::ConnectionReset
                            | std::io::ErrorKind::ConnectionAborted
                            | std::io::ErrorKind::TimedOut
                    ) =>
                {
                    std::thread::sleep(Duration::from_millis(80));
                }
                Err(_) => break,
            }
        }
    });
    let mut addresses = vec![format!("127.0.0.1:{port}")];
    if let Some(ip) = local_ip() {
        addresses.push(format!("{ip}:{port}"));
    }
    let state = ServerRuntime {
        port,
        hostname: hostname(),
        addresses,
        stop,
        requests: Vec::new(),
        peers: HashMap::new(),
        revision: 0,
        last_activity_at_ms: None,
    };
    let view = server_view(&state);
    *guard = Some(state);
    Ok(view)
}

#[tauri::command]
pub fn stop_remote_server() -> Result<RemoteServerView, String> {
    let mut guard = server_state()
        .lock()
        .map_err(|_| "服务端状态不可用。".to_string())?;
    if let Some(state) = guard.take() {
        state.stop.store(true, Ordering::Relaxed);
    }
    Ok(empty_server_view())
}

#[tauri::command]
pub fn get_remote_server_state() -> Result<RemoteServerView, String> {
    let guard = server_state()
        .lock()
        .map_err(|_| "服务端状态不可用。".to_string())?;
    Ok(guard.as_ref().map(server_view).unwrap_or_else(empty_server_view))
}

#[tauri::command]
pub fn approve_remote_request(id: String, accept: bool) -> Result<RemoteServerView, String> {
    let mut guard = server_state()
        .lock()
        .map_err(|_| "服务端状态不可用。".to_string())?;
    let state = guard.as_mut().ok_or_else(|| "服务端当前未开启。".to_string())?;
    let index = state
        .requests
        .iter()
        .position(|request| request.id == id)
        .ok_or_else(|| "这个请求已经不存在。".to_string())?;
    if state.requests[index].status != "pending" {
        return Err("这个请求已经处理过了。".to_string());
    }
    state.last_activity_at_ms = Some(now_ms());
    if !accept {
        state.requests[index].status = "rejected".to_string();
        return Ok(server_view(state));
    }
    let kind = state.requests[index].kind.clone();
    state.requests[index].status = "approved".to_string();
    if kind == "connect" {
        let token = Uuid::new_v4().to_string();
        state.requests[index].token = Some(token.clone());
        let request = &state.requests[index];
        state.peers.insert(
            request.client_id.clone(),
            PeerRecord {
                client_id: request.client_id.clone(),
                hostname: request.hostname.clone(),
                os: request.os.clone(),
                app_version: request.app_version.clone(),
                ip: request.ip.clone(),
                token,
                approved_at_ms: now_ms(),
                last_merge_at_ms: None,
                snapshot: None,
                received_at_ms: 0,
            },
        );
    }
    Ok(server_view(state))
}

#[tauri::command]
pub fn get_remote_peer_snapshots() -> Result<Vec<RemotePeerSnapshotView>, String> {
    let guard = server_state()
        .lock()
        .map_err(|_| "服务端状态不可用。".to_string())?;
    let Some(state) = guard.as_ref() else {
        return Ok(Vec::new());
    };
    Ok(state
        .peers
        .values()
        .filter_map(|peer| {
            peer.snapshot.as_ref().map(|snapshot| RemotePeerSnapshotView {
                peer_id: peer.client_id.clone(),
                hostname: peer.hostname.clone(),
                snapshot: snapshot.clone(),
                received_at_ms: peer.received_at_ms,
            })
        })
        .collect())
}

fn client_url(host: &str, port: u16, path: &str) -> Result<String, String> {
    let host = host.trim();
    if host.is_empty() || host.contains('/') || host.contains(char::is_whitespace) {
        return Err("请输入服务器 IP 或主机名。".to_string());
    }
    if port < 1024 {
        return Err("端口必须在 1024 到 65535 之间。".to_string());
    }
    Ok(format!("http://{host}:{port}{path}"))
}

fn http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(CLIENT_TIMEOUT)
        .build()
        .map_err(|error| format!("无法创建网络请求：{error}"))
}

async fn read_remote_error(response: reqwest::Response) -> String {
    let status = response.status();
    let text = response.text().await.unwrap_or_default();
    serde_json::from_str::<Value>(&text)
        .ok()
        .and_then(|value| value.get("error").and_then(Value::as_str).map(str::to_string))
        .unwrap_or_else(|| format!("远程服务返回 HTTP {status}。"))
}

#[tauri::command]
pub async fn remote_connect(host: String, port: u16) -> Result<String, String> {
    let url = client_url(&host, port, "/api/connect")?;
    let response = http_client()?
        .post(url)
        .json(&ClientHello {
            client_id: client_id(),
            hostname: hostname(),
            os: std::env::consts::OS.to_string(),
            app_version: env!("CARGO_PKG_VERSION").to_string(),
        })
        .send()
        .await
        .map_err(|error| format!("无法连接服务器：{error}"))?;
    if !response.status().is_success() {
        return Err(read_remote_error(response).await);
    }
    let value: Value = response
        .json()
        .await
        .map_err(|_| "服务器返回了无法识别的响应。".to_string())?;
    value
        .get("requestId")
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| "服务器没有返回申请编号。".to_string())
}

#[tauri::command]
pub async fn remote_poll_request(
    host: String,
    port: u16,
    request_id: String,
) -> Result<RemotePollResult, String> {
    let url = client_url(&host, port, &format!("/api/requests/{request_id}"))?;
    let response = http_client()?
        .get(url)
        .send()
        .await
        .map_err(|error| format!("无法联系服务器：{error}"))?;
    if !response.status().is_success() {
        return Err(read_remote_error(response).await);
    }
    response
        .json()
        .await
        .map_err(|_| "服务器返回了无法识别的响应。".to_string())
}

#[tauri::command]
pub async fn remote_fetch_snapshot(
    host: String,
    port: u16,
    token: String,
) -> Result<WorkspaceSnapshot, String> {
    let url = client_url(&host, port, &format!("/api/snapshot?token={token}"))?;
    let response = http_client()?
        .get(url)
        .send()
        .await
        .map_err(|error| format!("同步失败：{error}"))?;
    if !response.status().is_success() {
        return Err(read_remote_error(response).await);
    }
    response
        .json()
        .await
        .map_err(|_| "服务器返回的素材信息无法解析。".to_string())
}

#[tauri::command]
pub async fn remote_request_merge(host: String, port: u16, token: String) -> Result<String, String> {
    let url = client_url(&host, port, "/api/merge-request")?;
    let response = http_client()?
        .post(url)
        .json(&json!({ "token": token }))
        .send()
        .await
        .map_err(|error| format!("无法发送合并申请：{error}"))?;
    if !response.status().is_success() {
        return Err(read_remote_error(response).await);
    }
    let value: Value = response
        .json()
        .await
        .map_err(|_| "服务器返回了无法识别的响应。".to_string())?;
    value
        .get("requestId")
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| "服务器没有返回申请编号。".to_string())
}

#[tauri::command]
pub async fn remote_push_snapshot(
    app: AppHandle,
    host: String,
    port: u16,
    token: String,
    request_id: String,
) -> Result<RemoteMergeResult, String> {
    let snapshot = snapshot_from_app(&app)?;
    let url = client_url(&host, port, "/api/merge")?;
    let response = http_client()?
        .post(url)
        .json(&MergePayload {
            token,
            request_id,
            snapshot,
        })
        .send()
        .await
        .map_err(|error| format!("发送素材信息失败：{error}"))?;
    if !response.status().is_success() {
        return Err(read_remote_error(response).await);
    }
    response
        .json()
        .await
        .map_err(|_| "服务器返回了无法识别的响应。".to_string())
}
