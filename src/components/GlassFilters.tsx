import { useState } from "react";

// Precompute the inward ray displacement for a convex capsule. The compositor
// samples the live pixels behind each lens, including native media thumbnails.
// RG encodes signed X/Y offsets. No asset data is copied into the map.
function displacement(aspect: number) {
  const map = document.createElement("canvas");
  const h = map.height = 80;
  const w = map.width = h * aspect;
  const ctx = map.getContext("2d");
  if (!ctx) return;
  const data = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x + .5 - w / 2) / (h / 2);
      const nx = Math.sign(dx) * Math.max(0, Math.abs(dx) - (aspect - 1));
      const ny = (y + .5 - h / 2) / (h / 2);
      const r = Math.min(1, Math.hypot(nx, ny));
      const bend = Math.asin(r) - Math.asin(r / 1.48);
      const magnitude = 112 * Math.tan(bend) / Math.max(.01, r);
      const index = (y * w + x) * 4;
      data.data[index] = 128 - nx * magnitude;
      data.data[index + 1] = 128 - ny * magnitude;
      data.data[index + 3] = 255;
    }
  }
  ctx.putImageData(data, 0, 0);
  return map.toDataURL();
}

export function GlassFilters() {
  const [maps] = useState(() => [displacement(1), displacement(2)]);
  return (
    <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
      <defs>
        {maps.map((map, i) => (
          <filter key={i} id={i ? "glass-pill" : "glass-round"} x="0" y="0" width="100%" height="100%"
            colorInterpolationFilters="sRGB">
            <feImage href={map} preserveAspectRatio="none" result="map" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale="12" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        ))}
      </defs>
    </svg>
  );
}
