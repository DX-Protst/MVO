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
await page.getByRole("button", { name: /打开项目：.*冰岛环岛/ }).click();
await page.waitForTimeout(600);
await page.getByRole("button", { name: "详细列表" }).click();
await page.waitForTimeout(200);

// The list header and every data cell share the same four grid tracks.
const columns = await page.evaluate(() => {
  const header = [...document.querySelectorAll(".asset-list-header > span")].map((element) => {
    const rect = element.getBoundingClientRect();
    return { x: Math.round(rect.x), width: Math.round(rect.width) };
  });
  const row = document.querySelector(".asset-list-row");
  const main = row.querySelector(".asset-list-main");
  const cells = [...main.children]
    .filter((element) => !element.classList.contains("sr-only"))
    .map((element) => {
      const rect = element.getBoundingClientRect();
      return { x: Math.round(rect.x), width: Math.round(rect.width) };
    });
  const favorite = row.querySelector(".asset-list-favorite").getBoundingClientRect();
  cells.push({ x: Math.round(favorite.x), width: Math.round(favorite.width) });
  return { header, cells };
});
for (let index = 1; index <= 4; index += 1) {
  expect(columns.cells[index - 1].x).toBe(columns.header[index].x);
  expect(columns.cells[index - 1].width).toBe(columns.header[index].width);
}
expect(columns.cells[4].x).toBeGreaterThanOrEqual(columns.header[5].x);
expect(columns.cells[4].x + columns.cells[4].width).toBeLessThanOrEqual(columns.header[5].x + columns.header[5].width);
console.log("list columns aligned", columns);

const photoDuration = await page
  .locator(".asset-list-row")
  .filter({ hasText: "照片" })
  .first()
  .locator(".asset-list-duration")
  .innerText();
expect(photoDuration.trim()).toBe("-");
await page.screenshot({ path: "artifacts/workspace-list-aligned-1440.png" });

// At the smallest supported window size, selecting a tag must not collapse the
// tag list to an unusable strip.
await page.setViewportSize({ width: 1024, height: 720 });
await page.evaluate(() => window.__JINGXU_STORE__.setState({ sidebarOpen: true }));
await page.waitForTimeout(200);
await page.getByRole("button", { name: /按标签筛选：景色/ }).click();
await page.waitForTimeout(200);
const sidebar = await page.evaluate(() => {
  const scroll = document.querySelector(".sidebar-scroll").getBoundingClientRect();
  const firstRow = document.querySelector(".tag-row").getBoundingClientRect();
  const mode = document.querySelector(".tag-mode").getBoundingClientRect();
  return {
    scrollTop: Math.round(scroll.top),
    scrollHeight: Math.round(scroll.height),
    firstRowTop: Math.round(firstRow.top),
    firstRowBottom: Math.round(firstRow.bottom),
    modeTop: Math.round(mode.top),
  };
});
expect(sidebar.scrollHeight).toBeGreaterThanOrEqual(120);
expect(sidebar.firstRowTop).toBeGreaterThanOrEqual(sidebar.scrollTop);
expect(sidebar.firstRowBottom).toBeLessThanOrEqual(sidebar.scrollTop + sidebar.scrollHeight);
console.log("1024 selected-tag sidebar", sidebar);
await page.screenshot({ path: "artifacts/sidebar-tag-selected-1024.png" });

await page.setViewportSize({ width: 1440, height: 920 });
await page.evaluate(() => {
  const state = window.__JINGXU_STORE__.getState();
  state.clearFilters();
  state.setViewMode("grid");
  window.__JINGXU_STORE__.setState({ sidebarOpen: true });
  document.querySelector(".sidebar-scroll").scrollTop = 0;
});
await page.waitForTimeout(250);

// Collapse and reopen a tag group.
const pictureGroup = page.locator('section[aria-label="标签组 画面"]');
await pictureGroup.locator(".tag-group-toggle").click();
await expect(pictureGroup.locator(".tag-group-toggle")).toHaveAttribute("aria-expanded", "false");
expect(await pictureGroup.locator(".tag-row").count()).toBe(0);
await pictureGroup.locator(".tag-group-toggle").click();
await expect(pictureGroup.locator(".tag-group-toggle")).toHaveAttribute("aria-expanded", "true");
expect(await pictureGroup.locator(".tag-row").count()).toBeGreaterThan(0);
console.log("collapse/expand works");

// Real mouse drag: move 航拍 from 画面 to 场景.
const source = page.locator(".tag-filter-button").filter({ hasText: "航拍" }).first();
const target = page.locator('section[aria-label="标签组 场景"] .tag-group-heading');
const sourceBox = await source.boundingBox();
const targetBox = await target.boundingBox();
expect(sourceBox).not.toBeNull();
expect(targetBox).not.toBeNull();
await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
await page.mouse.down();
await page.mouse.move(sourceBox.x + sourceBox.width / 2 + 4, sourceBox.y + sourceBox.height / 2 + 8, { steps: 3 });
await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, { steps: 10 });
await page.mouse.up();
await page.waitForTimeout(350);
expect(await page.evaluate(() => window.__JINGXU_STORE__.getState().snapshot.tags.find((tag) => tag.name === "航拍").groupId)).toBe("g-place");
expect(await page.locator('section[aria-label="标签组 场景"] .tag-row-name').filter({ hasText: "航拍" }).count()).toBe(1);
console.log("tag drag to group works");

// The tag dialog group selector is the shared themed menu, not a native select.
await page.locator(".tag-row").filter({ hasText: "航拍" }).locator(".tag-menu-button").click();
await page.getByRole("menuitem", { name: "编辑标签" }).click();
await expect(page.locator(".dialog-title")).toHaveText("编辑标签");
expect(await page.locator("select").count()).toBe(0);
const groupTrigger = page.locator(".select-menu-trigger");
await expect(groupTrigger).toBeVisible();
await groupTrigger.click();
await expect(page.locator(".tag-group-select-menu")).toBeVisible();
await page.screenshot({ path: "artifacts/tag-group-menu-1440.png" });
await page.locator(".tag-group-select-menu .menu-item").filter({ hasText: "画面" }).click();
await expect(groupTrigger).toContainText("画面");
await page.locator(".dialog-footer").getByRole("button", { name: "保存修改" }).click();
await page.waitForTimeout(250);
expect(await page.evaluate(() => window.__JINGXU_STORE__.getState().snapshot.tags.find((tag) => tag.name === "航拍").groupId)).toBe("g-visual");
console.log("group dropdown works");

// Dragging a selected card primes the native file-list drag with all selected ids.
await page.locator(".asset-card-main").first().click();
await page.keyboard.down("Control");
await page.locator(".asset-card-main").nth(1).click();
await page.keyboard.up("Control");
await page.waitForTimeout(200);
const dragInfo = await page.evaluate(() => {
  const selected = window.__JINGXU_STORE__.getState().selectedIds;
  const element = document.querySelector(`.asset-card-main[data-asset-id="${selected[0]}"]`) ?? document.querySelector(".asset-card-main");
  const transfer = new DataTransfer();
  element.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: transfer }));
  return {
    selected,
    draggable: element.draggable,
    ids: transfer.getData("application/x-mvo-asset-ids"),
    text: transfer.getData("text/plain"),
  };
});
expect(dragInfo.selected.length).toBe(2);
expect(dragInfo.draggable).toBe(true);
expect(dragInfo.ids).toBe(dragInfo.selected.join(","));
expect(dragInfo.text).toBe(dragInfo.selected.join("\n"));
await page.waitForTimeout(200);
const dragPaths = await page.evaluate(() => window.__MVO_TEST_DRAG_PATHS__ ?? []);
expect(dragPaths.length).toBe(2);
expect(dragPaths.every((item) => item.startsWith("D:\\素材库\\冰岛环岛 2025/"))).toBe(true);
console.log("outbound drag payload", dragPaths);

expect(errors).toEqual([]);
console.log(JSON.stringify({ messages: errors }, null, 2));
await browser.close();
