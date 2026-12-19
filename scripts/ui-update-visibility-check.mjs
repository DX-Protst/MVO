import { chromium, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

await mkdir("artifacts", { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
page.setDefaultNavigationTimeout(180000);
await page.goto("http://127.0.0.1:1420/", { waitUntil: "domcontentloaded" });
await page.waitForSelector(".home-shell", { timeout: 60000 });

const updateInfo = {
  currentVersion: "test-current",
  latestVersion: "9.9.9",
  available: true,
  releaseUrl: "https://github.com/tuowen0528/MVO/releases/tag/v-test",
  notes: "### 更新内容\n- 新版本提醒现在优先显示。\n- 修复了更新说明被滚动区域遮住的问题。\n\n### 其他\n- 保持工作区、设置和已下载的本地模型。",
  assetName: "MVO_test_x64-setup.exe",
  assetUrl: "https://github.com/tuowen0528/MVO/releases/download/v-test/MVO_test_x64-setup.exe",
  assetSize: 105000000,
  digest: "sha256:test",
};

await page.evaluate((info) => {
  window.__JINGXU_STORE__.setState({ aboutOpen: true, updateStatus: "available", updateInfo: info });
}, updateInfo);
await expect(page.getByText("发现新版本 9.9.9")).toBeVisible();
await page.waitForTimeout(300);

const checkVisibility = async () => page.evaluate(() => {
  const body = document.querySelector(".dialog-body");
  const update = document.querySelector(".about-update-available");
  const install = [...document.querySelectorAll(".about-update-actions button")].at(-1);
  const author = document.querySelector('[aria-labelledby="about-author-heading"]');
  const updateSection = update?.closest("section");
  const bodyRect = body.getBoundingClientRect();
  const updateRect = update.getBoundingClientRect();
  const installRect = install.getBoundingClientRect();
  return {
    scrollTop: body.scrollTop,
    bodyTop: Math.round(bodyRect.top),
    bodyBottom: Math.round(bodyRect.bottom),
    updateTop: Math.round(updateRect.top),
    updateBottom: Math.round(updateRect.bottom),
    installTop: Math.round(installRect.top),
    installBottom: Math.round(installRect.bottom),
    updateBeforeAuthor: Boolean(
      updateSection && author &&
      (updateSection.compareDocumentPosition(author) & Node.DOCUMENT_POSITION_FOLLOWING),
    ),
  };
});

let layout = await checkVisibility();
console.log("1440 layout", layout);
expect(layout.scrollTop).toBe(0);
expect(layout.updateBeforeAuthor).toBe(true);
expect(layout.updateTop).toBeGreaterThanOrEqual(layout.bodyTop);
expect(layout.updateBottom).toBeLessThanOrEqual(layout.bodyBottom);
expect(layout.installBottom).toBeLessThanOrEqual(layout.bodyBottom);
await page.screenshot({ path: "artifacts/update-visible-1440.png" });

// Someone manually checking at the bottom of the dialog must be returned to the
// now-first update section when the result arrives.
await page.evaluate(() => {
  window.__JINGXU_STORE__.setState({ updateStatus: "idle", updateInfo: null });
  const body = document.querySelector(".dialog-body");
  body.scrollTop = body.scrollHeight;
});
await page.evaluate((info) => {
  window.__JINGXU_STORE__.setState({ updateStatus: "available", updateInfo: info });
}, updateInfo);
await expect(page.getByText("发现新版本 9.9.9")).toBeVisible();
await page.waitForTimeout(300);
layout = await checkVisibility();
console.log("after manual check from bottom", layout);
expect(layout.scrollTop).toBe(0);
expect(layout.installBottom).toBeLessThanOrEqual(layout.bodyBottom);

await page.setViewportSize({ width: 1024, height: 720 });
await page.waitForTimeout(200);
layout = await checkVisibility();
console.log("1024 layout", layout);
expect(layout.scrollTop).toBe(0);
expect(layout.updateTop).toBeGreaterThanOrEqual(layout.bodyTop);
expect(layout.installBottom).toBeLessThanOrEqual(layout.bodyBottom);
await page.screenshot({ path: "artifacts/update-visible-1024.png" });

// Accessibility smoke check: the update status remains announced as a live status.
await expect(page.locator(".about-update-available")).toHaveAttribute("role", "status");
await browser.close();
