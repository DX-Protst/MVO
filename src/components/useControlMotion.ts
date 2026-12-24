import { useEffect } from "react";
import { stepSpring } from "../vendor/liquid-glass/engine";

const selector = 'button, [role="button"], [role="menuitem"], [role="menuitemcheckbox"], summary';
const still = () => ({ x: 0, v: 0 });
const hoverSpring = { omega: 23, zeta: .73 };
const pressSpring = { omega: 39, zeta: .59 };

function control(target: EventTarget | null) {
  const el = target instanceof Element ? target.closest<HTMLElement>(selector) : null;
  // The segmented lens already handles the entire gesture, including drags.
  if (!el || el.matches(':disabled, [aria-disabled="true"], [data-disabled], .segmented > button')) return;
  return el;
}

function feedback(el: HTMLElement) {
  const { width, height } = el.getBoundingClientRect();
  // Keep wide rows and media near their layout bounds. Home glass scales in
  // sync with the shader, and timeline hits must keep their time coordinates.
  const fixed = el.matches("[data-lens], .timeline-lanes button, .asset-card-main, .recent-main");
  const weight = fixed ? 0 : Math.min(1, 50 / Math.max(1, width, height));
  el.dataset.tactile = weight ? "spring" : "light";
  return { hover: still(), press: still(), weight, held: false, over: false,
    started: -Infinity, extent: Math.hypot(width, height) };
}

const cssKeys = ["--touch-x", "--touch-y", "--touch-scale", "--touch-light", "--wave", "--wave-alpha"];
function reset(el: HTMLElement) {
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
      for (const [el, state] of states) {
        const { hover, press, weight, started, extent } = state;
        const age = Math.max(0, time - started);
        const pushing = state.held || age < 75;
        const moving = stepSpring(hover, Number(state.over), hoverSpring, dt);
        const pressing = stepSpring(press, Number(pushing), pressSpring, dt);
        if (!el.isConnected || el.matches(":disabled, [data-disabled]") || (!moving && !pressing && !pushing && !state.over && age >= 480)) {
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
        const decay = Math.max(0, 1 - age / 480);
        el.style.setProperty("--wave", (extent * (1 - decay ** 3)).toFixed(1) + "px");
        el.style.setProperty("--wave-alpha", (.33 * decay ** 1.6).toFixed(3));
        if (moving || pressing || decay) wake();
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
      const box = el.getBoundingClientRect();
      el.style.setProperty("--touch-x", (event ? event.clientX - box.left : box.width / 2) + "px");
      el.style.setProperty("--touch-y", (event ? event.clientY - box.top : box.height / 2) + "px");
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
      const el = event.target instanceof Element ? event.target.closest<HTMLElement>(selector) : null;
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
