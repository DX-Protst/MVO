import { describe, expect, it } from "vitest";

import { translateUiText } from "./i18n";

describe("interface language", () => {
  it("keeps the Chinese source unchanged for the default locale", () => {
    expect(translateUiText("已选 2 项", "zh-CN")).toBe("已选 2 项");
  });

  it("translates labels, counts and grammar fragments without touching names", () => {
    expect(translateUiText("已选 2 项", "en-US")).toBe("Selected 2");
    expect(translateUiText("复制 3 个素材", "en-US")).toBe("Copy 3 items");
    expect(translateUiText("已选择 3 条素材", "en-US")).toBe("Selected 3 items");
    expect(translateUiText("为所选的 2 条素材添加标签", "en-US")).toBe(
      "Add tags to the 2 selected items",
    );
    expect(translateUiText("Day 1 · 海岸线", "en-US")).toBe("Day 1 · 海岸线");
  });

  it("translates a clip tooltip including its lane and full date", () => {
    expect(
      translateUiText(
        "01_海岸日出_航拍.MP4\n2025/05/10 08:05:10 · 1:12\n轨道 1",
        "en-US",
      ),
    ).toBe("01_海岸日出_航拍.MP4 · 2025/05/10 08:05:10 · 1:12 · Lane 1");
  });

  it("localizes calendar tick labels", () => {
    expect(translateUiText("2025年05月10日", "en-US")).toBe("May 10, 2025");
    expect(translateUiText("05月10日 08:05", "en-US")).toBe("May 10, 08:05");
  });
});
