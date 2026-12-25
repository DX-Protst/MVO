import { chromium, expect } from "@playwright/test";

const browser = await chromium.launch({ channel: "chrome" });
async function verify(viewport) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  await page.goto("http://127.0.0.1:1420/", { waitUntil: "networkidle" });
  await page.locator(".recent-main").first().click();
  await expect(page.locator(".timeline-clip.media-video")).toHaveCount(22);
  const nearby = page.locator(".timeline-hit[aria-haspopup]").first();
  await nearby.press("Enter");
  const choices = page.locator(".timeline-choices button");
  expect(await choices.count()).toBeGreaterThan(1);
  const chosen = await choices.nth(1).locator("span").textContent();
  await choices.nth(1).click();
  await expect(page.locator(".inspector-title h3")).toHaveText(chosen);
  await expect(page.locator(".timeline-choices")).toHaveCount(0);
  const result = await page.evaluate(async () => {
    const store = window.__JINGXU_STORE__;
    const slider = document.querySelector(".zoom-slider");
    const scroll = document.querySelector(".timeline-scroll");
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const assets = store.getState().snapshot.assets.filter(a => a.laneIndex !== null);
    const start = Math.min(...assets.map(a => a.captureTimeMs));
    const end = Math.max(...assets.map(a => a.captureTimeMs + (a.durationMs ?? 0)));
    const pad = Math.max(20000, (end - start) * .045);
    const fit = (scroll.clientWidth - 122) / (end - start + 2 * pad);
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    const clips = () => [...document.querySelectorAll(".timeline-clip")];
    let maxWidthError = 0, maxStartError = 0, maxDrift = 0, samples = 0;
    let rendered = 0, compact = 0;
    function check() {
      const scale = fit * 2 ** slider.valueAsNumber;
      for (const el of clips()) {
        const a = assets.find(a => a.id === el.dataset.assetId);
        const box = el.getBoundingClientRect();
        const x = 94 + (a.captureTimeMs - start + pad) * scale;
        maxWidthError = Math.max(maxWidthError, Math.abs(box.width - a.durationMs * scale));
        maxStartError = Math.max(maxStartError, Math.abs(box.x + scroll.scrollLeft - x));
        const hasMedia = !!el.querySelector(".timeline-media");
        if (hasMedia !== (a.durationMs * scale >= 46)) throw Error("Wrong preview at " + box.width);
        if (hasMedia) rendered++; else compact++;
      }
    }
    check();
    const initial = clips().filter(el => el.matches(".media-video"))
      .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    const lowest = initial.reduce((a, b) =>
      a.getBoundingClientRect().top > b.getBoundingClientRect().top ? a : b);
    // A fast sweep with multiple reversals at either edge and in the middle.
    for (const el of [initial[0], initial[Math.floor(initial.length / 2)], initial.at(-1), lowest]) {
      const id = el.dataset.assetId;
      store.getState().selectFromTimeline(id);
      await frame();
      const mid = el => el.getBoundingClientRect().left + el.getBoundingClientRect().width / 2;
      const x = mid(clips().find(c => c.dataset.assetId === id));
      for (const z of [1.03, 3.21, 5.81, 7.74, 10.5, +slider.max, 5.4, 1.18, 7.21, 11, 3.8, 0]) {
        setValue.call(slider, z);
        slider.dispatchEvent(new Event("input", { bubbles: true }));
        await frame();
        const current = clips().find(c => c.dataset.assetId === id);
        if (!current) throw Error("Anchor disappeared at stop " + z + " for " + id);
        maxDrift = Math.max(maxDrift, Math.abs(mid(current) - x));
        check();
        samples++;
      }
    }
    store.getState().clearSelection();
    await frame();
    const wheelFrames = [];
    for (let i = 0; i < 18; ++i) {
      scroll.dispatchEvent(new WheelEvent("wheel", { clientX: 680, ctrlKey: true,
        deltaY: -90, cancelable: true, bubbles: true }));
      await frame();
      wheelFrames.push(scroll.scrollLeft);
    }
    await new Promise(resolve => setTimeout(resolve, 380));
    const wheelError = Math.abs((680 - 94) * (2 ** slider.valueAsNumber - 1) - scroll.scrollLeft);
    const reversals = wheelFrames.filter((x, i) => i && x < wheelFrames[i - 1]).length;
    return { maxDrift, maxStartError, maxWidthError, rendered, compact, samples, wheelError,
      reversals, movingFrames: new Set(wheelFrames).size };
  });
  console.log(viewport, result);
  expect(result.reversals).toBe(0);
  expect(result.movingFrames).toBeGreaterThan(10);
  expect(result.maxDrift).toBeLessThan(1.6);
  expect(result.maxStartError).toBeLessThan(1.1);
  expect(result.maxWidthError).toBeLessThan(.1);
  expect(result.wheelError).toBeLessThan(1);
  expect(result.compact).toBeGreaterThan(0);
  expect(result.rendered).toBeGreaterThan(0);
  expect(errors).toEqual([]);
  await page.close();
}
try {
  await verify({ width: 1440, height: 920 });
  await verify({ width: 1024, height: 720 });
} finally {
  await browser.close();
}
