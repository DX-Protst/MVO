import { useCallback, useEffect, useRef } from "react";
import { flushSync } from "react-dom";

// Interruptible ease-out. Direct manipulation (drag, range input, trackpad)
// stays locked to the pointer. Discrete commands animate to a precise stop.
export function useTimelineMotion() {
  const frame = useRef(0);
  const lastZoomFrame = useRef(0);
  const zoomGoal = useRef<number | null>(null);
  const panGoal = useRef<number | null>(null);

  const cancel = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    zoomGoal.current = null;
    panGoal.current = null;
  }, []);
  useEffect(() => cancel, [cancel]);

  const run = useCallback((kind: "pan" | "zoom", target: number, apply: (progress: number) => void) => {
    // Retarget a wheel burst from its last frame. Restarting the clock on
    // every event can otherwise keep the animation at zero until release.
    const start = kind === "zoom" && zoomGoal.current !== null
      ? lastZoomFrame.current : performance.now();
    cancel();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      apply(1);
      return;
    }
    const goal = kind === "zoom" ? zoomGoal : panGoal;
    goal.current = target;
    if (kind === "zoom") lastZoomFrame.current = start;
    const duration = kind === "zoom" ? 225 : 245;
    const tick = (time: number) => {
      const t = Math.min(1, Math.max(0, (time - start) / duration));
      const progress = 1 - (1 - t) ** 4;
      if (kind === "zoom") {
        lastZoomFrame.current = time;
        // The next wheel event must see the same scale as the native
        // scroll position. Commit the virtual slice before the next paint.
        if (t > 0) flushSync(() => apply(progress));
      } else apply(progress);
      if (t < 1) frame.current = requestAnimationFrame(tick);
      else {
        frame.current = 0;
        goal.current = null;
      }
    };
    frame.current = requestAnimationFrame(tick);
  }, [cancel]);

  return { run, cancel, zoomGoal, panGoal };
}
