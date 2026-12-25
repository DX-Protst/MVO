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
await expect(page.locator(".workspace-shell")).toBeVisible();
await page.waitForTimeout(600);

const resultText = async () => (await page.locator(".result-count").innerText()).trim();
expect(await resultText()).toBe("31 条素材");
console.log("initial result", await resultText());

// Native select was replaced by a themed dropdown.
expect(await page.locator("select").count()).toBe(0);
await page.locator(".sort-menu-trigger").click();
await expect(page.locator(".menu-content")).toBeVisible();
await page.locator(".menu-content").getByText("拍摄时间：旧 → 新").click();
expect(await page.evaluate(() => window.__JINGXU_STORE__.getState().sortDirection)).toBe("asc");
await page.screenshot({ path: "artifacts/workspace-sort-menu-1440.png" });

// Media-type and favorite classification.
await page.locator(".filter-row-type").filter({ hasText: "照片" }).click();
expect(await resultText()).toBe("4 / 31 条素材");
expect(await page.locator(".asset-card").count()).toBe(4);
await page.locator(".filter-row-type").filter({ hasText: "音频" }).click();
expect(await resultText()).toBe("3 / 31 条素材");
await page.locator(".filter-row-type").filter({ hasText: "视频" }).click();
expect(await resultText()).toBe("24 / 31 条素材");
await page.locator(".filter-row").filter({ hasText: "收藏" }).click();
await expect(page.locator(".filter-chip").filter({ hasText: "收藏" })).toBeVisible();
expect(await resultText()).toBe("2 / 31 条素材");
await page.locator(".filter-row").filter({ hasText: "收藏" }).click();
await page.locator(".filter-row").filter({ hasText: "全部素材" }).click();
expect(await resultText()).toBe("31 条素材");

// Timeline media geometry.
expect(await page.locator(".timeline-clip.media-video").count()).toBe(22);
expect(await page.locator(".timeline-clip.media-audio").count()).toBe(3);
expect(await page.locator(".timeline-photo-marker").count()).toBe(4);
expect(await page.locator(".timeline-clip.is-favorite").count()).toBe(3);
expect(await page.locator(".timeline-photo-marker.is-favorite").count()).toBe(2);

// Hovering a photo marker shows its image, filename and tags.
const firstPhoto = page.locator(".timeline-photo-marker").first();
const firstPhotoLabel = await firstPhoto.getAttribute("aria-label");
const firstName = firstPhotoLabel.split("，")[1];
await firstPhoto.hover();
const preview = page.locator(".timeline-photo-preview");
await expect(preview).toBeVisible();
await expect(preview).toContainText(firstName);
expect(await preview.locator(".tag-pill").count()).toBeGreaterThan(0);
await expect(preview.locator("img")).toHaveAttribute("src", /^data:image\/jpeg/);
await expect.poll(() => preview.locator("img").evaluate((img) => img.naturalWidth)).toBe(480);
console.log("photo preview", { firstName, tags: await preview.locator(".tag-pill").count() });
await page.screenshot({ path: "artifacts/workspace-photo-hover-1440.png" });
await page.mouse.move(20, 400);
await expect(preview).toHaveCount(0);

// Anchor this test at the first mixed cluster (still, video and audio).
// Unselected toolbar zoom follows the centre of the viewport.
await firstPhoto.click();
await expect(firstPhoto).toHaveAttribute("aria-pressed", "true");
for (let i = 0; i < 5; i += 1) {
  await page.getByRole("button", { name: "放大时间轴" }).click();
}
await expect(page.locator(".timeline-zoom")).toHaveText("3,200%");
await page.evaluate(() => window.__JINGXU_STORE__.getState().clearSelection());
await page.keyboard.down("Control");
await page.locator(".timeline-clip.media-video").first().click();
await page.locator(".timeline-clip.media-audio").first().click();
await page.keyboard.up("Control");
expect(await page.evaluate(() => window.__JINGXU_STORE__.getState().selectedIds.length)).toBe(2);
await expect(page.locator(".selection-count")).toContainText("已选择 2 条素材");
console.log("ctrl click selection", await page.locator(".selection-count").innerText());

// Ctrl-drag marquee selects several rendered items.
await page.getByRole("button", { name: "取消选择", exact: true }).click();
const scrollBox = await page.locator(".timeline-scroll").boundingBox();
await page.keyboard.down("Control");
await page.mouse.move(scrollBox.x + 90, scrollBox.y + 52);
await page.mouse.down();
await page.mouse.move(scrollBox.x + scrollBox.width - 30, scrollBox.y + scrollBox.height - 20, { steps: 8 });
await page.screenshot({ path: "artifacts/workspace-marquee-1440.png" });
await page.mouse.up();
await page.keyboard.up("Control");
await page.waitForTimeout(150);
const selectedAfterMarquee = await page.evaluate(() => window.__JINGXU_STORE__.getState().selectedIds);
expect(selectedAfterMarquee.length).toBeGreaterThanOrEqual(4);
console.log("marquee selected", selectedAfterMarquee.length);
expect(await page.locator(".timeline-photo-marker[aria-pressed=true]").count()).toBeGreaterThan(0);

// Copy button reports a native-style multi-file copy.
const copyButton = page.getByRole("button", { name: /复制 \d+ 个素材/ });
await expect(copyButton).toBeVisible();
await copyButton.click();
const copyToast = page.locator(".toast").filter({ hasText: "已复制" });
await expect(copyToast).toBeVisible();
await expect(copyToast).toContainText(`已复制 ${selectedAfterMarquee.length} 个素材`);
console.log("copy", selectedAfterMarquee.length);

// Rename the photo from the inspector.
await page.getByRole("button", { name: "取消选择", exact: true }).click();
await page.locator(".search-field input").fill("手工面包特写");
await expect(page.locator(".asset-card")).toHaveCount(1);
await page.locator(".asset-card-main").click();
await page.getByRole("button", { name: "重命名", exact: true }).click();
const renameInput = page.locator(".rename-form input");
const renamed = "Day3_手工面包特写_已重命名.jpg";
await renameInput.fill(renamed);
await page.locator(".rename-form").getByRole("button", { name: "保存" }).click();
await expect(page.locator(".inspector-title h3")).toHaveText(renamed);
expect(await page.evaluate(() => window.__JINGXU_STORE__.getState().snapshot.assets.some((a) => a.name === "Day3_手工面包特写_已重命名.jpg"))).toBe(true);
await page.locator(".search-field input").fill("");
await expect(page.locator(".asset-card").filter({ hasText: "Day3_手工面包特写.jpg" })).toHaveCount(0);
await page.locator(".search-field input").fill("已重命名");
console.log("renamed", renamed);

// Favorite the renamed photo from its card.
const renamedCard = page.locator(".asset-card").filter({ hasText: renamed });
await renamedCard.locator(".asset-favorite").click();
await expect(renamedCard.locator(".asset-favorite")).toHaveAttribute("aria-pressed", "true");
await expect(page.locator(".filter-row").filter({ hasText: "收藏" }).locator(".filter-count")).toHaveText("6");
console.log("favorite toggled");

await page.locator(".search-field input").fill("");
await page.getByRole("button", { name: "取消选择", exact: true }).click();

// Settings: theme and language live in the same dialog.
await page.getByRole("button", { name: "打开设置" }).click();
await expect(page.locator(".dialog-title")).toHaveText("设置");
await page.getByRole("radio", { name: /深色/ }).click();
expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
await page.getByRole("radio", { name: /English/ }).click();
await expect(page.locator(".dialog-title")).toHaveText("Settings");
await expect(page.locator(".topbar-folder-button")).toContainText("Open folder");
expect(await page.evaluate(() => document.documentElement.lang)).toBe("en-US");
await page.screenshot({ path: "artifacts/settings-english-1440.png" });
const leftovers = await page.evaluate(() => {
  const text = [...document.querySelectorAll(".dialog-content *, .workspace-topbar *, .assets-toolbar *, .selection-bar *")]
    .filter((el) => el.children.length === 0 && el.textContent && /[\u3400-\u9fff]/.test(el.textContent))
    .map((el) => `${el.tagName.toLowerCase()}.${el.className}: ${el.textContent.trim()}`)
    .filter((value, index, list) => list.indexOf(value) === index);
  return text;
});
console.log("English leftovers:", JSON.stringify(leftovers, null, 2));
await page.getByRole("button", { name: "Done" }).click();
await expect(page.locator(".dialog-content")).toHaveCount(0);
const leftoversAll = await page.evaluate(() => {
  const skip = ".tag-pill-name,.tag-row-name,.tag-group-heading h3,.tag-picker-option-name,.tag-picker-group-name,.mini-tag span,.asset-card-name,.asset-list-title,.filter-chip-text,.inspector-title h3,.inspector-title p,.overview-path,.overview-intro h3,.detail-path-row code,.timeline-clip-name,.timeline-photo-preview-meta strong,.topbar-project-copy h1,.topbar-project-copy p,option,script,style";
  const result = [];
  for (const el of document.querySelectorAll("button,span,p,h1,h2,h3,h4,h5,small,em,li,summary,label,dt,dd")) {
    if (el.closest(skip)) continue;
    if (el.children.length > 0) continue;
    const text = (el.textContent ?? "").trim();
    if (text && /[\u3400-\u9fff]/.test(text)) result.push(`${el.tagName.toLowerCase()}.${el.className}: ${text}`);
  }
  for (const el of document.querySelectorAll("[aria-label],[title],[placeholder]")) {
    if (el.closest(skip)) continue;
    for (const attr of ["aria-label", "title", "placeholder"]) {
      const value = el.getAttribute(attr);
      if (value && /[\u3400-\u9fff]/.test(value)) result.push(`${el.tagName.toLowerCase()} [${attr}]: ${value}`);
    }
  }
  return [...new Set(result)].sort();
});
console.log("English leftovers all:", JSON.stringify(leftoversAll, null, 2));
await page.screenshot({ path: "artifacts/workspace-english-1440.png" });
await page.getByRole("button", { name: "Open settings" }).click();
await expect(page.locator(".dialog-title")).toHaveText("Settings");
await page.getByRole("radio", { name: /简体中文|Simplified Chinese/ }).click();
await expect(page.locator(".dialog-title")).toHaveText("设置");
await page.getByRole("radio", { name: /浅色/ }).click();
await page.getByRole("button", { name: "完成" }).click();
await expect(page.locator(".dialog-content")).toHaveCount(0);

expect(errors).toEqual([]);
console.log(JSON.stringify({ messages: errors }, null, 2));
await browser.close();
