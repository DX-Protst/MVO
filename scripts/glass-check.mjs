import { chromium, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

await mkdir("artifacts", { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://127.0.0.1:1420/", { waitUntil: "networkidle" });
  const shell = page.locator(".home-shell");
  const glass = page.locator(".home-optics");
  const open = page.locator(".home-actions .button-secondary");
  const scale = () => open.evaluate((el) => parseFloat(getComputedStyle(el).scale) || 1);
  const webgl = await glass.evaluate((el) => !!el.getContext("webgl2"));
  if (webgl) {
    await expect(shell).toHaveAttribute("data-optics", "ready");
    const resting = await open.screenshot();
    await open.hover();
    await expect.poll(scale).toBeGreaterThan(1.01);
    await page.mouse.down();
    await expect.poll(scale).toBeLessThan(.99);
    await page.mouse.move(0, 0);
    await page.mouse.up();
    await expect.poll(scale).toBe(1);

    // Illuminate the edge without hovering or transforming the button.
    const box = await open.boundingBox();
    await page.mouse.move(box.x + box.width + 6, box.y + box.height / 2);
    await page.waitForTimeout(400);
    expect(await scale()).toBe(1);
    expect((await open.screenshot()).equals(resting)).toBe(false);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await open.hover();
    await page.waitForTimeout(250);
    expect(await scale()).toBe(1);
    await page.emulateMedia({ reducedMotion: "no-preference" });

    const lost = await glass.evaluate((el) => {
      const extension = el.getContext("webgl2").getExtension("WEBGL_lose_context");
      if (!extension) return false;
      window.restoreGlass = () => extension.restoreContext();
      extension.loseContext();
      return true;
    });
    if (lost) {
      await expect(shell).not.toHaveAttribute("data-optics", "ready");
      await expect(open).toHaveCSS("backdrop-filter", /blur/);
      await page.evaluate(() => window.restoreGlass());
      await expect(shell).toHaveAttribute("data-optics", "ready");
    }
  }

  const fallback = await browser.newPage();
  await fallback.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, options) {
      return type === "webgl2" ? null : getContext.call(this, type, options);
    };
  });
  await fallback.goto(page.url(), { waitUntil: "networkidle" });
  await expect(fallback.locator(".recent-section")).toHaveCSS("backdrop-filter", /blur/);
  await fallback.locator(".home-actions .button-accent").click();
  await expect(fallback.getByRole("dialog")).toBeVisible();
  await fallback.close();

  await page.mouse.move(0, 0);
  await page.getByRole("button", { name: "打开设置" }).click();
  await page.getByRole("radio", { name: "浅色" }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: "artifacts/glass-settings.png" });

  await page.getByRole("button", { name: "完成" }).click();
  await page.locator(".recent-main").first().click();
  const first = page.locator(".asset-card-main").first();
  await first.click();
  await expect(page.locator(".asset-card.is-selected")).toHaveCount(1);
  const clearance = await first.locator(".asset-thumb-wrap").evaluate((el) => {
    const style = getComputedStyle(el);
    return el.getBoundingClientRect().top - el.closest(".asset-scroll").getBoundingClientRect().top
      - parseFloat(style.outlineWidth) - parseFloat(style.outlineOffset);
  });
  expect(clearance).toBeGreaterThanOrEqual(0);
  await page.getByRole("button", { name: "取消选择", exact: true }).click();
  const help = page.locator(".overview-help details").last();
  await help.locator("summary").click();
  await expect(help.locator("p")).toBeVisible();
  const search = page.getByRole("searchbox");
  await search.fill("Day3");
  await page.getByRole("button", { name: "清空搜索内容" }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");

  const zoom = page.getByRole("slider", { name: "时间轴缩放" });
  const percent = page.locator(".timeline-zoom");
  await expect(percent).toHaveText("100%");
  await zoom.press("ArrowRight");
  await expect(percent).not.toHaveText("100%");
  await zoom.press("Home");
  await expect(percent).toHaveText("100%");
  await zoom.hover({ position: { x: 52, y: 16 } });
  await page.mouse.down();
  const thumb = page.locator(".zoom-track");
  await expect.poll(() => thumb.evaluate((el) =>
    parseFloat(getComputedStyle(el, "::after").width),
  )).toBeGreaterThan(34);
  await page.mouse.up();
  await expect(percent).not.toHaveText("100%");
  await expect(zoom).toHaveAttribute("aria-valuetext", await percent.innerText());
  await page.getByRole("button", { name: "适合全部素材" }).click();
  await expect(percent).toHaveText("100%");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "详细列表" }).click();
  await expect(page.locator(".asset-list-row").first()).toBeVisible();
  const duration = await page.locator(".view-toggle").evaluate(
    (node) => parseFloat(getComputedStyle(node, "::before").transitionDuration),
  );
  expect(duration).toBeLessThan(0.001);
  for (const locale of ["zh-CN", "en-US"]) {
    await page.evaluate((value) => window.__JINGXU_STORE__.getState().setLanguage(value), locale);
    for (const width of [1024, 1280, 1366, 1440]) {
      await page.setViewportSize({ width, height: 720 });
      for (const selector of [".assets-toolbar", ".timeline-header"]) {
        const bar = page.locator(selector);
        await expect.poll(() => bar.evaluate((el) =>
          el.scrollWidth <= el.clientWidth && el.clientHeight <= 64,
        ), { message: selector + " fits on one line at " + width + " in " + locale }).toBe(true);
      }
    }
  }
  expect(errors).toEqual([]);
  console.log("Glass, fallback, search, zoom, motion and toolbar checks passed.", { webgl });
} finally {
  await browser.close();
}
