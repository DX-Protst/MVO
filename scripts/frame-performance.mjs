// Compare production builds with the same demo workspace, browser, GPU and
// display. Pass one or more local preview URLs in the desired run order.
// Each scenario measures 50 submitted frames, including rendering stalls.
import { chromium } from "@playwright/test";

const urls = process.argv.slice(2);
if (!urls.length) urls.push("http://127.0.0.1:1420/");
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
  for (const url of urls) {
    await page.goto(url, { waitUntil: "networkidle" });
    console.log(url);
    await measure(page, "home", ".home-header-actions .icon-button");
    await page.locator(".recent-main").first().click();
    await page.locator(".asset-scroll").waitFor();
    await measure(page, "tools", ".topbar-actions .icon-button");
    await measure(page, "grid", ".asset-scroll");
    await measure(page, "zoom", ".zoom-slider");
  }
} finally {
  await browser.close();
}

async function measure(page, kind, selector) {
  await page.waitForTimeout(750);
  const frames = await page.evaluate(async ({ kind, selector }) => {
    const el = document.querySelector(selector);
    const box = el.getBoundingClientRect();
    const times = [];
    const frame = () => new Promise(requestAnimationFrame);
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    let last = await frame();
    for (let i = 0; i < 50; i++) {
      if (kind === "zoom") {
        setValue.call(el, 2 + 3 * Math.sin(i * .13) ** 2);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      } else if (kind === "grid") {
        el.scrollTop = (el.scrollHeight - el.clientHeight) * Math.sin(i * .065) ** 2;
      } else {
        // Exercise the delegated springs and optical renderer at the same
        // points on every run. Real CSS hover/leave is tested separately.
        const tick = i % 12;
        if (tick === 0 || tick === 7) {
          el.dispatchEvent(new PointerEvent(tick === 0 ? "pointerover" : "pointerout", {
            bubbles: true, relatedTarget: document.body, clientX: box.x + 15, clientY: box.y + 15,
          }));
        }
        const outside = tick >= 7;
        (outside ? document.body : el).dispatchEvent(new PointerEvent("pointermove", {
          bubbles: true, clientX: box.x + (outside ? -150 : 0) + 15 + 10 * Math.sin(i),
          clientY: box.y + (outside ? 150 : 0) + 15,
        }));
      }
      const now = await frame();
      times.push(now - last);
      last = now;
    }
    return times;
  }, { kind, selector });
  frames.sort((a, b) => a - b);
  const mean = frames.reduce((sum, t) => sum + t, 0) / frames.length;
  console.log(kind, { meanMs: mean.toFixed(1), p95Ms: frames[47].toFixed(1) });
}
