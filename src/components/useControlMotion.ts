import { illuminate } from "./liveOptics";
import { useEffect } from "react";
import { stepSpring } from "../vendor/liquid-glass/engine";

const selector = 'button, a[href], .tag-row, .tag-group-heading, [role="menuitemradio"], [role="button"], [role="menuitem"], [role="menuitemcheckbox"], summary';
const still = () => ({ x: 0, v: 0 });
const hoverSpring = { omega: 23, zeta: .73 };
const pressSpring = { omega: 39, zeta: .59 };

function control(target: EventTarget | null) {
  const el = target instanceof Element ? target.closest<HTMLElement>(selector) : null;
  // The row and its actions share one optical boundary and one spring.
  // The segmented lens already handles the entire gesture, including drags.
  if (!el || el.matches(':disabled, [aria-disabled="true"], [data-disabled], [data-glass-host] > button')) return;
  // These surfaces are driven by the home shader or the timeline. They
  // consume neither a delegated transform nor an individual SVG light.
  if (el.matches("[data-lens], .timeline-lanes button, .asset-card-main, .recent-main")) return;
  return el.closest<HTMLElement>(".tag-row, .tag-group-heading") ?? el;
}

function feedback(el: HTMLElement) {
  const { width, height } = el.getBoundingClientRect();
  const weight = Math.min(1, 50 / Math.max(1, width, height));
  el.dataset.tactile = "spring";
  return { hover: still(), press: still(), weight, held: false, over: false,
    started: -Infinity, x: .5, y: .5, pointer: undefined as PointerEvent | undefined };
}

const cssKeys = ["--touch-scale", "--touch-light"];
function reset(el: HTMLElement) {
  illuminate(el, 0, .5, .5);
  delete el.dataset.tactile;
  cssKeys.forEach(key => el.style.removeProperty(key));
}

// One delegated controller also covers portalled dialogs, menus and recycled
// media rows. No React renders or perpetual frame loop while the UI is idle.
export function useControlMotion() {
  useEffect(() => {
    const events = new AbortController();
    const opts = { signal: events.signal, capture: true, passive: true };
    const reduce = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");
    const states = new Map<HTMLElement, ReturnType<typeof feedback>>();
    let frame = 0, last = 0;
    let range: HTMLInputElement | null = null;
    let speed = still(), lastPoint = 0, lastTime = 0;

    function wake() {
      if (!frame) frame = requestAnimationFrame(draw);
    }

    function draw(time: number) {
      frame = 0;
      const dt = Math.max(.001, Math.min(.04, (time - last) / 1000));
      last = time;
      // Read all contact positions before applying any style changes.
      for (const [el, state] of states) {
        if (!state.pointer) continue;
        const box = el.getBoundingClientRect();
        state.x = box.width ? (state.pointer.clientX - box.left) / box.width : .5;
        state.y = box.height ? (state.pointer.clientY - box.top) / box.height : .5;
        state.pointer = undefined;
      }
      for (const [el, state] of states) {
        const { hover, press, weight, started } = state;
        const age = Math.max(0, time - started);
        const pushing = state.held || age < 75;
        const moving = stepSpring(hover, Number(state.over), hoverSpring, dt);
        const pressing = stepSpring(press, Number(pushing), pressSpring, dt);
        if (!el.isConnected || el.matches(":disabled, [data-disabled]") || (!moving && !pressing && !pushing && !state.over)) {
          reset(el);
          states.delete(el);
          continue;
        }
        const level = Math.max(0, hover.x * .62 + press.x * .47);
        el.style.setProperty("--touch-light", level.toFixed(3));
        if (weight) {
          const x = 1 + weight * (.051 * hover.x - .127 * press.x);
          const y = x - weight * press.v * .0019;
          el.style.setProperty("--touch-scale", x.toFixed(4) + " " + y.toFixed(4));
        }
        illuminate(el, level, state.x, state.y);
        if (moving || pressing || age < 75) wake();
      }
      if (range) {
        const moving = stepSpring(speed, 0, { omega: 20, zeta: .78 }, dt);
        if (!moving || !range.isConnected) {
          range.parentElement?.style.removeProperty("--stretch");
          range = null;
        } else {
          range.parentElement?.style.setProperty("--stretch", String(Math.max(0, speed.x)));
          wake();
        }
      }
    }

    function get(el: HTMLElement) {
      let state = states.get(el);
      if (!state) {
        state = feedback(el);
        states.set(el, state);
      }
      wake();
      return state;
    }
    function point(el: HTMLElement, event?: PointerEvent) {
      const state = get(el);
      state.pointer = event;
      if (!event) state.x = state.y = .5;
    }
    function press(el: HTMLElement, event?: PointerEvent) {
      const state = get(el);
      point(el, event);
      state.held = true;
      state.started = performance.now();
    }
    function release() {
      for (const state of states.values()) state.held = false;
      if (states.size) wake();
    }
    function off() {
      cancelAnimationFrame(frame);
      frame = 0;
      states.forEach((_, el) => reset(el));
      states.clear();
      range?.parentElement?.style.removeProperty("--stretch");
      range = null;
    }

    document.addEventListener("pointerover", event => {
      const el = control(event.target);
      if (!el || reduce.matches || control(event.relatedTarget) === el) return;
      get(el).over = true;
      point(el, event);
    }, opts);
    document.addEventListener("pointerout", event => {
      const el = control(event.target);
      const state = el && states.get(el);
      if (state && el !== control(event.relatedTarget)) {
        state.over = false;
        wake();
      }
    }, opts);
    document.addEventListener("pointerdown", event => {
      if (reduce.matches || !event.isPrimary || event.button !== 0) return;
      const el = control(event.target);
      if (el) press(el, event);
      lastPoint = event.clientX;
      lastTime = event.timeStamp;
    }, opts);
    document.addEventListener("pointermove", event => {
      if (reduce.matches) return;
      const el = control(event.target);
      const state = el && states.get(el);
      if (el && state && !state.held) point(el, event);
      const input = event.target;
      if (event.buttons && input instanceof HTMLInputElement && input.matches(".zoom-slider:enabled")) {
        const velocity = Math.abs(event.clientX - lastPoint) / Math.max(4, event.timeStamp - lastTime);
        range = input;
        speed = { x: Math.min(1, velocity * 1.1), v: 0 };
        lastPoint = event.clientX;
        lastTime = event.timeStamp;
        wake();
      }
    }, opts);
    document.addEventListener("keydown", event => {
      if (reduce.matches || event.repeat || !["Enter", " "].includes(event.key)) return;
      const el = control(event.target);
      if (el) press(el);
    }, opts);
    document.addEventListener("keyup", event => {
      if (["Enter", " "].includes(event.key)) release();
    }, opts);
    window.addEventListener("pointerup", release, opts);
    window.addEventListener("pointercancel", release, opts);
    window.addEventListener("blur", off, { signal: events.signal });
    reduce.addEventListener("change", off, opts);
    return () => { events.abort(); off(); };
  }, []);
}
