import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";

const browserPath =
  process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const browser = await chromium.launch({ executablePath: browserPath, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 920 } });
const page = await context.newPage();

async function audit(name) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const summary = {
    name,
    violations: results.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      target: violation.nodes[0]?.target?.join(" ") ?? "",
      count: violation.nodes.length,
    })),
  };
  console.log(JSON.stringify(summary));
  return results.violations.length;
}

let violations = 0;
await page.goto("http://127.0.0.1:1420/", { waitUntil: "networkidle" });
violations += await audit("home-light");
await page.getByRole("button", { name: /打开项目：.*冰岛环岛/ }).click();
await page.getByRole("region", { name: "素材资源管理器" }).waitFor();
await page.waitForTimeout(600);
violations += await audit("workspace-light");
await page.locator(".asset-card-main").first().click();
await page.waitForTimeout(200);
violations += await audit("workspace-selected-light");
await page.getByRole("button", { name: "添加标签", exact: true }).click();
await page.locator(".tag-picker-footnote").waitFor();
await page.locator(".tag-picker-content").evaluate(el =>
  Promise.all(el.getAnimations().map(animation => animation.finished)));
violations += await audit("tag-picker-open");
await page.keyboard.press("Escape");
await page.getByRole("button", { name: "打开设置" }).click();
await page.getByRole("radio", { name: /深色/ }).click();
await page.getByRole("button", { name: "完成" }).click();
await page.waitForTimeout(200);
violations += await audit("workspace-selected-dark");
await page.getByRole("button", { name: "新建标签组" }).click();
await page.waitForTimeout(150);
violations += await audit("tag-group-dialog-dark");
console.log(`TOTAL_VIOLATIONS=${violations}`);
await mkdir("artifacts", { recursive: true });
await writeFile(
  "artifacts/axe-summary.txt",
  `Axe WCAG A/AA rule results. Timeline clip target-size findings are recorded separately.\nTotal raw violations: ${violations}\n`,
);
await browser.close();
