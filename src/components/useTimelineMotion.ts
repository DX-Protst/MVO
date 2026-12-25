import { useCallback, useEffect, useRef } from "react";

// Interruptible ease-out. Direct manipulation (drag, range input, trackpad)
// stays locked to the pointer. Discrete commands animate to a precise stop.
export function useTimelineMotion() {
  const frame = useRef(0);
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
    cancel();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      apply(1);
      return;
    }
    const goal = kind === "zoom" ? zoomGoal : panGoal;
    goal.current = target;
    const start = performance.now();
    const duration = kind === "zoom" ? 225 : 245;
    const tick = (time: number) => {
      const t = Math.min(1, Math.max(0, (time - start) / duration));
      apply(1 - (1 - t) ** 4);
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
