import type {
  AiAnalysisResult,
  AiApplyItem,
  AiConnectionTest,
  AiSettingsInput,
  AiSettingsView,
  BuiltinModelStatus,
  RemoteMergeResult,
  RemotePeerSnapshotView,
  RemotePollResult,
  RemoteServerView,
  UpdateCheck,
  Asset,
  RecentProject,
  Tag,
  TagGroup,
  TagGroupInput,
  UpdateAssetTagsInput,
  WorkspaceInfo,
  WorkspaceSnapshot,
} from "../types";

const T = (iso: string) => Date.parse(iso);
const UPDATED = T("2025-05-20T10:00:00+08:00");
const GROUPS: TagGroup[] = [
  { id: "g-visual", name: "画面", color: "#0d9488", createdAtMs: 1 },
  { id: "g-place", name: "场景", color: "#2563eb", createdAtMs: 2 },
  { id: "g-stage", name: "后期", color: "#d97706", createdAtMs: 3 },
];
const TAGS: Tag[] = [
  { id: "t-scenery", groupId: "g-visual", name: "景色", color: "#0d9488", createdAtMs: 1 },
  { id: "t-people", groupId: "g-visual", name: "人物", color: "#d97706", createdAtMs: 2 },
  { id: "t-aerial", groupId: "g-visual", name: "航拍", color: "#2563eb", createdAtMs: 3 },
  { id: "t-mood", groupId: "g-visual", name: "氛围", color: "#7c3aed", createdAtMs: 4 },
  { id: "t-food", groupId: "g-visual", name: "美食", color: "#dc2626", createdAtMs: 5 },
  { id: "t-coast", groupId: "g-place", name: "海岸", color: "#0891b2", createdAtMs: 6 },
  { id: "t-mountain", groupId: "g-place", name: "山路", color: "#65a30d", createdAtMs: 7 },
  { id: "t-village", groupId: "g-place", name: "村落", color: "#9333ea", createdAtMs: 8 },
  { id: "t-pick", groupId: "g-stage", name: "精选", color: "#ea580c", createdAtMs: 9 },
  { id: "t-retake", groupId: "g-stage", name: "待补拍", color: "#64748b", createdAtMs: 10 },
];
const tagId = (name: string) => TAGS.find((tag) => tag.name === name)?.id ?? name;

type Seed = {
  name: string;
  folder: string;
  start: string;
  duration: number | null;
  tags: string[];
  status?: Asset["status"];
  source?: Asset["timeSource"];
  size: number;
  width?: number;
  height?: number;
  codec?: string;
  error?: string;
  thumbnail?: boolean;
  inferred?: boolean;
  favorite?: boolean;
};

const SEEDS: Seed[] = [
  { name: "01_海岸日出_航拍.MP4", folder: "Day 1 · 海岸线", start: "2025-05-10T08:05:10+08:00", duration: 72_000, tags: ["景色", "海岸", "航拍", "精选"], size: 634_000_000, width: 3840, height: 2160, codec: "hevc", favorite: true },
  { name: "02_海岸日出_延时.MOV", folder: "Day 1 · 海岸线", start: "2025-05-10T08:05:55+08:00", duration: 82_000, tags: ["景色", "海岸", "氛围"], size: 1_260_000_000, width: 3840, height: 2160, codec: "prores" },
  { name: "03_浪花拍岸_近景.MOV", folder: "Day 1 · 海岸线", start: "2025-05-10T08:06:12+08:00", duration: 36_000, tags: ["景色", "海岸"], size: 498_000_000, width: 3840, height: 2160, codec: "prores" },
  { name: "04_浪花_慢动作.MP4", folder: "Day 1 · 海岸线", start: "2025-05-10T08:07:20+08:00", duration: 48_000, tags: ["景色", "海岸", "氛围"], size: 188_000_000, source: "file_created" },
  { name: "05_礁石上的海鸥.MP4", folder: "Day 1 · 海岸线", start: "2025-05-10T08:12:00+08:00", duration: 28_000, tags: ["景色", "海岸"], size: 102_000_000, width: 1920, height: 1080 },
  { name: "06_沙滩行走_跟拍.MP4", folder: "Day 1 · 海岸线", start: "2025-05-10T08:26:30+08:00", duration: 54_000, tags: ["人物", "海岸"], size: 203_000_000 },
  { name: "07_朋友看海_抓拍.MOV", folder: "Day 1 · 海岸线", start: "2025-05-10T08:30:00+08:00", duration: 41_000, tags: ["人物", "海岸", "待补拍"], size: 311_000_000, width: 3840, height: 2160, codec: "prores" },
  { name: "08_海边咖啡_空镜.MP4", folder: "Day 1 · 海岸线", start: "2025-05-10T08:45:00+08:00", duration: 62_000, tags: ["氛围", "海岸", "精选"], size: 164_000_000 },
  { name: "09_遗失的素材.MP4", folder: "Day 1 · 海岸线", start: "2025-05-10T09:00:00+08:00", duration: 30_000, tags: ["景色", "海岸"], size: 95_000_000, status: "missing" },
  { name: "损坏的短片.avi", folder: "Day 1 · 海岸线", start: "2025-05-10T09:05:00+08:00", duration: null, tags: [], status: "invalid", source: "file_modified", size: 17_400_000, error: "无法读取视频索引：moov atom not found", thumbnail: false },
  { name: "Day2_晨雾山谷_航拍.MP4", folder: "Day 2 · 山路", start: "2025-05-11T06:50:00+08:00", duration: 145_000, tags: ["景色", "山路", "航拍", "精选"], size: 905_000_000, width: 3840, height: 2160, codec: "hevc" },
  { name: "Day2_溪流_慢门.MOV", folder: "Day 2 · 山路", start: "2025-05-11T06:51:10+08:00", duration: 70_000, tags: ["景色", "山路", "氛围"], size: 720_000_000, width: 3840, height: 2160, codec: "prores" },
  { name: "Day2_云开雾散_延时.MOV", folder: "Day 2 · 山路", start: "2025-05-11T06:53:00+08:00", duration: 245_000, tags: ["景色", "山路", "氛围", "精选"], size: 1_540_000_000, width: 3840, height: 2160, codec: "prores", favorite: true },
  { name: "Day2_徒步背影_人物.MP4", folder: "Day 2 · 山路", start: "2025-05-11T07:40:00+08:00", duration: 55_000, tags: ["人物", "山路"], size: 212_000_000 },
  { name: "Day2_山腰休息_花絮.MOV", folder: "Day 2 · 山路", start: "2025-05-11T07:44:20+08:00", duration: 42_000, tags: ["人物", "山路", "氛围"], size: 286_000_000 },
  { name: "Day2_山顶合照_人物.MP4", folder: "Day 2 · 山路", start: "2025-05-11T10:25:00+08:00", duration: 33_000, tags: ["人物", "山路", "精选"], size: 127_000_000 },
  { name: "Day2_草地野餐_航拍.MP4", folder: "Day 2 · 山路", start: "2025-05-11T10:28:00+08:00", duration: 60_000, tags: ["景色", "山路", "航拍", "美食"], size: 350_000_000 },
  { name: "Day3_红顶小屋_空镜.MP4", folder: "Day 3 · 村落", start: "2025-05-12T07:10:00+08:00", duration: 48_000, tags: ["景色", "村落"], size: 151_000_000 },
  { name: "Day3_渔港早晨_航拍.MP4", folder: "Day 3 · 村落", start: "2025-05-12T07:14:00+08:00", duration: 78_000, tags: ["景色", "村落", "海岸", "航拍", "精选"], size: 501_000_000, width: 3840, height: 2160, codec: "hevc" },
  { name: "Day3_手工面包_特写.MOV", folder: "Day 3 · 村落", start: "2025-05-12T08:02:00+08:00", duration: 52_000, tags: ["美食", "村落", "精选"], size: 304_000_000 },
  { name: "Day3_咖啡馆_氛围.MP4", folder: "Day 3 · 村落", start: "2025-05-12T08:15:00+08:00", duration: 64_000, tags: ["氛围", "村落", "美食"], size: 176_000_000 },
  { name: "Day3_老乡交谈_人物.MP4", folder: "Day 3 · 村落", start: "2025-05-12T09:20:00+08:00", duration: 120_000, tags: ["人物", "村落", "待补拍"], size: 405_000_000 },
  { name: "Day3_返程公路_车窗.MP4", folder: "Day 3 · 村落", start: "2025-05-12T14:20:00+08:00", duration: 87_000, tags: ["景色", "山路", "氛围"], size: 236_000_000, source: "file_modified" },
  { name: "Day3_路边随手拍.MP4", folder: "Day 3 · 村落", start: "2025-05-12T14:35:00+08:00", duration: 32_000, tags: [], size: 92_000_000, source: "file_created", inferred: true },
  { name: "Day1_海岸日落_照片.jpg", folder: "Day 1 · 海岸线", start: "2025-05-10T08:06:05+08:00", duration: null, tags: ["景色", "海岸", "精选"], size: 6_400_000, width: 4000, height: 3000, codec: "jpeg", favorite: true },
  { name: "Day1_浪声环境录音.m4a", folder: "Day 1 · 海岸线", start: "2025-05-10T08:06:25+08:00", duration: 48_000, tags: ["氛围", "海岸"], size: 1_100_000, codec: "aac", favorite: true },
  { name: "Day2_山顶合照_照片.jpg", folder: "Day 2 · 山路", start: "2025-05-11T10:25:30+08:00", duration: null, tags: ["人物", "山路", "精选"], size: 7_200_000, width: 6000, height: 4000, codec: "jpeg" },
  { name: "Day2_现场风声.m4a", folder: "Day 2 · 山路", start: "2025-05-11T06:50:30+08:00", duration: 95_000, tags: ["氛围", "山路"], size: 2_300_000, codec: "aac" },
  { name: "Day3_红顶小屋_照片.jpg", folder: "Day 3 · 村落", start: "2025-05-12T07:10:20+08:00", duration: null, tags: ["景色", "村落", "精选"], size: 5_800_000, width: 4800, height: 3200, codec: "jpeg", favorite: true },
  { name: "Day3_面包店环境声.wav", folder: "Day 3 · 村落", start: "2025-05-12T08:02:10+08:00", duration: 64_000, tags: ["氛围", "美食", "村落"], size: 8_800_000, codec: "pcm_s16le" },
  { name: "Day3_手工面包特写.jpg", folder: "Day 3 · 村落", start: "2025-05-12T08:02:30+08:00", duration: null, tags: ["美食", "村落"], size: 4_900_000, width: 4000, height: 3000, codec: "jpeg" },
];

function mediaTypeForName(name: string): Asset["mediaType"] {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  if (["jpg", "jpeg", "png", "webp", "gif", "bmp", "tif", "tiff", "heic", "heif", "avif"].includes(extension)) {
    return "photo";
  }
  if (["mp3", "wav", "flac", "m4a", "aac", "ogg", "opus", "aiff", "wma"].includes(extension)) {
    return "audio";
  }
  return "video";
}

function laneEnd(asset: Asset): number {
  const start = asset.captureTimeMs as number;
  // Photos stay point markers, but reserve a one-minute visual guard so nearby
  // photos occupy separate lanes rather than overlapping at the same pixel.
  return start + (asset.mediaType === "photo" ? 60_000 : (asset.durationMs ?? 0));
}

function assignLanes(assets: Asset[]): { laneCount: number; lanes: Map<string, number> } {
  const eligible = assets
    .filter(
      (asset) =>
        asset.status === "ready" &&
        asset.captureTimeMs !== null &&
        (asset.mediaType === "photo" || (asset.durationMs ?? 0) > 0),
    )
    .sort((a, b) => {
      const byStart = (a.captureTimeMs ?? 0) - (b.captureTimeMs ?? 0);
      if (byStart !== 0) return byStart;
      const byEnd = laneEnd(b) - laneEnd(a);
      return byEnd !== 0 ? byEnd : a.id.localeCompare(b.id);
    });
  const laneEnds: number[] = [];
  const lanes = new Map<string, number>();
  for (const asset of eligible) {
    const start = asset.captureTimeMs as number;
    const end = laneEnd(asset);
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(end);
    } else {
      laneEnds[lane] = end;
    }
    lanes.set(asset.id, lane);
  }
  return { laneCount: laneEnds.length, lanes };
}

function makeAssets(): Asset[] {
  const base = SEEDS.map((seed, index): Asset => {
    const start = T(seed.start);
    const mediaType = mediaTypeForName(seed.name);
    const isInvalid = seed.status === "invalid";
    return {
      id: `asset-${String(index + 1).padStart(2, "0")}`,
      fingerprint: `mock-fp-${String(index + 1).padStart(2, "0")}`,
      relativePath: `${seed.folder}/${seed.name}`,
      name: seed.name,
      folder: seed.folder,
      fileSize: seed.size,
      captureTimeMs: start,
      captureTimeRaw: seed.source ? null : seed.start,
      timeSource: seed.source ?? "embedded",
      timezoneInferred: seed.inferred ?? false,
      timeOffsetMinutes: 480,
      durationMs: seed.duration,
      width: mediaType === "audio" || isInvalid ? null : (seed.width ?? (mediaType === "photo" ? 4000 : 1920)),
      height: mediaType === "audio" || isInvalid ? null : (seed.height ?? (mediaType === "photo" ? 3000 : 1080)),
      videoCodec: seed.codec ?? (isInvalid ? null : mediaType === "audio" ? "aac" : mediaType === "photo" ? "jpeg" : "h264"),
      mediaType,
      isFavorite: seed.favorite ?? false,
      description: "",
      descriptionSource: "none",
      descriptionUpdatedAtMs: null,
      status: seed.status ?? "ready",
      error: seed.error ?? null,
      thumbnailAvailable: seed.thumbnail ?? (seed.status !== "invalid" && mediaType !== "audio"),
      tagIds: seed.tags.map(tagId),
      laneIndex: null,
      updatedAtMs: UPDATED + index,
    };
  });
  const { lanes } = assignLanes(base);
  for (const asset of base) {
    asset.laneIndex = lanes.get(asset.id) ?? null;
  }
  return base;
}

interface MockProject {
  info: WorkspaceInfo;
  assets: Asset[];
  tags: Tag[];
  groups: TagGroup[];
}

const demoInfo: WorkspaceInfo = {
  id: "mock-iceland",
  name: "冰岛环岛 · 2025",
  path: "D:\\素材库\\冰岛环岛 2025",
  createdAtMs: T("2025-05-10T07:00:00+08:00"),
  lastScannedAtMs: T("2025-05-20T10:00:00+08:00"),
};

const projectSeed = (id: string, name: string, path: string, assetCount: number): MockProject => ({
  info: { id, name, path, createdAtMs: T("2025-05-10T07:00:00+08:00"), lastScannedAtMs: T("2025-05-20T10:00:00+08:00") },
  assets: makeAssets().slice(0, Math.min(assetCount, SEEDS.length)).map((asset) => ({ ...asset })),
  tags: TAGS.map((tag) => ({ ...tag })),
  groups: GROUPS.map((group) => ({ ...group })),
});

const projects = new Map<string, MockProject>();
projects.set(demoInfo.id, projectSeed(demoInfo.id, demoInfo.name, demoInfo.path, 31));
projects.set("mock-kyoto", projectSeed("mock-kyoto", "京都秋行 · 2024", "D:\\素材库\\京都秋行 2024", 18));
projects.set("mock-qinghai", projectSeed("mock-qinghai", "青海湖 · 2024", "E:\\素材库\\青海湖 2024", 12));

let recents: RecentProject[] = [
  { workspaceId: demoInfo.id, name: demoInfo.name, path: demoInfo.path, assetCount: 31, available: true, lastOpenedAtMs: T("2025-05-20T10:00:00+08:00") },
  { workspaceId: "mock-kyoto", name: "京都秋行 · 2024", path: "D:\\素材库\\京都秋行 2024", assetCount: 18, available: true, lastOpenedAtMs: T("2024-11-18T20:10:00+08:00") },
  { workspaceId: "mock-qinghai", name: "青海湖 · 2024", path: "E:\\素材库\\青海湖 2024", assetCount: 12, available: true, lastOpenedAtMs: T("2024-07-26T17:40:00+08:00") },
  { workspaceId: "mock-missing", name: "川西环线 · 2023", path: "F:\\归档\\川西环线 2023", assetCount: 48, available: false, lastOpenedAtMs: T("2023-10-05T18:00:00+08:00") },
];

let activeId: string | null = null;
let idCounter = 100;
const thumbnailCache = new Map<string, string | null>();
export let mockCopiedIds: string[] = [];
let mockAiSettings: AiSettingsView = {
  mode: "local",
  provider: "ollama",
  baseUrl: "http://127.0.0.1:11434/v1",
  visionModel: "qwen3-vl:4b",
  audioModel: "",
  outputLanguage: "zh-CN",
  skipDescribed: true,
  apiKeyStored: false,
};
let mockBuiltinDownloaded = false;
let mockBuiltinLoaded = false;
let mockServer: RemoteServerView | null = null;

const initialRecents = (): RecentProject[] => [
  { workspaceId: demoInfo.id, name: demoInfo.name, path: demoInfo.path, assetCount: 31, available: true, lastOpenedAtMs: T("2025-05-20T10:00:00+08:00") },
  { workspaceId: "mock-kyoto", name: "京都秋行 · 2024", path: "D:\\素材库\\京都秋行 2024", assetCount: 18, available: true, lastOpenedAtMs: T("2024-11-18T20:10:00+08:00") },
  { workspaceId: "mock-qinghai", name: "青海湖 · 2024", path: "E:\\素材库\\青海湖 2024", assetCount: 12, available: true, lastOpenedAtMs: T("2024-07-26T17:40:00+08:00") },
  { workspaceId: "mock-missing", name: "川西环线 · 2023", path: "F:\\归档\\川西环线 2023", assetCount: 48, available: false, lastOpenedAtMs: T("2023-10-05T18:00:00+08:00") },
];

/** Reset the in-memory demo data. Used by the browser preview and unit tests. */
export function resetMockData(): void {
  projects.clear();
  projects.set(demoInfo.id, projectSeed(demoInfo.id, demoInfo.name, demoInfo.path, 31));
  projects.set("mock-kyoto", projectSeed("mock-kyoto", "京都秋行 · 2024", "D:\\素材库\\京都秋行 2024", 18));
  projects.set("mock-qinghai", projectSeed("mock-qinghai", "青海湖 · 2024", "E:\\素材库\\青海湖 2024", 12));
  recents = initialRecents();
  activeId = null;
  idCounter = 100;
  thumbnailCache.clear();
  mockCopiedIds = [];
  mockAiSettings = {
    mode: "local",
    provider: "ollama",
    baseUrl: "http://127.0.0.1:11434/v1",
    visionModel: "qwen3-vl:4b",
    audioModel: "",
    outputLanguage: "zh-CN",
    skipDescribed: true,
    apiKeyStored: false,
  };
  mockBuiltinDownloaded = false;
  mockBuiltinLoaded = false;
  mockServer = null;
}

function snapshotFor(project: MockProject): WorkspaceSnapshot {
  const { laneCount, lanes } = assignLanes(project.assets);
  return {
    workspace: { ...project.info },
    assets: project.assets.map((asset) => ({ ...asset, tagIds: [...asset.tagIds], laneIndex: lanes.get(asset.id) ?? null })),
    tags: project.tags.map((tag) => ({ ...tag })),
    tagGroups: project.groups.map((group) => ({ ...group })),
    laneCount,
  };
}

function requireActive(): MockProject {
  const project = activeId ? projects.get(activeId) : null;
  if (!project) throw new Error("还没有打开项目。");
  return project;
}

function normalise(value: string): string {
  return value.trim().toLocaleLowerCase();
}

function validateName(raw: string, kind: string): string {
  const name = raw.trim();
  if (!name) throw new Error(`${kind}名称不能为空。`);
  if (name.length > 40) throw new Error(`${kind}名称最多 40 个字符。`);
  return name;
}

function validColor(color: string): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(color.trim())) throw new Error("颜色格式不正确。");
  return color.trim().toLowerCase();
}

function now(): number {
  return Date.now();
}

function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

function touchRecent(id: string): void {
  recents = recents.map((record) =>
    record.workspaceId === id ? { ...record, lastOpenedAtMs: now() } : record,
  );
  recents.sort((a, b) => b.lastOpenedAtMs - a.lastOpenedAtMs);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function thumbSvg(asset: Asset): string {
  const hash = [...asset.id].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const names = asset.tagIds.map((id) => TAGS.find((tag) => tag.id === id)?.name);
  let palette: string[];
  let scene: "coast" | "mountain" | "village" | "table";
  if (names.includes("海岸")) {
    palette = ["#123554", "#3E7C9C", "#F2B778", "#0A3048", "#16506A", "#061D2C"];
    scene = "coast";
  } else if (names.includes("村落")) {
    palette = ["#28423F", "#8E9C74", "#FFD596", "#344A35", "#50684D", "#102521"];
    scene = "village";
  } else if (names.includes("山路")) {
    palette = ["#53848A", "#A5C0B5", "#FFE1B3", "#274D41", "#3E6B56", "#12302A"];
    scene = "mountain";
  } else if (names.includes("美食")) {
    palette = ["#61382A", "#C48254", "#FFE0A3", "#5E2D24", "#844731", "#2A1712"];
    scene = "table";
  } else {
    palette = ["#315B63", "#91B6AF", "#FFE0A3", "#244B46", "#3B6860", "#102C29"];
    scene = "mountain";
  }
  if (hash % 3 === 0) palette = [palette[1], palette[0], palette[2], palette[4], palette[3], palette[5]];
  const sunX = 100 + (hash % 260);
  const sunY = 56 + (hash % 34);
  let foreground = "";
  if (scene === "coast") {
    foreground = `<rect y="168" width="480" height="102" fill="${palette[4]}"/><path d="M0 186 Q40 176 80 186 T160 186 T240 186 T320 186 T400 186 T480 186 V196 H0Z" fill="#D5E8E6" opacity=".42"/><path d="M0 211 Q60 198 120 211 T240 211 T360 211 T480 211 V270 H0Z" fill="${palette[5]}" opacity=".84"/><path d="M318 270 L348 170 L372 148 L396 166 L430 270Z" fill="${palette[3]}"/>`;
  } else if (scene === "village") {
    foreground = `<path d="M0 211 Q90 177 195 198 T360 183 T480 201 V270 H0Z" fill="${palette[3]}"/><g fill="${palette[4]}"><rect x="98" y="157" width="56" height="50"/><path d="M88 161 L126 128 L164 161Z" fill="${palette[2]}" opacity=".86"/><rect x="114" y="175" width="16" height="32" fill="${palette[5]}"/><rect x="318" y="147" width="60" height="56"/><path d="M306 151 L348 115 L390 151Z" fill="${palette[2]}" opacity=".85"/><rect x="338" y="171" width="14" height="32" fill="${palette[5]}"/></g>`;
  } else if (scene === "table") {
    foreground = `<rect x="72" y="142" width="250" height="90" rx="45" fill="${palette[3]}"/><rect x="88" y="151" width="218" height="72" rx="36" fill="${palette[2]}" opacity=".34"/><circle cx="187" cy="187" r="34" fill="${palette[4]}"/><circle cx="350" cy="172" r="24" fill="${palette[2]}" opacity=".55"/><path d="M378 219 h70" stroke="${palette[2]}" stroke-width="8" stroke-linecap="round" opacity=".5"/>`;
  } else {
    foreground = `<path d="M0 232 L102 126 L168 190 L264 96 L371 199 L426 153 L480 200 V270 H0Z" fill="${palette[4]}"/><path d="M0 251 L144 162 L228 225 L310 161 L480 235 V270 H0Z" fill="${palette[3]}"/><path d="M264 96 L285 121 L267 119 L257 127 L241 122Z" fill="#EEF7F2" opacity=".8"/>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270" viewBox="0 0 480 270"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${palette[0]}"/><stop offset=".68" stop-color="${palette[1]}"/><stop offset="1" stop-color="${palette[2]}"/></linearGradient><radialGradient id="v" cx=".5" cy=".4" r=".7"><stop stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></radialGradient></defs><rect width="480" height="270" fill="url(#g)"/><circle cx="${sunX}" cy="${sunY}" r="${26 + (hash % 15)}" fill="${palette[2]}" opacity=".9"/>${foreground}<rect width="480" height="270" fill="url(#v)"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function snapshotDelay(project: MockProject): WorkspaceSnapshot {
  project.info.lastScannedAtMs = now();
  const record = recents.find((item) => item.workspaceId === project.info.id);
  if (record) record.assetCount = project.assets.length;
  return snapshotFor(project);
}

export const mockApi = {
  async listRecentProjects(): Promise<RecentProject[]> {
    return recents.map((record) => ({ ...record }));
  },
  async forgetRecentProject(path: string): Promise<void> {
    recents = recents.filter((record) => record.path !== path);
  },
  async openWorkspace(path: string): Promise<WorkspaceSnapshot> {
    const record = recents.find((item) => item.path === path);
    if (!record) throw new Error("找不到这个工作区。");
    const project = projects.get(record.workspaceId);
    if (!project) throw new Error("这个工作区当前不可用。");
    activeId = project.info.id;
    touchRecent(activeId);
    return snapshotFor(project);
  },
  async createWorkspace(parent: string, name: string): Promise<WorkspaceSnapshot> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("请给项目起一个名字。");
    const id = nextId("mock-workspace");
    const path = `${parent.replace(/[\\/]+$/, "")}\\${trimmed}`;
    if (recents.some((record) => record.path === path)) throw new Error("同名文件夹已经存在，请换一个名称。");
    const project: MockProject = {
      info: { id, name: trimmed, path, createdAtMs: now(), lastScannedAtMs: null },
      assets: [],
      tags: [],
      groups: [],
    };
    projects.set(id, project);
    recents = [{ workspaceId: id, name: trimmed, path, assetCount: 0, available: true, lastOpenedAtMs: now() }, ...recents];
    activeId = id;
    return snapshotFor(project);
  },
  async closeWorkspace(): Promise<RecentProject[]> {
    activeId = null;
    return recents.map((record) => ({ ...record }));
  },
  async currentSnapshot(): Promise<WorkspaceSnapshot | null> {
    return activeId ? snapshotFor(requireActive()) : null;
  },
  async runScan(): Promise<WorkspaceSnapshot> {
    const project = requireActive();
    await delay(350);
    return snapshotDelay(project);
  },
  async createTagGroup(input: TagGroupInput): Promise<WorkspaceSnapshot> {
    const project = requireActive();
    const name = validateName(input.name, "标签组");
    if (project.groups.some((group) => normalise(group.name) === normalise(name))) throw new Error("已经有同名的标签组。");
    project.groups.push({ id: nextId("g"), name, color: validColor(input.color), createdAtMs: now() });
    return snapshotFor(project);
  },
  async updateTagGroup(input: TagGroupInput & { id: string }): Promise<WorkspaceSnapshot> {
    const project = requireActive();
    const group = project.groups.find((item) => item.id === input.id);
    if (!group) throw new Error("要修改的标签组不存在。");
    const name = validateName(input.name, "标签组");
    if (project.groups.some((item) => item.id !== group.id && normalise(item.name) === normalise(name))) throw new Error("已经有同名的标签组。");
    group.name = name;
    group.color = validColor(input.color);
    return snapshotFor(project);
  },
  async deleteTagGroup(id: string): Promise<WorkspaceSnapshot> {
    const project = requireActive();
    project.groups = project.groups.filter((group) => group.id !== id);
    for (const tag of project.tags) if (tag.groupId === id) tag.groupId = null;
    return snapshotFor(project);
  },
  async createTag(input: { name: string; color: string; groupId: string | null }): Promise<WorkspaceSnapshot> {
    const project = requireActive();
    const name = validateName(input.name, "标签");
    if (project.tags.some((tag) => normalise(tag.name) === normalise(name))) throw new Error("已经有同名的标签。");
    if (input.groupId && !project.groups.some((group) => group.id === input.groupId)) throw new Error("所选标签组不存在。");
    project.tags.push({ id: nextId("t"), name, color: validColor(input.color), groupId: input.groupId, createdAtMs: now() });
    return snapshotFor(project);
  },
  async updateTag(input: { id: string; name: string; color: string; groupId: string | null }): Promise<WorkspaceSnapshot> {
    const project = requireActive();
    const tag = project.tags.find((item) => item.id === input.id);
    if (!tag) throw new Error("要修改的标签不存在。");
    const name = validateName(input.name, "标签");
    if (project.tags.some((item) => item.id !== tag.id && normalise(item.name) === normalise(name))) throw new Error("已经有同名的标签。");
    if (input.groupId && !project.groups.some((group) => group.id === input.groupId)) throw new Error("所选标签组不存在。");
    tag.name = name;
    tag.color = validColor(input.color);
    tag.groupId = input.groupId;
    return snapshotFor(project);
  },
  async deleteTag(id: string): Promise<WorkspaceSnapshot> {
    const project = requireActive();
    project.tags = project.tags.filter((tag) => tag.id !== id);
    for (const asset of project.assets) asset.tagIds = asset.tagIds.filter((tagId) => tagId !== id);
    return snapshotFor(project);
  },
  async updateAssetTags(input: UpdateAssetTagsInput): Promise<WorkspaceSnapshot> {
    const project = requireActive();
    for (const assetId of input.assetIds) {
      const asset = project.assets.find((item) => item.id === assetId);
      if (!asset) throw new Error("所选的素材已不存在，请刷新项目。");
      asset.tagIds = asset.tagIds.filter((tagId) => !input.removeTagIds.includes(tagId));
      for (const tagId of input.addTagIds) {
        if (project.tags.some((tag) => tag.id === tagId) && !asset.tagIds.includes(tagId)) asset.tagIds.push(tagId);
      }
    }
    return snapshotFor(project);
  },
  async setAssetFavorite(id: string, favorite: boolean): Promise<WorkspaceSnapshot> {
    const project = requireActive();
    const asset = project.assets.find((item) => item.id === id);
    if (!asset) throw new Error("要收藏的素材已不存在，请刷新项目。");
    asset.isFavorite = favorite;
    return snapshotFor(project);
  },
  async renameAsset(id: string, newFileName: string): Promise<WorkspaceSnapshot> {
    const project = requireActive();
    const asset = project.assets.find((item) => item.id === id);
    if (!asset) throw new Error("要重命名的素材已不存在，请刷新项目。");
    const trimmed = newFileName.trim();
    if (!trimmed) throw new Error("文件名不能为空。");
    if (trimmed.length > 200) throw new Error("文件名最多 200 个字符。");
    if (trimmed === "." || trimmed === ".." || /[\\/:*?"<>|]/.test(trimmed) || trimmed.endsWith(".") || trimmed.endsWith(" ")) {
      throw new Error("文件名包含无效字符或结尾。");
    }
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(trimmed)) {
      throw new Error("这个名称是 Windows 保留名称，请换一个。");
    }
    const oldExtension = asset.name.split(".").pop() ?? "";
    const newExtension = trimmed.split(".").pop() ?? "";
    if (oldExtension.toLowerCase() !== newExtension.toLowerCase()) {
      throw new Error("重命名时不能更改文件扩展名，否则会改变素材类型。");
    }
    if (trimmed === asset.name) return snapshotFor(project);
    const nextPath = `${asset.folder}/${trimmed}`;
    if (
      project.assets.some(
        (item) =>
          item.id !== id &&
          item.relativePath.toLowerCase() === nextPath.toLowerCase(),
      )
    ) {
      throw new Error("同一文件夹里已经有同名文件，请换一个名字。");
    }
    asset.name = trimmed;
    asset.relativePath = nextPath;
    asset.updatedAtMs = now();
    return snapshotFor(project);
  },
  async copyAssetsToClipboard(ids: string[]): Promise<number> {
    const project = requireActive();
    if (ids.length === 0) throw new Error("请先选择要复制的素材。");
    const unique = [...new Set(ids)];
    let count = 0;
    const copied: string[] = [];
    for (const id of unique) {
      const asset = project.assets.find((item) => item.id === id);
      if (!asset) continue;
      if (asset.status === "missing") throw new Error(`素材当前不可用：${asset.name}`);
      count += 1;
      copied.push(id);
    }
    if (count === 0) throw new Error("没有可以复制的素材。");
    mockCopiedIds = copied;
    return count;
  },
  async resolveAssetPaths(ids: string[]): Promise<string[]> {
    const project = requireActive();
    if (ids.length === 0) throw new Error("请先选择要拖出的素材。");
    const paths: string[] = [];
    for (const id of [...new Set(ids)]) {
      const asset = project.assets.find((item) => item.id === id);
      if (!asset) continue;
      if (asset.status === "missing") {
        throw new Error(`素材当前不可用：${asset.name}`);
      }
      paths.push(`${project.info.path}/${asset.relativePath}`);
    }
    if (paths.length === 0) throw new Error("没有可以拖出的素材。");
    return paths;
  },
  async openAsset(id: string): Promise<void> {
    const project = requireActive();
    const asset = project.assets.find((item) => item.id === id);
    if (!asset) throw new Error("找不到这个素材。");
    if (asset.status === "missing") throw new Error("这个素材当前不可用。");
  },
  async revealAsset(): Promise<void> {
    requireActive();
  },
  async openWorkspaceFolder(): Promise<void> {
    requireActive();
  },
  async readThumbnail(assetId: string): Promise<string | null> {
    const project = requireActive();
    const asset = project.assets.find((item) => item.id === assetId);
    if (!asset || !asset.thumbnailAvailable) return null;
    if (!thumbnailCache.has(assetId)) thumbnailCache.set(assetId, thumbSvg(asset));
    return thumbnailCache.get(assetId) ?? null;
  },
  async rebuildThumbnail(id: string): Promise<WorkspaceSnapshot> {
    const project = requireActive();
    const asset = project.assets.find((item) => item.id === id);
    if (!asset) throw new Error("找不到这个素材。");
    if (asset.mediaType === "audio") throw new Error("音频素材没有缩略图。");
    asset.thumbnailAvailable = true;
    asset.updatedAtMs = now();
    thumbnailCache.delete(id);
    return snapshotFor(project);
  },
  async getAiSettings(): Promise<AiSettingsView> {
    return { ...mockAiSettings };
  },
  async saveAiSettings(input: AiSettingsInput): Promise<AiSettingsView> {
    const { apiKey, ...rest } = input;
    mockAiSettings = {
      ...rest,
      apiKeyStored: mockAiSettings.apiKeyStored || Boolean(apiKey?.trim()),
    };
    return { ...mockAiSettings };
  },
  async clearAiApiKey(): Promise<void> {
    mockAiSettings.apiKeyStored = false;
  },
  async testAiConnection(): Promise<AiConnectionTest> {
    return { latencyMs: 42, model: mockAiSettings.visionModel };
  },
  async setAssetDescription(assetId: string, description: string): Promise<WorkspaceSnapshot> {
    const project = requireActive();
    const asset = project.assets.find((item) => item.id === assetId);
    if (!asset) throw new Error("要编辑描述的素材已不存在。");
    const trimmed = description.trim();
    if ([...trimmed].length > 100) throw new Error("描述最多 100 个字。");
    asset.description = trimmed;
    asset.descriptionSource = trimmed ? "manual" : "none";
    asset.descriptionUpdatedAtMs = now();
    return snapshotFor(project);
  },
  async analyzeAiAsset(assetId: string): Promise<AiAnalysisResult> {
    const project = requireActive();
    const asset = project.assets.find((item) => item.id === assetId);
    if (!asset) throw new Error("所选素材已不存在。");
    if (asset.status !== "ready") throw new Error("这个素材当前不可用或尚未完成扫描。");
    const templates = {
      video: {
        description: "两名旅人沿海岸步道行走，远处是山海；镜头由远景推向中景，时长约 12 秒。",
        groups: [
          ["镜头类型", ["远景", "长镜头"]],
          ["景色", ["山", "海"]],
          ["人物", ["旅人"]],
          ["素材用途", ["B-roll"]],
        ] as [string, string[]][],
      },
      photo: {
        description: "一位老人坐在湖边，背景是雪山和树林，画面为中景，光线平静。",
        groups: [
          ["景色", ["湖泊", "森林"]],
          ["人物", ["老人"]],
          ["素材用途", ["B-roll"]],
        ] as [string, string[]][],
      },
      audio: {
        description: "人物对话，主题是旅行计划；背景有鸟叫、风声和远处水声，属于自然环境音。",
        groups: [
          ["声音类型", ["人物对话", "环境音"]],
          ["对话主题", ["旅行计划"]],
          ["场景", ["鸟叫", "水声", "森林"]],
        ] as [string, string[]][],
      },
    };
    const template = templates[asset.mediaType];
    const tags = template.groups.flatMap(([groupName, names]) =>
      names.map((name) => {
        const existing = project.tags.find((tag) => tag.name.toLocaleLowerCase() === name.toLocaleLowerCase());
        const group = project.groups.find((candidate) => candidate.name.toLocaleLowerCase() === groupName.toLocaleLowerCase());
        const actualGroup = existing?.groupId
          ? project.groups.find((candidate) => candidate.id === existing.groupId)
          : group;
        return {
          name: existing?.name ?? name,
          groupName: actualGroup?.name ?? groupName,
          existingTagId: existing?.id ?? null,
          existingGroupId: actualGroup?.id ?? null,
          isNew: !existing,
        };
      }),
    ).filter((tag) => !tag.existingTagId || !asset.tagIds.includes(tag.existingTagId));
    const preview: string | null = asset.mediaType === "audio" ? null : await mockApi.readThumbnail(assetId);
    const frameTimes = asset.mediaType === "video" ? [0.1, 0.35, 0.6, 0.85].map((f) => Math.round((asset.durationMs ?? 0) * f)) : [0];
    const frames = preview
      ? frameTimes.map((timestampMs) => ({ timestampMs, dataUrl: preview }))
      : [];
    return {
      assetId,
      mediaType: asset.mediaType,
      description: template.description,
      descriptionTruncated: false,
      tags,
      frames,
    };
  },
  async applyAiResults(items: AiApplyItem[]): Promise<WorkspaceSnapshot> {
    const project = requireActive();
    const colors = ["#0d9488", "#2563eb", "#d97706", "#7c3aed"];
    for (const item of items) {
      const asset = project.assets.find((candidate) => candidate.id === item.assetId);
      if (!asset) throw new Error("要应用 AI 结果的素材已不存在。");
      if (item.description !== undefined && item.description !== null) {
        asset.description = item.description.trim();
        asset.descriptionSource = asset.description ? "ai" : "none";
        asset.descriptionUpdatedAtMs = now();
      }
      for (const tag of item.tags) {
        const name = tag.name.trim();
        if (!name) continue;
        let existing = project.tags.find((candidate) => candidate.name.toLocaleLowerCase() === name.toLocaleLowerCase());
        if (!existing) {
          let group = tag.groupName
            ? project.groups.find((candidate) => candidate.name.toLocaleLowerCase() === tag.groupName.toLocaleLowerCase())
            : undefined;
          if (!group && tag.groupName) {
            group = { id: `g-ai-${idCounter++}`, name: tag.groupName, color: colors[idCounter % colors.length], createdAtMs: now() };
            project.groups.push(group);
          }
          existing = { id: `t-ai-${idCounter++}`, groupId: group?.id ?? null, name, color: colors[idCounter % colors.length], createdAtMs: now() };
          project.tags.push(existing);
        }
        if (!asset.tagIds.includes(existing.id)) asset.tagIds.push(existing.id);
      }
      asset.updatedAtMs = now();
    }
    return snapshotFor(project);
  },
  async getBuiltinModelStatus(): Promise<BuiltinModelStatus> {
    return {
      engineAvailable: true,
      message: null,
      vision: { alias: "qwen3.5-4b", role: "vision", sizeMb: 3100, cached: mockBuiltinDownloaded, loaded: mockBuiltinLoaded, inputModalities: "text,image", task: "vision-language-chat" },
      audio: { alias: "whisper-base", role: "audio", sizeMb: 205, cached: mockBuiltinDownloaded, loaded: mockBuiltinLoaded, inputModalities: "audio", task: "automatic-speech-recognition" },
      providers: ["CPU"],
      active: mockBuiltinLoaded,
    };
  },
  async downloadBuiltinModels(): Promise<BuiltinModelStatus> {
    mockBuiltinDownloaded = true;
    return mockApi.getBuiltinModelStatus();
  },
  async loadBuiltinModels(): Promise<BuiltinModelStatus> {
    if (!mockBuiltinDownloaded) throw new Error("推荐模型尚未下载完整。");
    mockBuiltinLoaded = true;
    mockAiSettings = {
      ...mockAiSettings,
      mode: "local",
      provider: "foundry-local",
      baseUrl: "builtin://foundry-local",
      visionModel: "qwen3.5-4b",
      audioModel: "whisper-base",
    };
    return mockApi.getBuiltinModelStatus();
  },
  async unloadBuiltinModels(): Promise<void> {
    mockBuiltinLoaded = false;
  },
  async checkForUpdates(): Promise<UpdateCheck> {
    return { currentVersion: "0.4.0", latestVersion: "0.4.0", available: false, releaseUrl: null, notes: null, assetName: null, assetUrl: null, assetSize: null, digest: null };
  },
  async downloadUpdate(): Promise<string> {
    throw new Error("浏览器演示模式不会下载更新。");
  },
  async installUpdateAndRestart(): Promise<void> {
    throw new Error("浏览器演示模式不会安装更新。");
  },
  async openExternalUrl(): Promise<void> {
    throw new Error("浏览器演示模式不会打开外部链接。");
  },
  async startRemoteServer(port: number): Promise<RemoteServerView> {
    mockServer = { running: true, port, hostname: "Browser demo", addresses: [`127.0.0.1:${port}`], pending: [], clients: [], revision: 0, lastActivityAtMs: null };
    return mockServer;
  },
  async stopRemoteServer(): Promise<RemoteServerView> {
    mockServer = null;
    return { running: false, port: null, hostname: "Browser demo", addresses: [], pending: [], clients: [], revision: 0, lastActivityAtMs: null };
  },
  async getRemoteServerState(): Promise<RemoteServerView> {
    return mockServer ?? { running: false, port: null, hostname: "Browser demo", addresses: [], pending: [], clients: [], revision: 0, lastActivityAtMs: null };
  },
  async approveRemoteRequest(): Promise<RemoteServerView> {
    return mockApi.getRemoteServerState();
  },
  async getRemotePeerSnapshots(): Promise<RemotePeerSnapshotView[]> {
    return [];
  },
  async remoteConnect(): Promise<string> {
    throw new Error("浏览器演示模式不会连接远程服务器。");
  },
  async remotePollRequest(): Promise<RemotePollResult> {
    return { status: "pending", token: null };
  },
  async remoteFetchSnapshot(): Promise<WorkspaceSnapshot> {
    throw new Error("浏览器演示模式不会连接远程服务器。");
  },
  async remoteRequestMerge(): Promise<string> {
    throw new Error("浏览器演示模式不会连接远程服务器。");
  },
  async remotePushSnapshot(): Promise<RemoteMergeResult> {
    throw new Error("浏览器演示模式不会连接远程服务器。");
  },
};
