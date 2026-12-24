import { useEffect, useRef, type RefObject } from "react";
import { formatDateTimeSeconds } from "../lib/format";
import { TIMELINE_EDGE_PADDING_PX, TIMELINE_LABEL_WIDTH } from "../lib/timelineMath";

interface ReadoutProps {
  scroll: RefObject<HTMLDivElement | null>;
  start: number;
  scale: number;
  hidden: boolean;
}

// The line stays on the actual pointer pixel. Move only the caption at either
// edge, and update its text no more than once per frame without reconciling clips.
export function TimelineReadout({ scroll, start, scale, hidden }: ReadoutProps) {
  const line = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLTimeElement>(null);
  useEffect(() => {
    const viewport = scroll.current;
    const marker = line.current;
    const time = label.current;
    if (!viewport || !marker || !time || hidden) return;
    let frame = 0;
    let clientX = 0;
    const hide = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      marker.removeAttribute("data-visible");
    };
    const paint = () => {
      frame = 0;
      const x = clientX - viewport.getBoundingClientRect().left;
      if (x < TIMELINE_LABEL_WIDTH || x >= viewport.clientWidth) return hide();
      const offset = viewport.scrollLeft + x - TIMELINE_LABEL_WIDTH - TIMELINE_EDGE_PADDING_PX;
      const stamp = formatDateTimeSeconds(start + offset * scale).slice(-8);
      const center = Math.min(viewport.clientWidth - 51, Math.max(TIMELINE_LABEL_WIDTH + 51, x));
      if (time.textContent !== stamp) time.textContent = stamp;
      marker.style.transform = `translateX(${x}px)`;
      time.style.left = `${center - x}px`;
      marker.dataset.visible = "";
    };
    const move = (e: PointerEvent) => {
      if (e.buttons || e.pointerType === "touch" ||
          (e.target as Element).closest("[data-asset-id],.is-remote")) return hide();
      clientX = e.clientX;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    viewport.addEventListener("pointermove", move);
    viewport.addEventListener("pointerleave", hide);
    viewport.addEventListener("pointerdown", hide);
    viewport.addEventListener("scroll", hide);
    return () => {
      hide();
      viewport.removeEventListener("pointermove", move);
      viewport.removeEventListener("pointerleave", hide);
      viewport.removeEventListener("pointerdown", hide);
      viewport.removeEventListener("scroll", hide);
    };
  }, [hidden, scale, scroll, start]);

  return (
    <div className="timeline-readout" ref={line} aria-hidden="true">
      <time ref={label} data-no-translate="" />
    </div>
  );
}
