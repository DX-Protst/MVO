import { chromium, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

await mkdir("artifacts", { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
const errors = [];
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(`console: ${message.text()}`);
});

await page.goto("http://127.0.0.1:1420/", { waitUntil: "domcontentloaded" });
await page.evaluate(() => window.localStorage.clear());
await page.reload({ waitUntil: "domcontentloaded" });
await expect(page.locator(".home-shell")).toBeVisible();

// Home page: remote workspace entry and info page entry.
await page.getByRole("button", { name: "连接远程工作区" }).click();
await expect(page.getByRole("heading", { name: "连接远程工作区" })).toBeVisible();
await page.getByRole("radio", { name: /作为客户端/ }).click();
await expect(page.getByLabel("服务端 IP 或主机名")).toBeVisible();
await page.getByRole("radio", { name: /作为服务端/ }).click();
await page.getByRole("button", { name: "启动服务端" }).click();
await expect(page.getByText("服务端正在监听")).toBeVisible();
await expect(page.locator(".remote-address-block code")).toContainText("127.0.0.1:8765");
await page.screenshot({ path: "artifacts/v04-remote-server-1440.png" });
await page.getByRole("button", { name: "停止服务端" }).click();
await expect(page.getByRole("button", { name: "启动服务端" })).toBeVisible();
await page.getByRole("button", { name: "完成" }).click();

// About page: version, author links, auto-update preference, manual check.
await page.getByRole("button", { name: "信息与更新" }).click();
await expect(page.getByRole("heading", { name: "信息与更新" })).toBeVisible();
await expect(page.getByText("GodWen")).toBeVisible();
await expect(page.getByRole("heading", { name: "版本更新" })).toBeVisible();
const links = await page.locator(".about-card a").evaluateAll((items) =>
  items.map((item) => ({ name: item.getAttribute("aria-label") ?? item.textContent?.trim(), href: item.getAttribute("href") })),
);
expect(links).toEqual(expect.arrayContaining([
  expect.objectContaining({ href: "https://github.com/tuowen0528/MVO" }),
  expect.objectContaining({ href: "https://www.youtube.com/@TuoWen-0528" }),
  expect.objectContaining({ href: "https://x.com/TuoWen0528" }),
  expect.objectContaining({ href: "https://space.bilibili.com/430024579" }),
  expect.objectContaining({ href: "mailto:tuowen0528@gmail.com" }),
]));
const autoCheck = page.getByRole("checkbox", { name: /每次启动时自动检查更新/ });
await expect(autoCheck).not.toBeChecked();
await autoCheck.check();
await expect.poll(() => page.evaluate(() => window.localStorage.getItem("mvo.auto-update-check"))).toBe("1");
await page.getByRole("button", { name: "检查更新" }).click();
await expect(page.getByText("当前已是最新版本。")).toBeVisible();
await page.screenshot({ path: "artifacts/v04-about-1440.png" });
await page.getByRole("button", { name: "完成" }).click();

// Built-in model manager: download state -> load -> automatic provider config.
await page.getByRole("button", { name: "打开设置" }).click();
await page.getByRole("button", { name: "配置 AI 服务" }).click();
await expect(page.locator(".builtin-model-card")).toBeVisible();
await expect(page.getByRole("button", { name: "下载推荐模型" })).toBeVisible();
await page.getByRole("button", { name: "下载推荐模型" }).click();
await expect(page.getByRole("button", { name: "加载模型并开始使用" })).toBeVisible();
await page.getByRole("button", { name: "加载模型并开始使用" }).click();
await expect(page.getByText("内置本地模型已加载，并已设为当前 AI 引擎。")).toBeVisible();
await expect(page.locator(".builtin-active-badge")).toBeVisible();
const aiSettings = await page.evaluate(() => window.__JINGXU_STORE__.getState().aiSettings);
expect(aiSettings).toMatchObject({ mode: "local", provider: "foundry-local", baseUrl: "builtin://foundry-local", visionModel: "qwen3.5-4b", audioModel: "whisper-base" });
await page.screenshot({ path: "artifacts/v04-builtin-models-1440.png" });
await page.getByRole("button", { name: "关闭对话框" }).click();

// Auto-check setting survives a reload and runs on start without opening a dialog for "up to date".
await page.reload({ waitUntil: "domcontentloaded" });
await expect(page.locator(".home-shell")).toBeVisible();
await expect.poll(() => page.evaluate(() => window.__JINGXU_STORE__.getState().updateStatus)).toBe("up-to-date");
expect(await page.evaluate(() => window.__JINGXU_STORE__.getState().autoUpdateCheck)).toBe(true);
console.log("auto update setting survived reload and startup check ran");
console.log("about links", links);
console.log("built-in AI settings", aiSettings);

// 1024 width: new dialogs must fit inside the viewport.
await page.setViewportSize({ width: 1024, height: 720 });
await page.evaluate(() => window.__JINGXU_STORE__.getState().openAbout());
await expect(page.getByRole("heading", { name: "信息与更新" })).toBeVisible();
await page.waitForTimeout(300);
const overflow = await page.evaluate(() => {
  const dialog = document.querySelector('[role="dialog"]').getBoundingClientRect();
  const body = document.querySelector('[role="dialog"] .dialog-body');
  return { left: Math.round(dialog.left), right: Math.round(dialog.right), scrollWidth: body.scrollWidth, clientWidth: body.clientWidth, viewport: window.innerWidth };
});
expect(overflow.left).toBeGreaterThanOrEqual(0);
expect(overflow.right).toBeLessThanOrEqual(overflow.viewport);
expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
console.log("about dialog 1024 layout", overflow);
await page.screenshot({ path: "artifacts/v04-about-1024.png" });
await page.getByRole("button", { name: "完成" }).click();

console.log("v0.4 UI check errors", errors);
expect(errors).toEqual([]);
await browser.close();
