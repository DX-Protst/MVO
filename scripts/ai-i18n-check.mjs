import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
await page.goto("http://127.0.0.1:1420/", { waitUntil: "load" });
await page.waitForSelector(".recent-main");
await page.locator(".recent-main").first().click();
await page.waitForSelector(".workspace-shell");
await page.evaluate(() => window.__JINGXU_STORE__.getState().setLanguage("en-US"));
const scan = async (label) => {
  const result = await page.evaluate(() => {
    const skip = ".tag-pill-name,.tag-row-name,.tag-group-heading h3,.tag-picker-option-name,.tag-picker-group-name,.mini-tag span,.asset-card-name,.asset-list-title,.filter-chip-text,.inspector-title h3,.inspector-title p,.overview-path,.overview-intro h3,.detail-path-row code,.timeline-clip-name,.timeline-photo-preview-meta strong,.topbar-project-copy h1,.topbar-project-copy p,.recent-card h3,.recent-card p,option,script,style,textarea,[data-no-translate]";
    const root = document.querySelector('[role="dialog"]') ?? document.body;
    return [...root.querySelectorAll("*")]
      .filter((el) => el.children.length === 0 && !el.closest(skip) && el.textContent && /[\u3400-\u9fff]/.test(el.textContent))
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}: ${el.textContent.trim()}`);
  });
  console.log(label, JSON.stringify([...new Set(result)], null, 2));
};

const target = await page.evaluate(() => {
  const state = window.__JINGXU_STORE__.getState();
  return state.snapshot.assets.find((asset) => asset.status === "ready" && !asset.description);
});
await page.evaluate((id) => {
  const state = window.__JINGXU_STORE__.getState();
  state.setSelection([id]);
  state.openAiDialog();
}, target.id);
await page.waitForSelector('[role="dialog"]');
await page.waitForTimeout(300);
await scan("AI organize configure leftovers:");

await page.keyboard.press("Escape");
await page.waitForTimeout(200);
await page.evaluate(() => window.__JINGXU_STORE__.getState().openAiSettings());
await page.waitForSelector('[role="dialog"]');
await page.waitForTimeout(300);
await scan("AI settings leftovers:");

await page.getByRole("button", { name: "Save settings" }).click();
await page.waitForTimeout(300);
await page.getByRole("button", { name: "Test connection" }).click();
await page.waitForSelector(".ai-test-status");
await scan("AI settings test status leftovers:");
await page.screenshot({ path: "artifacts/ai-settings-english-1440.png" });
await page.getByRole("button", { name: "Close dialog" }).click();

await page.evaluate(() => window.__JINGXU_STORE__.getState().openAiDialog());
await page.waitForSelector('[role="dialog"]');
await page.getByRole("button", { name: /^Analyze 1/ }).click();
await page.waitForSelector(".ai-result-card");
await page.waitForTimeout(300);
await page.evaluate(() => {
  for (const el of document.querySelectorAll(".ai-tag-choice span, .ai-suggestion-group-name span, .ai-result-title strong")) {
    el.setAttribute("data-no-translate", "");
  }
});
await scan("AI review leftovers:");
await page.screenshot({ path: "artifacts/ai-review-english-1440.png" });

await browser.close();
