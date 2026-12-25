import type {
  Asset,
  RemotePeerSnapshotView,
  Tag,
  TagGroup,
  WorkspaceSnapshot,
} from "../types";

export interface RemoteOverlay {
  assets: Asset[];
  tags: Tag[];
  tagGroups: TagGroup[];
  laneCount: number;
}

function mediaKey(asset: Asset): string {
  return `${asset.fingerprint}\u0000${asset.fileSize}`;
}

/**
 * Build a display-only overlay from the current local snapshot and trusted
 * remote snapshots. Remote records never enter the local database and cannot
 * be edited through local tag operations. Identical media (same content
 * fingerprint and size) is shown only once, using the local record.
 */
export function buildRemoteOverlay(
  local: WorkspaceSnapshot | null,
  clientSnapshot: WorkspaceSnapshot | null,
  clientHost: string,
  serverPeers: RemotePeerSnapshotView[],
): RemoteOverlay {
  if (!local) return { assets: [], tags: [], tagGroups: [], laneCount: 0 };
  if (!clientSnapshot && !serverPeers.length) {
    return { assets: [], tags: [], tagGroups: [], laneCount: local.laneCount };
  }
  const assets: Asset[] = [];
  const tags: Tag[] = [];
  const tagGroups: TagGroup[] = [];
  const seen = new Set(local.assets.map(mediaKey));
  let laneOffset = local.laneCount;

  const addSource = (
    snapshot: WorkspaceSnapshot,
    prefix: string,
    peerId: string,
    hostname: string,
  ) => {
    const offset = laneOffset;
    laneOffset += snapshot.laneCount;
    const tagPrefix = `${prefix}:tag:`;
    const groupPrefix = `${prefix}:group:`;
    for (const asset of snapshot.assets) {
      const key = mediaKey(asset);
      if (seen.has(key)) continue;
      seen.add(key);
      assets.push({
        ...asset,
        id: `${prefix}:${asset.id}`,
        tagIds: asset.tagIds.map((id) => `${tagPrefix}${id}`),
        laneIndex: asset.laneIndex === null ? null : asset.laneIndex + offset,
        remote: { peerId, hostname },
      });
    }
    tags.push(
      ...snapshot.tags.map((tag) => ({
        ...tag,
        id: `${tagPrefix}${tag.id}`,
        groupId: tag.groupId === null ? null : `${groupPrefix}${tag.groupId}`,
      })),
    );
    tagGroups.push(
      ...snapshot.tagGroups.map((group) => ({
        ...group,
        id: `${groupPrefix}${group.id}`,
      })),
    );
  };

  if (clientSnapshot) {
    addSource(
      clientSnapshot,
      `remote-client-${clientSnapshot.workspace.id}`,
      "remote-server",
      clientHost || clientSnapshot.workspace.name,
    );
  }
  for (const peer of serverPeers) {
    addSource(
      peer.snapshot,
      `remote-peer-${peer.peerId}`,
      peer.peerId,
      peer.hostname,
    );
  }

  return { assets, tags, tagGroups, laneCount: laneOffset };
}
