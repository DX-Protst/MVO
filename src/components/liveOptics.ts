// Each lens samples the compositor's live backdrop. Share the *geometry*
// of identical lenses, never their pixels, light direction or press state.
const panels = ".dialog-content, .popover-content, .menu-content, .toast, .timeline-photo-preview, .timeline-remote-preview";
const panes = ".sidebar-pane, .inspector-pane";
const rails = ".assets-toolbar, .timeline-controls, .topbar-actions, .selection-bar";
const persistent = [
  panels, panes, rails, ".button:not(.button-ghost,[data-lens])", ".about-icon-link",
  ".description-input", ".text-input", ".select-input", ".select-menu-trigger", ".search-field", ".select-all-button",
  ".topbar-project > .icon-button", ".asset-checkbox", ".asset-favorite", ".filter-chip", ".tag-pill", ".ai-tag-choice",
  ".ai-mode-switch [data-glass-highlight]", ".filter-row-type", ".tag-row.is-active", ".filter-row.is-active", ".icon-button.is-active",
  ".sidebar-heading .icon-button", ".dialog-header .icon-button", ".tag-picker-option.is-applied",
].join(",");
const transient = "[data-tactile]";
const ignore = [
  "[data-lens]", ".timeline-lanes button", ".recent-main", ".asset-card-main", ".asset-list-row",
  ".tag-row button", ".tag-group-heading button", "[data-glass-host] button", ".window-controls button",
  ".search-clear", ".tag-pill button", ".asset-list-main",
].join(",");
type Contact = (strength: number, x: number, y: number) => void;
const contacts = new WeakMap<HTMLElement, Contact>();
export function illuminate(el: HTMLElement, level: number, x: number, y: number) {
  contacts.get(el)?.(level, x, y);
}

export function attachOptics(root: SVGSVGElement, surface: (shape: number[]) => string | undefined) {
  const reduce = matchMedia("(prefers-reduced-transparency: reduce), (forced-colors: active)");
  const ns = "http://www.w3.org/2000/svg";
  const defs = document.createElementNS(ns, "defs");
  root.append(defs);
  let serial = 0;
  const maps = new Map<string, string>();
  const lenses = new Map<HTMLElement, { filter: SVGFilterElement; key: string }>();
  const resize = new ResizeObserver(entries => {
    for (const entry of entries) {
      const el = entry.target as HTMLElement;
      const lens = lenses.get(el);
      if (!lens) continue;
      const width = el.offsetWidth, height = el.offsetHeight;
      if (!width || !height) continue;
      const corner = getComputedStyle(el).borderTopLeftRadius;
      const half = Math.min(width, height) / 2;
      const radius = Math.min(half, parseFloat(corner) * (corner.endsWith("%") ? half / 50 : 1));
      const panel = el.matches(panels);
      const pane = el.matches(panes);
      const bar = el.matches(rails);
      const bevel = Math.min(half * .49, panel ? 14 : pane ? 6 : bar ? 10 : 7);
      const shape = [width, height, radius, bevel];
      const key = shape.join("/");
      if (lens.key === key) continue;
      lens.key = key;
      const map = maps.get(key) ?? surface(shape);
      if (!map) continue;
      if (maps.size >= 96) maps.delete(maps.keys().next().value!);
      maps.set(key, map);
      const filter = lens.filter;
      const template = root.querySelector(panel || pane || bar ? "#glass-panel" : "#glass-control")!;
      filter.replaceChildren(...Array.from(template.children, child => child.cloneNode(true)));
      filter.querySelector("feImage")!.setAttribute("href", map);
      filter.querySelector("feGaussianBlur")?.setAttribute("stdDeviation", panel ? "11" : pane ? "7" : "4");
      const light = filter.querySelector("feDistantLight")!;
      light.removeAttribute("id");
      const shine = filter.querySelector("feSpecularLighting")!;
      shine.setAttribute("surfaceScale", String(bevel * .88));
      shine.setAttribute("specularExponent", "17");
      const rays = [...filter.querySelectorAll("feDisplacementMap")];
      const respond: Contact = (strength, x, y) => {
        const gain = (el.matches(persistent) ? .60 : 0) + strength;
        const power = Math.min(1.26, gain * 1.5);
        const depth = bevel * (panel ? 2.3 : 1.65) * power;
        rays.forEach((ray, index) => ray.setAttribute("scale",
          (depth * [1, .963, 1.037][index]).toFixed(2)));
        shine.setAttribute("specularConstant", (.36 * power).toFixed(3));
        light.setAttribute("azimuth", String(235 + strength * (115 * (x - .5) + 60 * (y - .5))));
        light.setAttribute("elevation", String(40 + strength * 13 * (.5 - y)));
      };
      contacts.set(el, respond);
      respond(Number(el.style.getPropertyValue("--touch-light")), .5, .5);
      if (!filter.isConnected) defs.append(filter);
      el.style.setProperty("--optic", 'url("#' + filter.id + '")');
      el.dataset.optic = panel ? "panel" : pane ? "pane" : bar ? "bar" : "control";
    }
  });
  function remove(el: HTMLElement) {
    resize.unobserve(el);
    lenses.get(el)?.filter.remove();
    contacts.delete(el);
    lenses.delete(el);
    el.style.removeProperty("--optic");
    delete el.dataset.optic;
  }
  function sync(el: HTMLElement) {
    const wanted = !reduce.matches && el.isConnected &&
      el.matches(persistent + "," + transient) && !el.matches(ignore);
    if (wanted === lenses.has(el)) {
      if (wanted) illuminate(el, Number(el.style.getPropertyValue("--touch-light")), .5, .5);
      return;
    }
    if (!wanted) return remove(el);
    const filter = document.createElementNS(ns, "filter");
    filter.id = "optic-" + ++serial;
    filter.setAttribute("color-interpolation-filters", "sRGB");
    for (const name of ["x", "y"]) filter.setAttribute(name, "0");
    for (const name of ["width", "height"]) filter.setAttribute(name, "100%");
    lenses.set(el, { filter, key: "" });
    resize.observe(el, { box: "border-box" });
  }
  function scan(node: Element) {
    if (node instanceof HTMLElement) sync(node);
    node.querySelectorAll<HTMLElement>(persistent + "," + transient).forEach(sync);
  }
  const rescan = () => {
    if (reduce.matches) lenses.forEach((_, el) => remove(el));
    else scan(document.body);
  };
  const observer = new MutationObserver(records => {
    let removed = false;
    for (const change of records) {
      if (root.contains(change.target)) continue;
      if (change.type === "attributes") {
        if (change.target instanceof HTMLElement) sync(change.target);
      } else {
        for (const node of change.addedNodes) if (node instanceof HTMLElement) scan(node);
        if (change.removedNodes.length) removed = true;
      }
    }
    if (removed) lenses.forEach((_, el) => { if (!el.isConnected) remove(el); });
  });
  rescan();
  observer.observe(document.body, { childList: true, subtree: true, attributes: true,
    attributeFilter: ["class", "data-tactile"] });
  reduce.addEventListener("change", rescan);
  return () => {
    reduce.removeEventListener("change", rescan);
    observer.disconnect();
    resize.disconnect();
    lenses.forEach((_, el) => remove(el));
    defs.remove();
  };
}
