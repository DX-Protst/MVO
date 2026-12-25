import { chromium, expect } from "@playwright/test";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const button = name => page.getByRole("button", { name, exact: true });
  const wait = ms => page.waitForTimeout(ms);
  const change = locale => page.evaluate(l => window.__JINGXU_STORE__.getState().setLanguage(l), locale);
  // Zero specularConstant makes Chromium flash a dark disc for a few
  // frames, even though both end states are correct. Observe the whole exit.
  async function checkRelease(selector) {
    for (const item of await page.locator(selector).all()) {
      await item.hover();
      await expect(item).toHaveAttribute("data-optic", "control");
      await expect.poll(() => item.evaluate(el => Number(el.style.getPropertyValue("--touch-light"))))
        .toBeGreaterThan(.5);
      const samples = await item.evaluateHandle(el => {
        const id = el.style.getPropertyValue("--optic").match(/optic-\d+/)[0];
        const light = document.querySelector("#" + id + " feSpecularLighting");
        const values = [];
        const observer = new MutationObserver(() => values.push(Number(light.getAttribute("specularConstant"))));
        observer.observe(light, { attributes: true, attributeFilter: ["specularConstant"] });
        return { values, observer };
      });
      await page.mouse.move(620, 110);
      await expect(item).not.toHaveAttribute("data-tactile");
      const values = await samples.evaluate(({ values, observer }) => {
        observer.disconnect();
        return values;
      });
      await samples.dispose();
      expect(values.length).toBeGreaterThan(0);
      expect(Math.min(...values)).toBeGreaterThan(0);
    }
  }
  async function checkEnglish() {
    await change("en-US");
    const dialog = page.getByRole("dialog").last();
    await expect(dialog).toBeVisible();
    await expect.poll(() => dialog.evaluate(el => {
      const labels = [...el.querySelectorAll("*")].flatMap(node =>
        ["title", "placeholder", "aria-label", "aria-valuetext"].map(attr => node.getAttribute(attr)));
      return [el.innerText, ...labels].filter(v => /[\u3400-\u9fff]/.test(v));
    })).toEqual([]);
    await change("zh-CN");
  }
  async function dragModes() {
    const group = page.locator(".ai-mode-switch");
    const from = group.locator("button[aria-checked=true]");
    const to = group.locator("button").last();
    await wait(550);
    await from.hover();
    await page.mouse.down();
    await expect(group).toHaveAttribute("data-glass-moving", "");
    const box = await to.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(to).toHaveAttribute("aria-checked", "true");
    await expect(group).not.toHaveAttribute("data-glass-moving");
  }
  await page.goto("http://127.0.0.1:1420/", { waitUntil: "networkidle" });
  await checkRelease(".home-header-actions button");
  await button("连接远程工作区").click();
  await dragModes();
  await checkEnglish();
  await button("完成").click();
  await button("信息与更新").click();
  await expect(page.locator(".about-icon-link").first()).toHaveCSS("backdrop-filter", /optic-/);
  await checkEnglish();
  await button("完成").click();
  await button("打开设置").click();
  await checkEnglish();
  await button("配置 AI 服务").click();
  await checkEnglish();
  await dragModes();
  await checkEnglish();
  await page.reload({ waitUntil: "networkidle" });
  await page.locator(".recent-main").first().click();
  await checkRelease(".topbar-actions button");
  await expect(page.locator("[data-rasterized] > .pane-glass")).toHaveCount(2);
  await page.setViewportSize({ width: 1150, height: 800 });
  await expect(page.locator(".inspector-pane")).not.toHaveAttribute("data-rasterized");
  await page.setViewportSize({ width: 1440, height: 920 });
  await expect(page.locator("[data-rasterized] > .pane-glass")).toHaveCount(2);
  for (const row of [page.locator(".tag-group-heading").first(), page.locator(".tag-row").first()]) {
    await row.locator("button").first().hover();
    await expect(row).toHaveCSS("backdrop-filter", /optic-/);
    await expect(row.locator("[data-optic]")).toHaveCount(0);
    await expect.poll(() => row.evaluate(el => +el.style.getPropertyValue("--touch-light"))).toBeGreaterThan(.5);
    await page.mouse.move(500, 120);
    expect(await row.evaluate(el => +el.style.getPropertyValue("--touch-light"))).toBeGreaterThan(0);
    await expect(row).not.toHaveAttribute("data-tactile");
    await expect(row).not.toHaveAttribute("data-optic");
  }

  // Compare pixels on the live photo, keeping the pointer and geometry still.
  const box = page.locator(".asset-checkbox").first();
  await box.hover();
  await wait(650);
  const id = await box.evaluate(el => el.style.getPropertyValue("--optic").match(/optic-\d+/)[0]);
  const filter = page.locator("#" + id);
  expect(await box.evaluate(el => getComputedStyle(el, "::after").content)).toBe("none");
  const original = await box.screenshot();
  await filter.locator("feDistantLight").evaluate(el => el.setAttribute("azimuth", "60"));
  const relit = await box.screenshot();
  expect(original.equals(relit)).toBe(false);
  await filter.locator("feDisplacementMap").evaluate(el => el.setAttribute("scale", "0"));
  expect(relit.equals(await box.screenshot())).toBe(false);
  await box.click();
  await expect(box).toHaveAttribute("aria-pressed", "true");
  await expect(box.locator("svg")).toHaveCount(1);
  await change("en-US");
  await page.locator(".filter-row-type").first().click();
  await expect(page.locator(".filter-chip-text").first()).toHaveText(/Video/);
  await change("zh-CN");
  await expect(page.locator(".filter-chip-text").first()).toHaveText("视频");
  expect(errors).toEqual([]);
  console.log("Mode drags, dialog English, single row surfaces, release springs and real photo refraction passed.");
} finally {
  await browser.close();
}
