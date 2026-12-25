import { chromium, expect } from "@playwright/test";

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
  const errors = [];
  const button = name => page.getByRole("button", { name, exact: true });
  const wait = ms => page.waitForTimeout(ms);
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("http://127.0.0.1:1420/", { waitUntil: "networkidle" });
  await page.locator(".recent-main").first().click();
  const photo = page.locator(".timeline-photo-marker").first();
  await expect(photo.locator("img")).toBeVisible();
  await expect(page.locator(".timeline-clip.is-compact .timeline-media")).toHaveCount(0);
  await page.keyboard.press("Tab");
  await photo.focus();
  await expect(page.getByRole("tooltip")).toBeVisible();
  await expect(page.locator(".timeline-cursor")).toBeVisible();

  const scroller = page.locator(".timeline-scroll");
  await scroller.focus();
  const box = await scroller.boundingBox();
  await page.mouse.move(400, box.y + 25);
  const clock = page.locator(".timeline-readout[data-visible] time");
  await expect(clock).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
  const earlier = await clock.textContent();
  await page.mouse.move(550, box.y + 25);
  await expect(clock).not.toHaveText(earlier);

  // Drag in both directions. Escape must preserve the original selection.
  for (const reverse of [false, true]) {
    const a = [85, box.y + 48], b = [742, box.y + 176];
    await page.keyboard.down("Control");
    await page.mouse.move(...(reverse ? b : a));
    await page.mouse.down();
    await page.mouse.move(...(reverse ? a : b), { steps: 8 });
    const targets = page.locator(".timeline-lanes .is-target");
    const count = await targets.count();
    expect(count).toBeGreaterThan(3);
    await expect(page.locator(".timeline-marquee")).toHaveAttribute("data-count", String(count));
    if (!reverse) await page.keyboard.press("Escape");
    await page.mouse.up();
    await page.keyboard.up("Control");
    await expect(page.locator(".timeline-marquee")).toHaveCount(0);
    await expect(page.locator(".timeline-lanes .is-selected")).toHaveCount(reverse ? count : 0);
  }
  await button("取消选择").click();

  // Verify both parts of the composited result, not just the CSS declaration.
  // The range's own track provides a high-contrast edge behind the lens.
  const slider = page.locator(".zoom-slider");
  const rect = await slider.boundingBox();
  await page.mouse.move(rect.x + 10, rect.y + 16);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width / 2, rect.y + 16, { steps: 14 });
  await wait(510);
  const lens = page.locator(".zoom-control");
  const filter = page.locator("#glass-knob");
  const light = filter.locator("feDistantLight");
  expect(await light.getAttribute("azimuth")).not.toBe("235");
  const normal = await lens.screenshot();
  await light.evaluate(el => el.setAttribute("azimuth", "30"));
  const relit = await lens.screenshot();
  expect(normal.equals(relit)).toBe(false);
  await filter.locator("feDisplacementMap").evaluate(el => el.setAttribute("scale", "0"));
  expect(relit.equals(await lens.screenshot())).toBe(false);
  await page.mouse.up();

  await button("适合全部素材").click();
  await expect(page.locator(".timeline-zoom")).toHaveText("100%");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await button("放大时间轴").click();
  expect(await page.locator(".timeline-zoom").textContent()).toBe("200%");
  expect(errors).toEqual([]);
  console.log("Media, clock, marquee, live optical displacement, lighting and reduced motion passed.");
} finally {
  await browser.close();
}
