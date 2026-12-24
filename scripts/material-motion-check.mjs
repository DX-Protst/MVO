import { chromium, expect } from "@playwright/test";

const browser = await chromium.launch(process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH } : { channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const button = name => page.getByRole("button", { name, exact: true });
  await page.goto(process.env.MVO_URL ?? "http://127.0.0.1:1420/", { waitUntil: "networkidle" });
  await expect(page.locator(".home-shell")).toHaveAttribute("data-optics", "ready");

  // Probe the same piece of landscape through the pane from two angles.
  // The region is empty of text, icons and the moving row highlight.
  const panel = await page.locator(".recent-section").boundingBox();
  const strip = () => page.screenshot({ clip: {
    x: panel.x + panel.width * .56, y: panel.y + 3, width: 115, height: 42,
  } });
  await page.mouse.move(panel.x - 50, panel.y);
  await page.waitForTimeout(490);
  const before = await strip();
  await page.mouse.move(panel.x + panel.width + 30, panel.y + 30);
  await page.waitForTimeout(490);
  expect((await strip()).equals(before)).toBe(false);

  const options = button("打开设置");
  const scale = el => el.evaluate(node => parseFloat(getComputedStyle(node).scale) || 1);
  await options.hover();
  await expect.poll(() => scale(options)).toBeGreaterThan(1.025);
  await page.mouse.down();
  await expect.poll(() => scale(options)).toBeLessThan(.96);
  await page.mouse.up();

  async function drag(host, from, to) {
    await page.waitForTimeout(540);
    await from.hover();
    await page.mouse.down();
    await expect(host).toHaveAttribute("data-glass-moving", "");
    const canvas = host.locator("canvas");
    await expect.poll(() => canvas.evaluate(c =>
      c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some(channel => channel !== 0)
    )).toBe(true);
    const box = await to.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 });
    await page.mouse.up();
    await expect(host).not.toHaveAttribute("data-glass-moving", "");
    await expect(to.locator("[data-glass-highlight]")).toBeVisible();
  }

  const theme = page.getByRole("radiogroup", { name: "外观" });
  await drag(theme, theme.locator('[aria-checked="true"]'), page.getByRole("radio", { name: "深色" }));
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await button("完成").click();
  await page.locator(".recent-main").first().click();
  await drag(page.locator(".view-toggle"), button("缩略图网格"), button("详细列表"));
  await expect(page.locator(".asset-list-row").first()).toBeVisible();

  const range = page.locator(".zoom-slider");
  const box = await range.boundingBox();
  await page.mouse.move(box.x + 10, box.y + 16);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .72, box.y + 16);
  const stretch = () => range.evaluate(el =>
    Number(getComputedStyle(el).getPropertyValue("--stretch")));
  await expect.poll(stretch, { intervals: [20, 30, 40] }).toBeGreaterThan(0);
  await page.mouse.up();
  await expect.poll(stretch).toBe(0);

  const settings = button("打开设置");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await settings.hover();
  await expect(settings).not.toHaveAttribute("data-tactile");
  await expect.poll(() => scale(settings)).toBe(1);
  await settings.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(errors).toEqual([]);
  console.log("Live panorama, press, two WebGL lens drags, speed stretch and reduced motion passed.");
} finally {
  await browser.close();
}
