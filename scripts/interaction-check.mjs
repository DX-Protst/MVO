import { chromium, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const browserPath =
  process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
await mkdir("artifacts", { recursive: true });
const browser = await chromium.launch({ executablePath: browserPath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
const messages = [];
page.on("console", (message) => {
  if (message.type() === "error") messages.push(`console: ${message.text()}`);
});
page.on("pageerror", (error) => messages.push(`pageerror: ${error.message}`));

await page.goto("http://127.0.0.1:1420/", { waitUntil: "networkidle" });
await page.getByRole("button", { name: /打开项目：.*冰岛环岛/ }).click();
await page.getByRole("region", { name: "素材资源管理器" }).waitFor();
await page.waitForTimeout(600);

const firstTick = await page.locator(".timeline-tick").first().innerText();
expect(firstTick).toMatch(/\d{4}年\d{2}月\d{2}日/);
expect(firstTick).toMatch(/\d{2}:\d{2}:\d{2}/);
console.log("tick label:", firstTick.replace(/\n/g, " "));
const fitRange = (await page.locator(".timeline-range").innerText()).trim();
expect(fitRange).toMatch(/2025\/05\/10 \d{2}:\d{2}:\d{2}/);
console.log("fit visible range:", fitRange.replace(/\n/g, " "));

const counts = async () => (await page.locator(".result-count").innerText()).trim();
console.log("initial:", await counts());
await page.getByRole("button", { name: /按标签筛选：景色/ }).click();
console.log("景色:", await counts());
await page.getByRole("button", { name: /按标签筛选：海岸/ }).click();
console.log("景色 OR 海岸:", await counts());
await page.getByRole("button", { name: "全部标签" }).click();
console.log("景色 AND 海岸:", await counts());
await page.screenshot({ path: "artifacts/workspace-filtered-1440.png" });
await page.getByRole("button", { name: /^全部素材/ }).click();
console.log("cleared:", await counts());

await page.locator(".asset-card-main").first().click();
await page.getByRole("button", { name: "添加标签", exact: true }).click();
await page.getByRole("button", { name: "添加标签 景色" }).click();
await page.waitForTimeout(200);
console.log("first tag count:", await page.locator(".tag-pill").count());
await page.keyboard.press("Escape");

await page.getByRole("button", { name: "全选当前结果" }).click();
await page.waitForTimeout(150);
console.log("selection:", await page.locator(".selection-count").innerText());
await page.screenshot({ path: "artifacts/workspace-multi-1440.png" });
await page.getByRole("button", { name: "取消全选当前结果" }).click();

for (let i = 0; i < 5; i += 1) {
  await page.getByRole("button", { name: "放大时间轴" }).click();
}
await page.waitForTimeout(200);
const timelineSize = await page.locator(".timeline-scroll").evaluate((el) => ({
  scrollWidth: el.scrollWidth,
  clientWidth: el.clientWidth,
  zoom: document.querySelector(".timeline-zoom")?.textContent,
}));
console.log("timeline zoom:", timelineSize);
const zoomedRange = (await page.locator(".timeline-range").innerText()).trim();
expect(zoomedRange).not.toBe(fitRange);
console.log("zoomed visible range:", zoomedRange.replace(/\n/g, " "));
const timeline = page.locator(".timeline-scroll");
const scrollLeft = () => timeline.evaluate((element) => element.scrollLeft);

const beforePan = await scrollLeft();
const panRight = page.getByRole("button", { name: "向右平移时间轴" });
expect(await panRight.isEnabled()).toBe(true);
await panRight.click();
await page.waitForTimeout(120);
const afterRight = await scrollLeft();
expect(afterRight).toBeGreaterThan(beforePan + 200);
await page.getByRole("button", { name: "向左平移时间轴" }).click();
// Wait for the interruptible pan to settle before testing the final position.
await expect.poll(async () => Math.abs(await scrollLeft() - beforePan)).toBeLessThan(2);
const afterLeft = await scrollLeft();
expect(Math.abs(afterLeft - beforePan)).toBeLessThan(2);
console.log("pan buttons:", { beforePan, afterRight, afterLeft });

// Drag a blank part of the timeline to pan by the mouse.
const blankPoint = await page.evaluate(() => {
  const element = document.querySelector(".timeline-scroll");
  if (!(element instanceof HTMLElement)) return null;
  const rect = element.getBoundingClientRect();
  for (let y = rect.top + 68; y < rect.top + element.clientHeight - 8; y += 12) {
    for (let x = rect.left + 150; x < rect.right - 30; x += 40) {
      const target = document.elementFromPoint(x, y);
      if (
        target &&
        !target.closest("button") &&
        !target.closest(".timeline-lane-label") &&
        !target.closest(".timeline-corner")
      ) {
        return { x, y };
      }
    }
  }
  return null;
});
expect(blankPoint).not.toBeNull();
await page.mouse.move(blankPoint.x, blankPoint.y);
await page.mouse.down();
await page.mouse.move(blankPoint.x - 240, blankPoint.y, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(150);
const afterDrag = await scrollLeft();
expect(afterDrag).toBeGreaterThan(afterLeft + 150);
const draggedRange = (await page.locator(".timeline-range").innerText()).trim();
expect(draggedRange).not.toBe(zoomedRange);
console.log("drag pan:", { afterDrag, draggedRange: draggedRange.replace(/\n/g, " ") });

// Shift+wheel and horizontal touchpad gestures pan without zooming.
await page.mouse.move(blankPoint.x, blankPoint.y);
await page.keyboard.down("Shift");
await page.mouse.wheel(0, 160);
await page.keyboard.up("Shift");
await page.waitForTimeout(150);
const afterShiftWheel = await scrollLeft();
expect(afterShiftWheel).toBeGreaterThan(afterDrag + 80);
await page.mouse.wheel(120, 0);
await page.waitForTimeout(150);
const afterTrackpad = await scrollLeft();
expect(afterTrackpad).toBeGreaterThan(afterShiftWheel + 60);
console.log("wheel pan:", { afterShiftWheel, afterTrackpad });
await page.screenshot({ path: "artifacts/workspace-zoomed-1440.png" });
await page.getByRole("button", { name: "适合全部素材" }).click();

await page.getByRole("button", { name: "详细列表" }).click();
await page.waitForTimeout(200);
await page.screenshot({ path: "artifacts/workspace-list-1440.png" });

await page.getByRole("button", { name: "打开设置" }).click();
await page.getByRole("radio", { name: /深色/ }).click();
await page.getByRole("button", { name: "完成" }).click();
await page.waitForTimeout(200);
await page.screenshot({ path: "artifacts/workspace-dark-1440.png" });

console.log(JSON.stringify({ messages }, null, 2));
await browser.close();
