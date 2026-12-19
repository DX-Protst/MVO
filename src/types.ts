export type TimeSource = "embedded" | "file_created" | "file_modified" | "unknown";
export type AssetStatus = "ready" | "missing" | "invalid";
export type TagMode = "any" | "all";
export type ViewMode = "grid" | "list";
export type ThemeMode = "system" | "light" | "dark";
export type MediaType = "video" | "photo" | "audio";
export type MediaTypeFilter = "all" | MediaType;
export type Locale = "zh-CN" | "en-US";

export interface WorkspaceInfo {
  id: string;
  name: string;
  path: string;
  createdAtMs: number;
  lastScannedAtMs: number | null;
}

export interface TagGroup {
  id: string;
  name: string;
  color: string;
  createdAtMs: number;
}

export interface Tag {
  id: string;
  groupId: string | null;
  name: string;
  color: string;
  createdAtMs: number;
}

export interface Asset {
  id: string;
  fingerprint: string;
  relativePath: string;
  name: string;
  folder: string;
  fileSize: number;
  captureTimeMs: number | null;
  captureTimeRaw: string | null;
  timeSource: TimeSource;
  timezoneInferred: boolean;
  timeOffsetMinutes: number | null;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  videoCodec: string | null;
  mediaType: MediaType;
  isFavorite: boolean;
  description: string;
  descriptionSource: "none" | "manual" | "ai";
  descriptionUpdatedAtMs: number | null;
  status: AssetStatus;
  error: string | null;
  thumbnailAvailable: boolean;
  tagIds: string[];
  laneIndex: number | null;
  updatedAtMs: number;
  remote?: { peerId: string; hostname: string };
}

export interface WorkspaceSnapshot {
  workspace: WorkspaceInfo;
  assets: Asset[];
  tagGroups: TagGroup[];
  tags: Tag[];
  laneCount: number;
}

export interface RecentProject {
  workspaceId: string;
  name: string;
  path: string;
  lastOpenedAtMs: number;
  assetCount: number;
  available: boolean;
}

export interface ScanProgress {
  workspaceId: string;
  phase: "walking" | "scanning" | "complete";
  processed: number;
  total: number;
  currentName: string | null;
}

export interface WorkspaceChangedEvent {
  workspaceId: string;
}

export interface TagGroupInput {
  name: string;
  color: string;
}

export interface UpdateTagGroupInput extends TagGroupInput {
  id: string;
}

export interface TagInput {
  name: string;
  color: string;
  groupId: string | null;
}

export interface UpdateTagInput extends TagInput {
  id: string;
}

export interface UpdateAssetTagsInput {
  assetIds: string[];
  addTagIds: string[];
  removeTagIds: string[];
}

export interface AiSettingsView {
  mode: "local" | "cloud";
  provider: string;
  baseUrl: string;
  visionModel: string;
  audioModel: string;
  outputLanguage: "zh-CN" | "en-US";
  skipDescribed: boolean;
  apiKeyStored: boolean;
}

export interface AiSettingsInput extends Omit<AiSettingsView, "apiKeyStored"> {
  apiKey?: string;
}

export interface AiConnectionTest {
  latencyMs: number;
  model: string;
}

export interface AiTagSuggestion {
  name: string;
  groupName: string;
  existingTagId: string | null;
  existingGroupId: string | null;
  isNew: boolean;
}

export interface AiFramePreview {
  timestampMs: number;
  dataUrl: string;
}

export interface AiAnalysisResult {
  assetId: string;
  mediaType: MediaType;
  description: string;
  descriptionTruncated: boolean;
  tags: AiTagSuggestion[];
  frames: AiFramePreview[];
}

export interface AiApplyTag {
  name: string;
  groupName: string;
}

export interface AiApplyItem {
  assetId: string;
  description?: string | null;
  tags: AiApplyTag[];
}

export interface BuiltinModelInfo {
  alias: string;
  role: "vision" | "audio";
  sizeMb: number | null;
  cached: boolean;
  loaded: boolean;
  inputModalities: string;
  task: string;
}

export interface BuiltinModelStatus {
  engineAvailable: boolean;
  message: string | null;
  vision: BuiltinModelInfo;
  audio: BuiltinModelInfo;
  providers: string[];
  active: boolean;
}

export interface BuiltinModelProgress {
  model: string;
  phase: string;
  percent: number;
}

export interface UpdateCheck {
  currentVersion: string;
  latestVersion: string | null;
  available: boolean;
  releaseUrl: string | null;
  notes: string | null;
  assetName: string | null;
  assetUrl: string | null;
  assetSize: number | null;
  digest: string | null;
}

export interface UpdateDownloadProgress {
  percent: number;
  message: string;
}

export interface RemoteRequestInfo {
  id: string;
  kind: "connect" | "merge";
  clientId: string;
  hostname: string;
  os: string;
  appVersion: string;
  ip: string;
  status: string;
  requestedAtMs: number;
}

export interface RemoteClientInfo {
  clientId: string;
  hostname: string;
  os: string;
  appVersion: string;
  ip: string;
  approvedAtMs: number;
  lastMergeAtMs: number | null;
}

export interface RemoteServerView {
  running: boolean;
  port: number | null;
  hostname: string;
  addresses: string[];
  pending: RemoteRequestInfo[];
  clients: RemoteClientInfo[];
  revision: number;
  lastActivityAtMs: number | null;
}

export interface RemotePeerSnapshotView {
  peerId: string;
  hostname: string;
  snapshot: WorkspaceSnapshot;
  receivedAtMs: number;
}

export interface RemotePollResult {
  status: string;
  token: string | null;
}

export interface RemoteMergeResult {
  added: number;
  updated: number;
  skipped: number;
}

export interface AssetFilters {
  query: string;
  selectedTagIds: string[];
  tagMode: TagMode;
  untaggedOnly: boolean;
  favoriteOnly: boolean;
  mediaType: MediaTypeFilter;
}

export type SortDirection = "asc" | "desc";
