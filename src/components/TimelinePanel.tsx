import {
  ChevronLeft,
  ChevronRight,
  Cloud,
  Clock3,
  Maximize2,
  MoveHorizontal,
  Star,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { createPortal } from "react-dom";

import { tagsById as makeTagsById, timelineEligible } from "../lib/filtering";
import { buildRemoteOverlay } from "../lib/remote";
import {
  formatDateTimeSeconds,
  formatDuration,
  formatFileSize,
  mediaTypeLabel,
} from "../lib/format";
import {
  clipRuler,
  buildTicks,
  clampScrollLeft,
  clampZoom,
  fitMsPerPixel,
  maxZoomForWidth,
  TIMELINE_EDGE_PADDING_PX,
  TIMELINE_LABEL_WIDTH,
  TIMELINE_ROW_GAP,
  TIMELINE_ROW_HEIGHT,
  timelineDomain,
  timelineLanesHeight,
  timelineRowTop,
  visibleTimeRange,
} from "../lib/timelineMath";
import { useAppStore } from "../store";
import { useRemoteStore } from "../remoteStore";
import type { Asset } from "../types";
import { MediaKindIcon } from "./MediaKind";
import { TagPill } from "./Primitives";
import { Thumbnail } from "./Thumbnail";

const RULER_HEIGHT = 48;
const LANE_STRIDE = TIMELINE_ROW_HEIGHT + TIMELINE_ROW_GAP;
const TIMELINE_BOTTOM_PADDING = 10;

interface TimelinePanelProps {
  visibleIds: Set<string>;
}

export function TimelinePanel({ visibleIds }: TimelinePanelProps) {
  const snapshot = useAppStore((state) => state.snapshot);
  const remoteClientSnapshot = useRemoteStore((state) => state.client.snapshot);
  const remoteClientHost = useRemoteStore(
    (state) => state.client.snapshot?.workspace.name ?? state.client.host,
  );
  const remoteServerPeers = useRemoteStore((state) => state.serverPeerSnapshots);
  const selectedIds = useAppStore((state) => state.selectedIds);
  const selectFromTimeline = useAppStore((state) => state.selectFromTimeline);
  const toggleSelection = useAppStore((state) => state.toggleSelection);
  const setSelection = useAppStore((state) => state.setSelection);
  const openAsset = useAppStore((state) => state.openAsset);
  const timelineHeight = useAppStore((state) => state.timelineHeight);
  const setTimelineHeight = useAppStore((state) => state.setTimelineHeight);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pendingAnchorRef = useRef<{ timeMs: number; localX: number } | null>(null);
  const dragStateRef = useRef<{ startY: number; startHeight: number } | null>(null);
  const panStateRef = useRef<{
    pointerId: number;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  } | null>(null);
  const suppressFitUntilRef = useRef(0);
  const suppressSelectUntilRef = useRef(0);
  const marqueeRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
    moved: boolean;
    baseSelection: string[];
    clickAssetId: string | null;
  } | null>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [scroll, setScroll] = useState({ left: 0, top: 0 });
  // Scroll events can fire several times per frame; fold them into one state
  // update per animation frame so a pan does not re-render the panel (and all
  // clip rulers) more often than the screen can paint.
  const scrollFrameRef = useRef(0);
  const [zoom, setZoom] = useState(1);
  const [dragging, setDragging] = useState(false);
  const [panning, setPanning] = useState(false);
  const [marquee, setMarquee] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [photoPreview, setPhotoPreview] = useState<{
    assetId: string;
    left: number;
    top: number;
  } | null>(null);
  const [remotePreview, setRemotePreview] = useState<{
    assetId: string;
    left: number;
    top: number;
  } | null>(null);

  const remoteOverlay = useMemo(
    () =>
      buildRemoteOverlay(
        snapshot,
        remoteClientSnapshot,
        remoteClientHost,
        remoteServerPeers,
      ),
    [snapshot, remoteClientSnapshot, remoteClientHost, remoteServerPeers],
  );
  const assets = useMemo(
    () => [...(snapshot?.assets ?? []), ...remoteOverlay.assets],
    [snapshot?.assets, remoteOverlay.assets],
  );
  const eligible = useMemo(() => assets.filter(timelineEligible), [assets]);
  const domain = useMemo(() => timelineDomain(eligible), [eligible]);
  const tagMap = useMemo(
    () => makeTagsById([...(snapshot?.tags ?? []), ...remoteOverlay.tags]),
    [snapshot?.tags, remoteOverlay.tags],
  );
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const laneCount = remoteOverlay.laneCount;

  const viewWidth = viewport.width;
  const baseMsPerPixel = domain
    ? fitMsPerPixel(Math.max(240, viewWidth - TIMELINE_LABEL_WIDTH), domain.endMs - domain.startMs)
    : 1;
  const maxZoom = maxZoomForWidth(viewWidth);
  const effectiveZoom = Math.min(zoom, maxZoom);
  // Equal distances on the slider represent equal zoom ratios, even at deep zoom.
  const zoomStops = Math.log2(maxZoom);
  const zoomPosition = Math.log2(effectiveZoom);
  const zoomLabel = `${Math.round(effectiveZoom * 100).toLocaleString("zh-CN")}%`;
  const msPerPixel = baseMsPerPixel / effectiveZoom;
  const timelineContentWidth =
    domain && viewWidth > 0
      ? TIMELINE_LABEL_WIDTH +
        TIMELINE_EDGE_PADDING_PX * 2 +
        (domain.endMs - domain.startMs) / msPerPixel
      : Math.max(viewWidth, TIMELINE_LABEL_WIDTH + TIMELINE_EDGE_PADDING_PX * 2);
  const lanesHeight = timelineLanesHeight(laneCount);
  const laneContentHeight = RULER_HEIGHT + lanesHeight + TIMELINE_BOTTOM_PADDING;
  const totalContentWidth = Math.max(viewWidth, timelineContentWidth);
  const visibleRange =
    domain && viewWidth > 0
      ? // The time area starts TIMELINE_EDGE_PADDING_PX before domain.startMs,
      // so the range visible in the viewport is shifted by that padding and
      // spans everything right of the label column. Passing scroll.left
      // unshifted (and subtracting the padding twice from the width) made the
      // "可视范围" readout drift ahead of what is actually on screen as soon as
      // the timeline was zoomed.
      visibleTimeRange(
        domain,
        scroll.left - TIMELINE_EDGE_PADDING_PX,
        Math.max(120, viewWidth - TIMELINE_LABEL_WIDTH),
        msPerPixel,
      )
      : null;
  const visibleRangeStartMs = visibleRange?.startMs ?? null;
  const visibleRangeEndMs = visibleRange?.endMs ?? null;
  const isPannable = totalContentWidth > viewWidth + 1;
  const maxScrollLeft = Math.max(0, totalContentWidth - viewWidth);
  const canPanLeft = scroll.left > 1;
  const canPanRight = isPannable && scroll.left < maxScrollLeft - 1;

  const ticks = useMemo(() => {
    if (!domain) return { stepMs: 1, ticks: [] };
    // Only materialise ticks near the viewport. At deep zoom the full domain
    // can contain hundreds of thousands of ticks, so capping a full-domain list
    // would leave the visible ruler empty.
    const leftPixel = scroll.left + TIMELINE_LABEL_WIDTH;
    const rightPixel = scroll.left + Math.max(viewport.width, 480);
    const padMs = 160 * msPerPixel;
    const startMs = Math.max(
      domain.startMs,
      domain.startMs +
        (leftPixel - TIMELINE_LABEL_WIDTH - TIMELINE_EDGE_PADDING_PX) * msPerPixel -
        padMs,
    );
    const endMs = Math.min(
      domain.endMs,
      domain.startMs +
        (rightPixel - TIMELINE_LABEL_WIDTH - TIMELINE_EDGE_PADDING_PX) * msPerPixel +
        padMs,
    );
    if (endMs <= startMs) return { stepMs: 1, ticks: [] };
    return buildTicks({ startMs, endMs }, msPerPixel);
  }, [domain, msPerPixel, scroll.left, viewport.width]);

  const visibleClips = useMemo(() => {
    if (!domain) return [];
    const startIndex = Math.max(0, Math.floor((scroll.top - RULER_HEIGHT) / LANE_STRIDE) - 1);
    const endIndex = Math.min(
      laneCount - 1,
      Math.floor(
        (scroll.top + Math.max(viewport.height, 200) - RULER_HEIGHT) / LANE_STRIDE,
      ) + 1,
    );
    const horizontalStart = scroll.left - 180;
    const horizontalEnd = scroll.left + Math.max(viewport.width, 400) + 180;
    const result: {
      asset: Asset;
      x: number;
      width: number;
      lane: number;
      viewStart: number;
      viewEnd: number;
    }[] = [];
    for (const asset of eligible) {
      if ((!asset.remote && !visibleIds.has(asset.id)) || asset.laneIndex === null) continue;
      const lane = asset.laneIndex;
      if (lane < startIndex || lane > endIndex) continue;
      const start = asset.captureTimeMs as number;
      const x =
        TIMELINE_LABEL_WIDTH +
        TIMELINE_EDGE_PADDING_PX +
        (start - domain.startMs) / msPerPixel;
      const width =
        asset.mediaType === "photo"
          ? 0
          : Math.max(3, (asset.durationMs as number) / msPerPixel);
      const hitStart = asset.mediaType === "photo" ? x - 16 : x;
      const hitEnd = asset.mediaType === "photo" ? x + 16 : x + width;
      if (hitEnd < horizontalStart || hitStart > horizontalEnd) continue;
      result.push({ asset, x, width, lane, viewStart: horizontalStart, viewEnd: horizontalEnd });
    }
    return result;
  }, [domain, eligible, laneCount, msPerPixel, scroll, viewport, visibleIds]);

  const visibleLaneIndices = useMemo(() => {
    if (laneCount === 0) return [];
    const start = Math.max(0, Math.floor((scroll.top - RULER_HEIGHT) / LANE_STRIDE) - 1);
    const end = Math.min(
      laneCount - 1,
      Math.floor(
        (scroll.top + Math.max(viewport.height, 200) - RULER_HEIGHT) / LANE_STRIDE,
      ) + 1,
    );
    const indices: number[] = [];
    for (let lane = start; lane <= end; lane += 1) indices.push(lane);
    return indices;
  }, [laneCount, scroll.top, viewport.height]);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const update = () =>
      setViewport({ width: element.clientWidth, height: element.clientHeight });
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [domain]);

  const zoomAt = useCallback(
    (nextZoom: number, anchorLocalX: number) => {
      const element = scrollRef.current;
      if (!element || !domain) return;
      const bounded = clampZoom(nextZoom, maxZoomForWidth(viewWidth));
      if (Math.abs(bounded - effectiveZoom) < 0.0001) return;
      const currentMsPerPixel = baseMsPerPixel / effectiveZoom;
      const timeMs =
        domain.startMs +
        (element.scrollLeft + anchorLocalX - TIMELINE_LABEL_WIDTH - TIMELINE_EDGE_PADDING_PX) *
          currentMsPerPixel;
      pendingAnchorRef.current = { timeMs, localX: anchorLocalX };
      setZoom(bounded);
    },
    [baseMsPerPixel, domain, effectiveZoom, viewWidth],
  );

  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current;
    const element = scrollRef.current;
    if (!anchor || !domain || !element) return;
    const newMsPerPixel = baseMsPerPixel / effectiveZoom;
    const newX =
      TIMELINE_LABEL_WIDTH +
      TIMELINE_EDGE_PADDING_PX +
      (anchor.timeMs - domain.startMs) / newMsPerPixel;
    element.scrollLeft = Math.max(
      0,
      Math.min(element.scrollWidth - element.clientWidth, newX - anchor.localX),
    );
    pendingAnchorRef.current = null;
  }, [effectiveZoom, domain, baseMsPerPixel]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !domain) return;
    const handleWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        const rect = element.getBoundingClientRect();
        const localX = Math.max(
          TIMELINE_LABEL_WIDTH + 6,
          Math.min(element.clientWidth - 6, event.clientX - rect.left),
        );
        const factor = event.deltaY < 0 ? 1.35 : 1 / 1.35;
        zoomAt(effectiveZoom * factor, localX);
        return;
      }
      // Touchpads send horizontal gestures as deltaX. Shift+wheel is the
      // familiar mouse equivalent. Plain vertical wheel continues to scroll
      // tracks, so both axes stay usable.
      if (element.scrollWidth <= element.clientWidth + 1) return;
      const horizontalIntent =
        event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY);
      if (!horizontalIntent) return;
      event.preventDefault();
      const unit =
        event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? element.clientWidth
            : 1;
      const delta =
        event.shiftKey && Math.abs(event.deltaX) < 0.05
          ? event.deltaY
          : Math.abs(event.deltaX) >= 0.05
            ? event.deltaX
            : event.deltaY;
      if (delta === 0) return;
      element.scrollLeft = clampScrollLeft(
        element.scrollLeft + delta * unit,
        element.scrollWidth - element.clientWidth,
      );
    };
    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, [domain, effectiveZoom, zoomAt]);

  useEffect(() => {
    if (!dragging) return;
    const handleMove = (event: globalThis.PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;
      setTimelineHeight(drag.startHeight + drag.startY - event.clientY);
    };
    const handleUp = () => {
      setDragging(false);
      dragStateRef.current = null;
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    document.body.style.cursor = "row-resize";
    document.body.style.userSelect = "none";
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [dragging, setTimelineHeight]);

  const beginResize = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    dragStateRef.current = { startY: event.clientY, startHeight: timelineHeight };
    setDragging(true);
  };

  const resizeWithKeyboard = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setTimelineHeight(timelineHeight + 16);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setTimelineHeight(timelineHeight - 16);
    } else if (event.key === "Home") {
      event.preventDefault();
      setTimelineHeight(170);
    } else if (event.key === "End") {
      event.preventDefault();
      setTimelineHeight(520);
    }
  };

  const zoomTo = (nextZoom: number) => {
    const element = scrollRef.current;
    if (!element || !domain) return;
    const defaultAnchor =
      TIMELINE_LABEL_WIDTH + (element.clientWidth - TIMELINE_LABEL_WIDTH) / 2;
    const minLocal = TIMELINE_LABEL_WIDTH + TIMELINE_EDGE_PADDING_PX;
    const maxLocal = element.clientWidth - 8;
    const currentMsPerPixel = baseMsPerPixel / effectiveZoom;
    const viewStartMs =
      domain.startMs +
      (element.scrollLeft + minLocal - TIMELINE_LABEL_WIDTH - TIMELINE_EDGE_PADDING_PX) *
        currentMsPerPixel;
    const viewEndMs =
      domain.startMs +
      (element.scrollLeft + maxLocal - TIMELINE_LABEL_WIDTH - TIMELINE_EDGE_PADDING_PX) *
        currentMsPerPixel;
    const visible = eligible.filter((asset) => {
      if (!visibleIds.has(asset.id) || asset.captureTimeMs === null) return false;
      const duration = asset.mediaType === "photo" ? 0 : asset.durationMs;
      if (duration === null) return false;
      return (
        asset.captureTimeMs + duration >= viewStartMs &&
        asset.captureTimeMs <= viewEndMs
      );
    });
    const selected =
      selectedIds.length === 1
        ? visible.find((asset) => asset.id === selectedIds[0])
        : undefined;
    const target = selected ?? visible[0];
    let anchor = defaultAnchor;
    if (target && target.captureTimeMs !== null) {
      const targetDuration =
        target.mediaType === "photo" ? 0 : target.durationMs;
      if (targetDuration === null) {
        zoomAt(nextZoom, anchor);
        return;
      }
      const anchorTime = target.captureTimeMs + targetDuration / 2;
      const contentX =
        TIMELINE_LABEL_WIDTH +
        TIMELINE_EDGE_PADDING_PX +
        (anchorTime - domain.startMs) / currentMsPerPixel;
      const localX = contentX - element.scrollLeft;
      if (localX >= minLocal && localX <= maxLocal) anchor = localX;
    }
    zoomAt(nextZoom, anchor);
  };

  const fitAll = () => {
    pendingAnchorRef.current = null;
    setZoom(1);
    if (scrollRef.current) scrollRef.current.scrollLeft = 0;
  };

  const handleScroll = () => {
    if (scrollFrameRef.current) return;
    scrollFrameRef.current = requestAnimationFrame(() => {
      scrollFrameRef.current = 0;
      const element = scrollRef.current;
      if (!element) return;
      const left = element.scrollLeft;
      const top = element.scrollTop;
      setScroll((previous) =>
        previous.left === left && previous.top === top ? previous : { left, top },
      );
      setPhotoPreview(null);
      setRemotePreview(null);
    });
  };

  useEffect(
    () => () => {
      if (scrollFrameRef.current) cancelAnimationFrame(scrollFrameRef.current);
    },
    [],
  );

  const panByPixels = (delta: number) => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollLeft = clampScrollLeft(
      element.scrollLeft + delta,
      element.scrollWidth - element.clientWidth,
    );
  };

  const panPage = (direction: -1 | 1) => {
    const element = scrollRef.current;
    if (!element) return;
    const step = Math.max(120, (element.clientWidth - TIMELINE_LABEL_WIDTH) * 0.65);
    panByPixels(direction * step);
  };

  const beginPan = (event: PointerEvent<HTMLDivElement>) => {
    const element = scrollRef.current;
    if (!element || event.button !== 0 || event.pointerType === "touch") return;
    if (element.scrollWidth <= element.clientWidth + 1) return;
    const target = event.target as Element | null;
    if (target?.closest("button")) return;
    const rect = element.getBoundingClientRect();
    // Never capture the native scrollbar tracks; only the content viewport.
    if (
      event.clientX >= rect.left + element.clientWidth ||
      event.clientY >= rect.top + element.clientHeight
    ) {
      return;
    }
    panStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startScrollLeft: element.scrollLeft,
      moved: false,
    };
    try {
      element.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is best-effort; dragging still works while inside.
    }
    element.focus({ preventScroll: true });
    setPanning(true);
  };

  const movePan = (event: PointerEvent<HTMLDivElement>) => {
    const element = scrollRef.current;
    const pan = panStateRef.current;
    if (!element || !pan || pan.pointerId !== event.pointerId) return;
    const deltaX = event.clientX - pan.startX;
    if (Math.abs(deltaX) > 2) pan.moved = true;
    if (!pan.moved) return;
    element.scrollLeft = clampScrollLeft(
      pan.startScrollLeft - deltaX,
      element.scrollWidth - element.clientWidth,
    );
  };

  const endPan = (event: PointerEvent<HTMLDivElement>) => {
    const element = scrollRef.current;
    const pan = panStateRef.current;
    if (!pan || (element && pan.pointerId !== event.pointerId)) return;
    if (pan.moved) suppressFitUntilRef.current = Date.now() + 350;
    if (element?.hasPointerCapture(pan.pointerId)) {
      element.releasePointerCapture(pan.pointerId);
    }
    panStateRef.current = null;
    setPanning(false);
  };

  const handleTimelineKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const element = scrollRef.current;
    if (!element || element.scrollWidth <= element.clientWidth + 1) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const fraction = event.shiftKey ? 0.8 : 0.3;
    const step = Math.max(
      80,
      (element.clientWidth - TIMELINE_LABEL_WIDTH) * fraction,
    );
    panByPixels((event.key === "ArrowLeft" ? -1 : 1) * step);
  };

  const showPhotoPreviewAt = (asset: Asset, clientX: number, clientY: number) => {
    if (asset.mediaType !== "photo") return;
    setRemotePreview(null);
    const width = 304;
    const height = 350;
    const margin = 12;
    const left = Math.min(
      window.innerWidth - width - margin,
      Math.max(margin, clientX - width / 2),
    );
    const top =
      clientY > window.innerHeight - height - 18
        ? Math.max(margin, clientY - height - 18)
        : Math.min(window.innerHeight - height - margin, clientY + 18);
    setPhotoPreview({ assetId: asset.id, left, top });
  };

  const showRemotePreviewAt = (asset: Asset, clientX: number, clientY: number) => {
    if (!asset.remote) return;
    const width = 328;
    const estimatedHeight = 360;
    const margin = 12;
    const left = Math.min(
      window.innerWidth - width - margin,
      Math.max(margin, clientX - width / 2),
    );
    const preferredBelow = clientY + 18;
    const top =
      preferredBelow + estimatedHeight <= window.innerHeight - margin
        ? preferredBelow
        : Math.max(margin, clientY - estimatedHeight - 18);
    setPhotoPreview(null);
    setRemotePreview({ assetId: asset.id, left, top });
  };

  const beginMarquee = (event: PointerEvent<HTMLDivElement>) => {
    if (!(event.ctrlKey || event.metaKey) || event.button !== 0 || event.altKey) return;
    const element = scrollRef.current;
    if (!element || !domain) return;
    const rect = element.getBoundingClientRect();
    if (
      event.clientX >= rect.left + element.clientWidth ||
      event.clientY >= rect.top + element.clientHeight
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const target = event.target as Element | null;
    const clickAssetId =
      target?.closest("[data-asset-id]")?.getAttribute("data-asset-id") ?? null;
    marqueeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      currentX: event.clientX,
      currentY: event.clientY,
      moved: false,
      baseSelection: selectedIds,
      clickAssetId,
    };
    try {
      element.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is best-effort.
    }
    element.focus({ preventScroll: true });
    setPhotoPreview(null);
    setRemotePreview(null);
    setMarquee(null);
  };

  const moveMarquee = (event: PointerEvent<HTMLDivElement>) => {
    const state = marqueeRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    state.currentX = event.clientX;
    state.currentY = event.clientY;
    const width = Math.abs(state.currentX - state.startX);
    const height = Math.abs(state.currentY - state.startY);
    if (!state.moved && (width > 3 || height > 3)) state.moved = true;
    if (!state.moved) return;
    setMarquee({
      left: Math.min(state.startX, state.currentX),
      top: Math.min(state.startY, state.currentY),
      width,
      height,
    });
  };

  const finishMarquee = (event: PointerEvent<HTMLDivElement>) => {
    const state = marqueeRef.current;
    const element = scrollRef.current;
    if (!state || !element || state.pointerId !== event.pointerId) return;
    state.currentX = event.clientX;
    state.currentY = event.clientY;
    const width = Math.abs(state.currentX - state.startX);
    const height = Math.abs(state.currentY - state.startY);
    if (!state.moved && (width > 3 || height > 3)) state.moved = true;

    if (state.moved) {
      const rect = element.getBoundingClientRect();
      const left = Math.min(state.startX, state.currentX);
      const right = Math.max(state.startX, state.currentX);
      const top = Math.min(state.startY, state.currentY);
      const bottom = Math.max(state.startY, state.currentY);
      const contentLeft = rect.left - element.scrollLeft;
      const contentTop = rect.top - element.scrollTop;
      const hits: string[] = [];
      for (const item of visibleClips) {
        const itemLeft =
          contentLeft + item.x - (item.asset.mediaType === "photo" ? 16 : 0);
        const itemRight =
          contentLeft +
          item.x +
          (item.asset.mediaType === "photo" ? 16 : item.width);
        const itemTop =
          contentTop + RULER_HEIGHT + timelineRowTop(item.lane);
        const itemBottom = itemTop + TIMELINE_ROW_HEIGHT;
        if (
          itemRight >= left &&
          itemLeft <= right &&
          itemBottom >= top &&
          itemTop <= bottom
        ) {
          hits.push(item.asset.id);
        }
      }
      setSelection([...new Set([...state.baseSelection, ...hits])]);
      suppressSelectUntilRef.current = Date.now() + 450;
      suppressFitUntilRef.current = Date.now() + 450;
    } else if (state.clickAssetId) {
      toggleSelection(state.clickAssetId);
      suppressSelectUntilRef.current = Date.now() + 300;
    }
    if (element.hasPointerCapture(state.pointerId)) {
      element.releasePointerCapture(state.pointerId);
    }
    marqueeRef.current = null;
    setMarquee(null);
  };

  const cancelMarquee = (event: PointerEvent<HTMLDivElement>) => {
    const state = marqueeRef.current;
    const element = scrollRef.current;
    if (!state || state.pointerId !== event.pointerId) return;
    if (element?.hasPointerCapture(state.pointerId)) {
      element.releasePointerCapture(state.pointerId);
    }
    marqueeRef.current = null;
    setMarquee(null);
  };

  const allClipsExist = eligible.length > 0;
  const noVisibleClips = allClipsExist && eligible.every((asset) => !asset.remote && !visibleIds.has(asset.id));
  const photoPreviewAsset = photoPreview
    ? assets.find((asset) => asset.id === photoPreview.assetId) ?? null
    : null;
  const photoPreviewTags = photoPreviewAsset
    ? photoPreviewAsset.tagIds.flatMap((tagId) => {
        const tag = tagMap.get(tagId);
        return tag ? [tag] : [];
      })
    : [];
  const remotePreviewAsset = remotePreview
    ? assets.find((asset) => asset.id === remotePreview.assetId && asset.remote) ?? null
    : null;
  const remotePreviewTags = remotePreviewAsset
    ? remotePreviewAsset.tagIds.flatMap((tagId) => {
        const tag = tagMap.get(tagId);
        return tag ? [tag] : [];
      })
    : [];

  const remotePreviewProps = (asset: Asset) => ({
    tabIndex: 0,
    "aria-describedby":
      remotePreview?.assetId === asset.id ? "timeline-remote-preview" : undefined,
    onPointerEnter: (event: PointerEvent<HTMLDivElement>) =>
      showRemotePreviewAt(asset, event.clientX, event.clientY),
    onPointerLeave: () =>
      setRemotePreview((current) => (current?.assetId === asset.id ? null : current)),
    onFocus: (event: FocusEvent<HTMLDivElement>) => {
      const rect = event.currentTarget.getBoundingClientRect();
      showRemotePreviewAt(asset, rect.left + rect.width / 2, rect.top);
    },
    onBlur: () =>
      setRemotePreview((current) => (current?.assetId === asset.id ? null : current)),
  });

  return (
    <div className="timeline-dock">
      <div
        className={`timeline-resizer${dragging ? " is-dragging" : ""}`}
        role="separator"
        aria-label="调整时间轴高度"
        aria-orientation="horizontal"
        aria-valuemin={170}
        aria-valuemax={520}
        aria-valuenow={timelineHeight}
        aria-valuetext={`${timelineHeight} 像素`}
        tabIndex={0}
        title="拖动或用上下方向键调整时间轴高度"
        onPointerDown={beginResize}
        onKeyDown={resizeWithKeyboard}
      >
        <span aria-hidden="true" />
      </div>
      <section
        className="timeline-panel"
        style={{ height: timelineHeight }}
        aria-label="多轨时间轴"
      >
        <header className="timeline-header">
          <div className="timeline-heading">
            <Clock3 size={16} aria-hidden="true" />
            <h2>时间轴</h2>
            <span className="timeline-counts">
              {eligible.length} 段素材 · {laneCount} 条轨道
            </span>
          </div>
          <p
            className="timeline-legend"
            title="放大后可左右拖动时间轴空白处，或按住 Shift 滚动滚轮平移。按住 Ctrl 或 Command 点击可增减所选素材；按住 Ctrl 或 Command 拖动可框选多个片段。自动轨道按时间冲突分配：重叠素材不会落在同一轨。"
          >
            <MoveHorizontal size={14} aria-hidden="true" />
            放大后平移 · Ctrl 框选
          </p>
          {visibleRangeStartMs !== null && visibleRangeEndMs !== null ? (
            <div
              className="timeline-range"
              role="group"
              aria-label={`当前可视时间范围：${formatDateTimeSeconds(
                visibleRangeStartMs,
              )} 至 ${formatDateTimeSeconds(visibleRangeEndMs)}`}
              title="当前时间轴可视范围（本机时间）"
            >
              <span className="timeline-range-label">可视范围</span>
              <time dateTime={new Date(visibleRangeStartMs).toISOString()}>
                {formatDateTimeSeconds(visibleRangeStartMs)}
              </time>
              <span className="timeline-range-separator" aria-hidden="true">
                →
              </span>
              <time dateTime={new Date(visibleRangeEndMs).toISOString()}>
                {formatDateTimeSeconds(visibleRangeEndMs)}
              </time>
            </div>
          ) : null}
          <div className="timeline-controls">
            <div className="timeline-pan-group" role="group" aria-label="左右平移时间轴">
              <button
                type="button"
                className="icon-button icon-button-quiet icon-button-small"
                aria-label="向左平移时间轴"
                title={isPannable ? "向左平移一段时间" : "先放大时间轴，再左右平移"}
                disabled={!isPannable || !canPanLeft}
                onClick={() => panPage(-1)}
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="icon-button icon-button-quiet icon-button-small"
                aria-label="向右平移时间轴"
                title={isPannable ? "向右平移一段时间" : "先放大时间轴，再左右平移"}
                disabled={!isPannable || !canPanRight}
                onClick={() => panPage(1)}
              >
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </div>
            <button
              type="button"
              className="icon-button icon-button-quiet icon-button-small"
              aria-label="缩小时间轴"
              title="缩小时间轴"
              disabled={!domain || effectiveZoom <= 1}
              onClick={() => zoomTo(effectiveZoom / 2)}
            >
              <ZoomOut size={17} aria-hidden="true" />
            </button>
            <div
              className="zoom-control"
              style={{
                "--fill": `${zoomStops ? (100 * zoomPosition) / zoomStops : 0}%`,
              } as CSSProperties}
            >
              <input
                type="range"
                className="zoom-slider"
                aria-label="时间轴缩放"
                aria-valuetext={zoomLabel}
                min={0}
                max={zoomStops}
                step="any"
                value={zoomPosition}
                disabled={!domain || zoomStops === 0}
                onChange={(event) => zoomTo(2 ** event.currentTarget.valueAsNumber)}
              />
              <span className="zoom-track" aria-hidden="true" />
            </div>
            <span className="timeline-zoom">{zoomLabel}</span>
            <button
              type="button"
              className="icon-button icon-button-quiet icon-button-small"
              aria-label="放大时间轴"
              title="放大时间轴"
              disabled={!domain || effectiveZoom >= maxZoom}
              onClick={() => zoomTo(effectiveZoom * 2)}
            >
              <ZoomIn size={17} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="button button-ghost button-compact timeline-fit-button"
              aria-label="适合全部素材"
              title="适合全部素材"
              disabled={!domain || effectiveZoom === 1}
              onClick={fitAll}
            >
              <Maximize2 size={14} aria-hidden="true" />
              适合全部
            </button>
          </div>
        </header>
        {!allClipsExist ? (
          <div className="timeline-empty">
            <div className="timeline-empty-icon" aria-hidden="true">
              <Clock3 size={21} />
            </div>
            <div>
              <h3>时间轴在等待第一段可用的素材</h3>
              <p>
                扫描完成后，能读到拍摄时间与时长（视频/音频）或拍摄时间（照片）的素材会按真实时间自动排在这里。缺失或无法识别的文件不会进入时间轴。
              </p>
            </div>
          </div>
        ) : (
          <div
            className={`timeline-scroll${panning ? " is-panning" : ""}${
              isPannable ? " is-pannable" : ""
            }`}
            ref={scrollRef}
            onScroll={handleScroll}
            onPointerDownCapture={beginMarquee}
            onPointerMoveCapture={moveMarquee}
            onPointerUpCapture={finishMarquee}
            onPointerCancelCapture={cancelMarquee}
            onPointerDown={beginPan}
            onPointerMove={movePan}
            onPointerUp={endPan}
            onPointerCancel={endPan}
            onLostPointerCapture={(event) => {
              cancelMarquee(event);
              endPan(event);
            }}
            onKeyDown={handleTimelineKeyDown}
            tabIndex={0}
            title="放大后可左右拖动空白处平移；Shift+滚轮也可平移；Ctrl/⌘+滚轮缩放；按住 Ctrl/⌘ 点击或拖动可多选片段。"
            aria-label="可滚动的时间轴。刻度显示本机时间的年月日和时分秒。放大后左右拖动空白处或用箭头按钮平移；方向键也可以平移。按住 Ctrl 或 Command 点击片段可增减选择，拖动可框选多个片段。按住 Ctrl 或 Command 并滚动鼠标滚轮可缩放。"
            onDoubleClick={(event) => {
              if ((event.target as Element | null)?.closest("button")) return;
              if (Date.now() < suppressFitUntilRef.current) return;
              fitAll();
            }}
          >
            <div
              className="timeline-content"
              style={{
                width: totalContentWidth,
                height: laneContentHeight,
              }}
            >
              <div
                className="timeline-ruler"
                style={{ width: totalContentWidth, height: RULER_HEIGHT }}
              >
                <div className="timeline-corner" style={{ width: TIMELINE_LABEL_WIDTH }}>
                  时刻
                </div>
                {ticks.ticks.map((tick) => {
                  const x =
                    TIMELINE_LABEL_WIDTH +
                    TIMELINE_EDGE_PADDING_PX +
                    (tick.ms - (domain?.startMs ?? 0)) / msPerPixel;
                  return (
                    <span
                      className="timeline-tick"
                      key={tick.ms}
                      style={{ left: x }}
                    >
                      <span className="timeline-tick-date">{tick.dateLabel}</span>
                      <span className="timeline-tick-time">{tick.timeLabel}</span>
                    </span>
                  );
                })}
              </div>
              <div
                className="timeline-lanes"
                style={{ height: lanesHeight, width: totalContentWidth }}
              >
                {ticks.ticks.map((tick) => {
                  const x =
                    TIMELINE_LABEL_WIDTH +
                    TIMELINE_EDGE_PADDING_PX +
                    (tick.ms - (domain?.startMs ?? 0)) / msPerPixel;
                  return (
                    <span
                      className="timeline-grid-line"
                      key={tick.ms}
                      style={{ left: x }}
                      aria-hidden="true"
                    />
                  );
                })}
                {visibleLaneIndices.map((lane) => (
                  <div
                    className="timeline-lane-row"
                    key={lane}
                    style={{
                      top: timelineRowTop(lane),
                      width: totalContentWidth,
                      height: TIMELINE_ROW_HEIGHT,
                    }}
                  >
                    <div
                      className="timeline-lane-band"
                      style={{
                        left: TIMELINE_LABEL_WIDTH,
                        width: Math.max(0, totalContentWidth - TIMELINE_LABEL_WIDTH),
                        backgroundColor:
                          lane % 2 === 0 ? "var(--timeline-band)" : "var(--timeline-band-alt)",
                      }}
                    />
                    <div
                      className="timeline-lane-label"
                      style={{ width: TIMELINE_LABEL_WIDTH }}
                    >
                      轨 {String(lane + 1).padStart(2, "0")}
                    </div>
                  </div>
                ))}
                {visibleClips.map(({ asset, x, width, lane, viewStart, viewEnd }) => {
                  const selected = selectedSet.has(asset.id);
                  const time = asset.captureTimeMs as number;
                  const isPhoto = asset.mediaType === "photo";
                  const tagNames =
                    asset.tagIds
                      .flatMap((tagId) => {
                        const tag = tagMap.get(tagId);
                        return tag ? [tag.name] : [];
                      })
                      .join("、") || "未标注";
                  const label = isPhoto
                    ? `照片，${asset.name}，拍摄于 ${formatDateTimeSeconds(time)}，标签：${tagNames}${asset.isFavorite ? "，已收藏" : ""}`
                    : `${mediaTypeLabel(asset.mediaType)}，轨道 ${lane + 1}，${asset.name}，开始于 ${formatDateTimeSeconds(
                        time,
                      )}，时长 ${formatDuration(asset.durationMs)}${asset.isFavorite ? "，已收藏" : ""}`;
                  // Mini timeline inside the clip: the clip's own elapsed time.
                  // Only the labels are DOM nodes (and only for the slice of the
                  // clip that is on screen); the tick bars are two repeating
                  // gradients so a wide clip costs the same as a narrow one.
                  const ruler = isPhoto
                    ? null
                    : clipRuler(
                        asset.durationMs as number,
                        msPerPixel,
                        viewStart - x,
                        viewEnd - x,
                      );
                  const clipRulerNode = ruler ? (
                    <span
                      className="timeline-clip-timeline"
                      aria-hidden="true"
                      style={
                        {
                          "--clip-minor-px": `${ruler.minorStepPx}px`,
                          "--clip-major-px": `${ruler.majorStepPx}px`,
                        } as CSSProperties
                      }
                    >
                      {ruler.labels.map((tick) => (
                        <span
                          key={tick.offsetMs}
                          className="timeline-clip-tick-label"
                          style={{
                            // The 0:00 label sits on the clip's rounded left
                            // edge; nudge it right so the inset accent bar and
                            // corner radius do not eat its first digit.
                            left: tick.offsetMs === 0 ? tick.x + 4 : tick.x,
                          }}
                        >
                          {tick.text}
                        </span>
                      ))}
                    </span>
                  ) : null;
                  if (asset.remote) {
                    const remoteDescription = asset.description.trim();
                    const remoteLabel = `远程（${asset.remote.hostname}）${label}${
                      remoteDescription ? `，描述：${remoteDescription}` : ""
                    }`;
                    if (isPhoto) {
                      return (
                        <div
                          key={asset.id}
                          className="timeline-photo-marker is-remote"
                          role="img"
                          aria-label={remoteLabel}
                          {...remotePreviewProps(asset)}
                          style={{
                            left: x - 14,
                            top: timelineRowTop(lane) + (TIMELINE_ROW_HEIGHT - 28) / 2,
                            width: 28,
                            height: 28,
                          }}
                        >
                          <Cloud size={14} aria-hidden="true" />
                        </div>
                      );
                    }
                    return (
                      <div
                        key={asset.id}
                        className={`timeline-clip media-${asset.mediaType} is-remote`}
                        role="img"
                        aria-label={remoteLabel}
                        {...remotePreviewProps(asset)}
                        style={{ left: x, top: timelineRowTop(lane), width } as CSSProperties}
                      >
                        <span className="timeline-clip-head">
                          {width >= 46 ? (
                            <>
                              <span className="timeline-clip-kind">
                                <Cloud size={11} aria-hidden="true" />
                              </span>
                              <span className="timeline-clip-name">{asset.name}</span>
                              {width >= 142 ? (
                                <span className="timeline-clip-duration">
                                  {formatDuration(asset.durationMs)}
                                </span>
                              ) : null}
                            </>
                          ) : null}
                        </span>
                        {clipRulerNode}
                      </div>
                    );
                  }
                  if (isPhoto) {
                    const markerSize = 28;
                    const top =
                      timelineRowTop(lane) + (TIMELINE_ROW_HEIGHT - markerSize) / 2;
                    return (
                      <button
                        type="button"
                        key={asset.id}
                        data-asset-id={asset.id}
                        className={`timeline-photo-marker${selected ? " is-selected" : ""}${
                          asset.isFavorite ? " is-favorite" : ""
                        }`}
                        style={{
                          left: x - markerSize / 2,
                          top,
                          width: markerSize,
                          height: markerSize,
                        }}
                        aria-label={label}
                        aria-pressed={selected}
                        aria-describedby={
                          photoPreview?.assetId === asset.id
                            ? "timeline-photo-preview"
                            : undefined
                        }
                        onClick={(event) => {
                          if (Date.now() < suppressSelectUntilRef.current) return;
                          if (event.ctrlKey || event.metaKey) {
                            toggleSelection(asset.id);
                          } else {
                            selectFromTimeline(asset.id);
                          }
                        }}
                        onDoubleClick={() => void openAsset(asset.id)}
                        onPointerEnter={(event) =>
                          showPhotoPreviewAt(asset, event.clientX, event.clientY)
                        }
                        onPointerLeave={() => setPhotoPreview(null)}
                        onFocus={(event) => {
                          const rect = event.currentTarget.getBoundingClientRect();
                          showPhotoPreviewAt(
                            asset,
                            rect.left + rect.width / 2,
                            rect.top,
                          );
                        }}
                        onBlur={() => setPhotoPreview(null)}
                      >
                        <MediaKindIcon mediaType="photo" size={15} />
                        {asset.isFavorite ? (
                          <span className="timeline-favorite-star" aria-hidden="true">
                            <Star size={10} fill="currentColor" />
                          </span>
                        ) : null}
                      </button>
                    );
                  }
                  return (
                    <button
                      type="button"
                      key={asset.id}
                      data-asset-id={asset.id}
                      className={`timeline-clip media-${asset.mediaType}${
                        selected ? " is-selected" : ""
                      }${asset.isFavorite ? " is-favorite" : ""}`}
                      style={{
                        left: x,
                        top: timelineRowTop(lane),
                        width,
                      } as CSSProperties}
                      title={`${asset.name}\n${formatDateTimeSeconds(time)} · ${formatDuration(
                        asset.durationMs,
                      )}\n轨道 ${lane + 1}`}
                      aria-label={label}
                      aria-pressed={selected}
                      onClick={(event) => {
                        if (Date.now() < suppressSelectUntilRef.current) return;
                        if (event.ctrlKey || event.metaKey) {
                          toggleSelection(asset.id);
                        } else {
                          selectFromTimeline(asset.id);
                        }
                      }}
                      onDoubleClick={() => void openAsset(asset.id)}
                    >
                      {asset.isFavorite ? (
                        <span className="timeline-favorite-star" aria-hidden="true">
                          <Star size={10} fill="currentColor" />
                        </span>
                      ) : null}
                      <span className="timeline-clip-head">
                        {width >= 46 ? (
                          <>
                            <span className="timeline-clip-kind">
                              <MediaKindIcon mediaType={asset.mediaType} size={11} />
                            </span>
                            <span className="timeline-clip-name">{asset.name}</span>
                            {width >= 142 ? (
                              <span className="timeline-clip-duration">
                                {formatDuration(asset.durationMs)}
                              </span>
                            ) : null}
                          </>
                        ) : null}
                      </span>
                      {clipRulerNode}
                    </button>
                  );
                })}
              </div>
            </div>
            {noVisibleClips ? (
              <div className="timeline-filter-empty" role="status">
                当前筛选没有可显示的时间轴素材
              </div>
            ) : null}
          </div>
        )}
      </section>
      {marquee
        ? createPortal(
            <div
              className="timeline-marquee"
              style={{
                left: marquee.left,
                top: marquee.top,
                width: marquee.width,
                height: marquee.height,
              }}
              aria-hidden="true"
            />,
            document.body,
          )
        : null}
      {photoPreview && photoPreviewAsset
        ? createPortal(
            <div
              id="timeline-photo-preview"
              className="timeline-photo-preview"
              role="tooltip"
              style={{ left: photoPreview.left, top: photoPreview.top }}
            >
              <div className="timeline-photo-preview-image">
                <Thumbnail
                  asset={photoPreviewAsset}
                  workspaceId={snapshot?.workspace.id ?? ""}
                  alt={`图片预览：${photoPreviewAsset.name}`}
                  className="timeline-photo-preview-img"
                />
              </div>
              <div className="timeline-photo-preview-meta">
                <strong>{photoPreviewAsset.name}</strong>
                <span>
                  {formatDateTimeSeconds(photoPreviewAsset.captureTimeMs)} ·{" "}
                  {formatFileSize(photoPreviewAsset.fileSize)}
                </span>
              </div>
              <div className="timeline-photo-preview-tags" aria-label="标签">
                {photoPreviewTags.length > 0 ? (
                  photoPreviewTags.map((tag) => <TagPill key={tag.id} tag={tag} />)
                ) : (
                  <span className="timeline-photo-preview-no-tags">未标注</span>
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
      {remotePreview && remotePreviewAsset
        ? createPortal(
            <div
              id="timeline-remote-preview"
              className="timeline-remote-preview"
              role="tooltip"
              style={{ left: remotePreview.left, top: remotePreview.top }}
            >
              <div className="timeline-remote-preview-origin">
                <Cloud size={14} aria-hidden="true" />
                <span>来源主机</span>
                <strong
                  className="timeline-remote-preview-host"
                  data-no-translate
                >
                  {remotePreviewAsset.remote?.hostname}
                </strong>
                <span className="timeline-remote-preview-ro">远程只读</span>
              </div>
              <strong className="timeline-remote-preview-name">
                {remotePreviewAsset.name}
              </strong>
              <dl className="timeline-remote-preview-facts">
                <div>
                  <dt>时长</dt>
                  <dd>{formatDuration(remotePreviewAsset.durationMs)}</dd>
                </div>
                <div>
                  <dt>拍摄时间</dt>
                  <dd>{formatDateTimeSeconds(remotePreviewAsset.captureTimeMs)}</dd>
                </div>
                <div>
                  <dt>文件大小</dt>
                  <dd>{formatFileSize(remotePreviewAsset.fileSize)}</dd>
                </div>
              </dl>
              <div className="timeline-remote-preview-description">
                <span>描述</span>
                <p>
                  {remotePreviewAsset.description.trim() || "暂无描述"}
                </p>
              </div>
              <div className="timeline-remote-preview-tags" aria-label="标签">
                <span>标签</span>
                <div>
                  {remotePreviewTags.length > 0 ? (
                    remotePreviewTags.map((tag) => (
                      <TagPill key={tag.id} tag={tag} />
                    ))
                  ) : (
                    <span className="timeline-remote-preview-empty">未标注</span>
                  )}
                </div>
              </div>
              <p className="timeline-remote-preview-note">
                <Cloud size={12} aria-hidden="true" />
                仅同步素材信息，不传输原视频。
              </p>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
