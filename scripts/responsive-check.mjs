import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const browserPath =
  process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
await mkdir("artifacts", { recursive: true });
const browser = await chromium.launch({ executablePath: browserPath, headless: true });
const page = await browser.newPage({ viewport: { width: 1024, height: 720 } });
const messages = [];
page.on("console", (message) => {
  if (message.type() === "error") messages.push(`console: ${message.text()}`);
});
page.on("pageerror", (error) => messages.push(`pageerror: ${error.message}`));
await page.goto("http://127.0.0.1:1420/", { waitUntil: "networkidle" });
await page.screenshot({ path: "artifacts/home-1024.png" });
await page.getByRole("button", { name: /打开项目：.*冰岛环岛/ }).click();
await page.getByRole("region", { name: "素材资源管理器" }).waitFor();
await page.waitForTimeout(600);
await page.screenshot({ path: "artifacts/workspace-1024.png" });
await page.getByRole("button", { name: "显示标签栏" }).click();
await page.waitForTimeout(150);
await page.screenshot({ path: "artifacts/workspace-1024-tags.png" });
await page.getByRole("button", { name: "隐藏标签栏" }).click();
await page.locator(".asset-card-main").first().click();
await page.waitForTimeout(250);
await page.screenshot({ path: "artifacts/workspace-1024-detail.png" });
const sizes = await page.evaluate(() => ({
  scrollWidth: document.documentElement.scrollWidth,
  clientWidth: document.documentElement.clientWidth,
  bodyHeight: document.body.scrollHeight,
  clientHeight: document.documentElement.clientHeight,
  sidebarVisible: (() => {
    const el = document.querySelector(".sidebar-pane");
    return el ? getComputedStyle(el).display !== "none" : false;
  })(),
  inspectorRect: (() => {
    const el = document.querySelector(".inspector-pane");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  })(),
}));
console.log(JSON.stringify({ sizes, messages }, null, 2));
await browser.close();
