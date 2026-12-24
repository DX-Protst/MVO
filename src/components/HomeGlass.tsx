import { useEffect, useRef } from "react";
import fragment from "./home-glass.frag?raw";

const materials = ["tools", "create", "open", "recents"];

// A single triangle covers the current lens's viewport.
const vertex = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.);
}`;

function createRenderer(gl: WebGL2RenderingContext, photo: HTMLImageElement) {
  const program = gl.createProgram();
  if (!program) return;
  for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) {
      gl.deleteProgram(program);
      return;
    }
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn("Glass shader unavailable", gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return;
  }
  const texture = gl.createTexture();
  if (!texture) {
    gl.deleteProgram(program);
    return;
  }
  gl.useProgram(program);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photo);
  gl.generateMipmap(gl.TEXTURE_2D);

  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const viewport = uniform("viewport"), density = uniform("density"), night = uniform("night");
  const light = uniform("light"), rect = uniform("rect"), lift = uniform("lift"), material = uniform("material");
  return {
    start(dpr: number, x: number, y: number) {
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(viewport, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.uniform1f(density, dpr);
      gl.uniform1f(night, document.documentElement.dataset.theme === "dark" ? 1 : 0);
      gl.uniform2f(light, x, y);
    },
    lens(type: number, amount: number, box: DOMRect, dpr: number) {
      const { left, top, width, height, bottom } = box;
      // Restrict shading to the actual pane, even on a 4K display.
      gl.viewport(Math.floor(left * dpr) - 1, gl.drawingBufferHeight - Math.ceil(bottom * dpr) - 1,
        Math.ceil(width * dpr) + 3, Math.ceil(height * dpr) + 3);
      gl.uniform4f(rect, left, top, width, height);
      gl.uniform1f(lift, amount);
      gl.uniform1i(material, type);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteProgram(program);
    },
  };
}

// One drawing surface behind native buttons. The photograph is both the
// visible background and the texture, so no DOM snapshots or media reads.
export function HomeGlass() {
  const layer = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = layer.current!;
    const image = new Image();
    image.src = "/fjord.webp";
    const host = canvas.parentElement!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const opaque = matchMedia("(forced-colors: active), (prefers-reduced-transparency: reduce)");
    const panes = Array.from(host.querySelectorAll<HTMLElement>("[data-lens]"), (el) => ({
      el, type: materials.indexOf(el.dataset.lens!), lift: 0, speed: 0,
    }));
    let renderer: ReturnType<typeof createRenderer>;
    let x = -500, y = -500, targetX = x, targetY = y;
    let frame = 0, previous = 0;

    function schedule() {
      if (renderer && !frame) frame = requestAnimationFrame(draw);
    }
    function draw(time: number) {
      frame = 0;
      if (!renderer) return;
      const dt = Math.min(.032, (time - previous) / 1000);
      previous = time;
      const dpr = Math.min(2, window.devicePixelRatio);
      const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const follow = 1 - Math.exp(-dt * 24);
      x += (targetX - x) * follow;
      y += (targetY - y) * follow;
      if (reduce.matches) x = y = -500;
      else if (Math.abs(targetX - x) + Math.abs(targetY - y) > .25) schedule();

      for (const pane of panes) {
        if (!(pane.el instanceof HTMLButtonElement)) continue;
        const { el } = pane;
        const goal = reduce.matches || el.matches(":disabled") ? 0
          : el.matches(":active") ? -1 : el.matches(":hover, :focus-visible") ? 1 : 0;
        if (pane.lift === goal && !pane.speed) continue;
        // Damped spring. Substep at low refresh rates and sleep at rest.
        const steps = Math.ceil(dt * 120);
        for (let i = 0; i < steps; i++) {
          pane.speed += (520 * (goal - pane.lift) - 32 * pane.speed) * dt / steps;
          pane.lift += pane.speed * dt / steps;
        }
        if (reduce.matches || Math.abs(pane.lift - goal) + Math.abs(pane.speed) < .005) {
          pane.lift = goal;
          pane.speed = 0;
        } else schedule();
        el.style.scale = String(1 + pane.lift * (pane.lift > 0 ? .027 : .04));
      }
      renderer.start(dpr, x, y);
      for (const pane of panes) {
        renderer.lens(pane.type, pane.lift, pane.el.getBoundingClientRect(), dpr);
      }
      if (!host.dataset.optics) host.dataset.optics = "ready";
    }
    function stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      renderer?.dispose();
      renderer = undefined;
      delete host.dataset.optics;
      for (const pane of panes) {
        pane.el.style.removeProperty("scale");
        pane.lift = pane.speed = 0;
      }
    }
    function initialize() {
      stop();
      if (opaque.matches || !image.naturalWidth) return;
      const gl = canvas.getContext("webgl2", { antialias: false, depth: false, powerPreference: "low-power" });
      if (!gl || gl.isContextLost()) return;
      renderer = createRenderer(gl, image);
      schedule();
    }
    const events = new AbortController();
    const options = { signal: events.signal };
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      stop();
    }, options);
    canvas.addEventListener("webglcontextrestored", initialize, options);
    image.addEventListener("load", initialize, options);
    opaque.addEventListener("change", initialize, options);
    reduce.addEventListener("change", schedule, options);
    host.addEventListener("pointermove", (event) => {
      if (reduce.matches) return;
      targetX = event.clientX;
      targetY = event.clientY;
      schedule();
    }, options);
    host.addEventListener("pointerleave", () => {
      x = y = targetX = targetY = -500;
      schedule();
    }, options);
    for (const event of ["pointerdown", "pointerup", "pointercancel", "focusin", "focusout", "keydown", "keyup", "scroll"]) {
      host.addEventListener(event, schedule, options);
    }
    const resize = new ResizeObserver(schedule);
    resize.observe(canvas);
    for (const { el } of panes) resize.observe(el);
    resize.observe(host.querySelector(".home-main")!);
    const theme = new MutationObserver(schedule);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "lang"] });
    if (image.complete) initialize();
    return () => {
      events.abort();
      resize.disconnect();
      theme.disconnect();
      stop();
    };
  }, []);

  return <canvas className="home-optics" ref={layer} aria-hidden="true" />;
}
