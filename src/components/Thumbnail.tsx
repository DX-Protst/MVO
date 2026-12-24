import { AudioLines, Film, Image as ImageIcon, ImageOff } from "lucide-react";
import { useEffect, useState } from "react";

import { api } from "../lib/api";
import type { Asset } from "../types";

const thumbnailCache = new Map<string, string | null>();
const MAX_CACHE_ENTRIES = 220;
const loadingThumbnails = new Map<string, Promise<string | null>>();

// The grid, timeline and inspector can mount the same frame together.
// Share one native read and remove its promise once the normal cache takes over.
function requestThumbnail(key: string, id: string) {
  const existing = loadingThumbnails.get(key);
  if (existing) return existing;
  const request = api.readThumbnail(id)
    .catch(() => null)
    .then(value => {
      remember(key, value);
      loadingThumbnails.delete(key);
      return value;
    });
  loadingThumbnails.set(key, request);
  return request;
}

function remember(key: string, value: string | null) {
  thumbnailCache.delete(key);
  thumbnailCache.set(key, value);
  while (thumbnailCache.size > MAX_CACHE_ENTRIES) {
    const oldest = thumbnailCache.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    thumbnailCache.delete(oldest);
  }
}

export function useThumbnail(asset: Asset, workspaceId: string) {
  const key = `${workspaceId}:${asset.id}:${asset.updatedAtMs}`;
  const [url, setUrl] = useState<string | null>(() => thumbnailCache.get(key) ?? null);
  const [loading, setLoading] = useState(
    asset.thumbnailAvailable && !thumbnailCache.has(key),
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    if (!asset.thumbnailAvailable) {
      setUrl(null);
      setLoading(false);
      return () => {
        active = false;
      };
    }
    if (thumbnailCache.has(key)) {
      const cached = thumbnailCache.get(key) ?? null;
      setUrl(cached);
      setLoading(false);
      return () => {
        active = false;
      };
    }
    setUrl(null);
    setLoading(true);
    requestThumbnail(key, asset.id).then(value => {
      if (active) {
        setUrl(value);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [asset.id, asset.thumbnailAvailable, key]);

  return {
    url,
    loading,
    failed: failed || (!loading && !url),
    markFailed: () => setFailed(true),
  };
}

interface ThumbnailProps {
  asset: Asset;
  workspaceId: string;
  alt?: string;
  className?: string;
}

export function Thumbnail({
  asset,
  workspaceId,
  alt = "",
  className = "",
}: ThumbnailProps) {
  const { url, loading, failed, markFailed } = useThumbnail(asset, workspaceId);
  if (!asset.thumbnailAvailable || failed || (!url && !loading)) {
    const PlaceholderIcon = asset.status === "missing"
      ? ImageOff
      : asset.mediaType === "audio"
        ? AudioLines
        : asset.mediaType === "photo"
          ? ImageIcon
          : Film;
    return (
      <div
        className={`thumbnail-placeholder media-placeholder media-${asset.mediaType} ${className}`}
        aria-hidden="true"
      >
        <PlaceholderIcon size={22} />
      </div>
    );
  }
  if (!url) {
    return (
      <div className={`thumbnail-placeholder is-loading ${className}`} aria-hidden="true">
        <span className="skeleton-line" />
      </div>
    );
  }
  return (
    <img
      className={`thumbnail-image ${className}`}
      src={url}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={markFailed}
    />
  );
}
