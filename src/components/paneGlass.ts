// Docked panes only see the workspace panorama. Rasterize the same optical
// graph once per background/geometry change instead of filtering the entire
// window again for every unrelated hover, scroll and playhead update.
// Floating drawers can cover moving media and always use the live backdrop.
export function paneGlass() {
  const panes = new Map<HTMLElement, HTMLCanvasElement>();
  const image = new Image();
  let timer = 0;

  function paint() {
    if (!image.naturalWidth) return;
    const dpr = window.devicePixelRatio;
    for (const [pane, layer] of panes) {
      if (!pane.isConnected || !pane.clientWidth || !pane.clientHeight ||
          getComputedStyle(pane).position !== "relative" || pane.getAnimations().length) continue;
      const shell = pane.closest(".workspace-shell");
      if (!shell) continue;
      const scene = getComputedStyle(shell, "::before");
      const region = shell.getBoundingClientRect();
      const bounds = pane.getBoundingClientRect();
      const width = Math.round(pane.clientWidth * dpr);
      const height = Math.round(pane.clientHeight * dpr);
      const source = document.createElement("canvas");
      source.width = layer.width = width;
      source.height = layer.height = height;
      const ctx = source.getContext("2d");
      const output = layer.getContext("2d");
      if (!ctx || !output || !("filter" in output)) continue;
      // Match the actual overscan and centered cover crop, including the
      // pane's inner border offset. The tint still lives on ::before.
      const scale = Math.max(parseFloat(scene.width) / image.naturalWidth,
        parseFloat(scene.height) / image.naturalHeight);
      const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
      if (!Number.isFinite(scale)) continue;
      ctx.fillStyle = getComputedStyle(shell).backgroundColor;
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = Number(scene.opacity);
      ctx.scale(dpr, dpr);
      ctx.drawImage(image, region.x + (region.width - w) / 2 - bounds.x - pane.clientLeft,
        region.y + (region.height - h) / 2 - bounds.y - pane.clientTop, w, h);
      output.filter = "saturate(125%) blur(" + (1.15 * dpr) + "px) " + pane.style.getPropertyValue("--optic");
      if (output.filter === "none") continue;
      output.drawImage(source, 0, 0);
      if (!layer.isConnected) pane.prepend(layer);
      pane.dataset.rasterized = "";
    }
  }

  function invalidate() {
    // Resize drags keep using the compositor until the layout settles.
    for (const pane of panes.keys()) delete pane.dataset.rasterized;
    clearTimeout(timer);
    if (panes.size) timer = window.setTimeout(paint, 80);
  }
  const theme = new MutationObserver(invalidate);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  window.addEventListener("resize", invalidate);
  image.onload = invalidate;
  return {
    update(pane: HTMLElement) {
      if (!panes.has(pane)) {
        const layer = document.createElement("canvas");
        layer.className = "pane-glass";
        layer.setAttribute("aria-hidden", "true");
        panes.set(pane, layer);
        pane.addEventListener("animationend", settle);
        pane.addEventListener("animationcancel", settle);
        if (!image.src) image.src = "/fjord.webp";
      }
      invalidate();
    },
    remove(pane: HTMLElement) {
      const layer = panes.get(pane);
      if (!layer) return;
      pane.removeEventListener("animationend", settle);
      pane.removeEventListener("animationcancel", settle);
      layer.remove();
      delete pane.dataset.rasterized;
      panes.delete(pane);
    },
    dispose() {
      image.onload = null;
      theme.disconnect();
      window.removeEventListener("resize", invalidate);
      clearTimeout(timer);
    },
  };

  function settle(event: AnimationEvent) {
    if (event.target === event.currentTarget) invalidate();
  }
}
