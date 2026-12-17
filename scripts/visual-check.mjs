import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";

const browserPath =
  process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
await mkdir("artifacts", { recursive: true });
const browser = await chromium.launch({ executablePath: browserPath, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 920 }, deviceScaleFactor: 1 });
const messages = [];
page.on("console", (message) => {
  if (message.type() === "error") messages.push(`console: ${message.text()}`);
});
page.on("pageerror", (error) => messages.push(`pageerror: ${error.message}`));
await page.goto("http://127.0.0.1:1420/", { waitUntil: "networkidle" });
await page.screenshot({ path: "artifacts/home-1440.png" });
await page.getByRole("button", { name: /打开项目：.*冰岛环岛/ }).click();
await page.getByRole("region", { name: "素材资源管理器" }).waitFor();
await page.waitForTimeout(700);
await page.screenshot({ path: "artifacts/workspace-1440.png" });
await page.locator(".asset-card-main").first().click();
await page.waitForTimeout(250);
await page.screenshot({ path: "artifacts/workspace-selected-1440.png" });
console.log(JSON.stringify({ messages, title: await page.title() }, null, 2));
await browser.close();
