import { chromium, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

await mkdir("artifacts", { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
const errors = [];
page.on("console", (message) => {
  if (message.type() === "error") errors.push(`console: ${message.text()}`);
});
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));

await page.goto("http://127.0.0.1:1420/", { waitUntil: "networkidle" });
await page.locator(".recent-main").first().click();
await expect(page.locator(".workspace-shell")).toBeVisible();
await page.waitForTimeout(400);

const store = () => page.evaluate(() => {
  const state = window.__JINGXU_STORE__.getState();
  return {
    assets: state.snapshot.assets.map((asset) => ({
      id: asset.id,
      name: asset.name,
      mediaType: asset.mediaType,
      status: asset.status,
      description: asset.description,
      descriptionSource: asset.descriptionSource,
      tagIds: asset.tagIds,
    })),
    tags: state.snapshot.tags.map((tag) => ({ id: tag.id, name: tag.name, groupId: tag.groupId })),
    groups: state.snapshot.tagGroups.map((group) => ({ id: group.id, name: group.name })),
    selectedIds: state.selectedIds,
  };
});

// AI settings: opens from general settings, uses a themed menu, and supports test + save.
await page.getByRole("button", { name: "打开设置" }).click();
await expect(page.getByRole("heading", { name: "AI 服务" })).toBeVisible();
await page.getByRole("button", { name: "配置 AI 服务" }).click();
await expect(page.getByRole("dialog")).toBeVisible();
await expect(page.getByRole("heading", { name: "AI 服务" })).toBeVisible();
expect(await page.locator('[role="dialog"] select').count()).toBe(0);
await page.getByRole("button", { name: "保存设置" }).click();
await expect(page.getByText("AI 设置已保存")).toBeVisible();
await page.getByRole("button", { name: "测试连接" }).click();
await expect(page.getByText(/连接成功/)).toBeVisible();
await page.screenshot({ path: "artifacts/ai-settings-1440.png" });
await page.getByRole("button", { name: "关闭对话框" }).click();

// Manual description: edit, save, search, and persistence in the snapshot.
const initialState = await store();
const manualTarget = initialState.assets.find((asset) => asset.status === "ready" && asset.mediaType === "video");
expect(manualTarget).toBeTruthy();
await page.evaluate((id) => {
  const state = window.__JINGXU_STORE__.getState();
  state.setSelection([id]);
  window.__JINGXU_STORE__.setState({ inspectorOpen: true });
}, manualTarget.id);
const descriptionField = page.locator(`#asset-description-${manualTarget.id}`);
await expect(descriptionField).toBeVisible();
await descriptionField.fill("手动描述：海边日落，孩童奔跑。");
await page.getByRole("button", { name: "保存描述" }).click();
await expect.poll(async () => (await store()).assets.find((asset) => asset.id === manualTarget.id)?.description).toBe("手动描述：海边日落，孩童奔跑。");
expect((await store()).assets.find((asset) => asset.id === manualTarget.id).descriptionSource).toBe("manual");
expect(await page.locator(`.description-count`).innerText()).toBe("15/100");
await page.locator('input[type="search"]').fill("孩童奔跑");
await expect(page.locator(".asset-card")).toHaveCount(1);
await page.locator('input[type="search"]').fill("");
console.log("manual description saved and searchable");

// AI organize: one video, same four frames, review, then apply description + tags.
const aiTarget = (await store()).assets.find((asset) => asset.status === "ready" && asset.mediaType === "video" && asset.id !== manualTarget.id);
expect(aiTarget).toBeTruthy();
await page.evaluate((id) => window.__JINGXU_STORE__.getState().setSelection([id]), aiTarget.id);
await page.locator(".selection-ai").click();
await expect(page.getByRole("heading", { name: "AI 整理" })).toBeVisible();
await page.waitForTimeout(250);
await page.screenshot({ path: "artifacts/ai-analyze-configure-1440.png" });
await page.getByRole("button", { name: /开始分析 1 项/ }).click();
await expect(page.locator(".ai-result-card")).toBeVisible({ timeout: 10000 });
await expect(page.locator(".ai-frame-strip figure")).toHaveCount(4);
const generatedDescription = await page.locator(".ai-result-card textarea").inputValue();
expect(generatedDescription.length).toBeGreaterThan(8);
await expect(page.locator(".ai-tag-choice").first()).toBeVisible();
const suggestionCount = await page.locator(".ai-tag-choice").count();
expect(suggestionCount).toBeGreaterThan(2);
await page.screenshot({ path: "artifacts/ai-review-1440.png" });
await page.getByRole("button", { name: /应用选中的 1 项/ }).click();
await expect(page.getByRole("heading", { name: "AI 整理" })).toBeHidden();
await expect(page.getByText("已应用 AI 描述和标签")).toBeVisible();
await expect.poll(async () => (await store()).assets.find((asset) => asset.id === aiTarget.id)?.description).toBe(generatedDescription);
const applied = await store();
const after = applied.assets.find((asset) => asset.id === aiTarget.id);
expect(after.descriptionSource).toBe("ai");
expect(after.tagIds.length).toBeGreaterThan(aiTarget.tagIds.length);
expect(applied.groups.some((group) => group.name === "镜头类型") || applied.groups.some((group) => group.name === "素材用途")).toBe(true);
console.log("AI applied", {
  description: after.description,
  newTags: after.tagIds.length - aiTarget.tagIds.length,
  suggestionCount,
});

// English switch covers the new description and AI controls.
await page.evaluate(() => window.__JINGXU_STORE__.getState().setLanguage("en-US"));
await page.waitForTimeout(200);
await expect(page.locator("#inspector-description-heading")).toHaveText("Description");
await expect(page.locator(".selection-ai")).toContainText("AI organize");
await expect(page.locator(".description-source")).toContainText("AI generated");
await expect(page.locator(`#asset-description-${aiTarget.id}`)).toHaveAttribute("placeholder", "Describe the picture or sound in one sentence so you can quickly pick what matters later.");

// 1024 x 720: the AI dialog fits without horizontal overflow.
await page.setViewportSize({ width: 1024, height: 720 });
const freshTarget = (await store()).assets.find((asset) => asset.status === "ready" && !asset.description.trim());
expect(freshTarget).toBeTruthy();
await page.evaluate((id) => {
  const state = window.__JINGXU_STORE__.getState();
  state.setSelection([id]);
  state.openAiDialog();
}, freshTarget.id);
await expect(page.getByRole("heading", { name: "AI organize" })).toBeVisible();
await page.waitForTimeout(250);
const overflow = await page.evaluate(() => {
  const dialog = document.querySelector('[role="dialog"]').getBoundingClientRect();
  const body = document.querySelector('[role="dialog"] .dialog-body');
  return {
    width: Math.round(dialog.width),
    left: Math.round(dialog.left),
    right: Math.round(dialog.right),
    bodyScrollWidth: body.scrollWidth,
    bodyClientWidth: body.clientWidth,
    viewport: window.innerWidth,
  };
});
expect(overflow.left).toBeGreaterThanOrEqual(0);
expect(overflow.right).toBeLessThanOrEqual(overflow.viewport);
expect(overflow.bodyScrollWidth).toBeLessThanOrEqual(overflow.bodyClientWidth + 1);
await page.screenshot({ path: "artifacts/ai-configure-1024-en.png" });
console.log("1024 dialog layout", overflow);

console.log(JSON.stringify({ errors, totalAssets: applied.assets.length }));
await browser.close();
if (errors.length) process.exitCode = 1;
