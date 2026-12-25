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

  it("localizes control states and nested remote labels, preserving media names", () => {
    expect(translateUiText("远程工作区角色", "en-US")).toBe("Remote workspace role");
    expect(translateUiText("移除类型筛选 视频", "en-US")).toBe("Remove type filter Video");
    expect(translateUiText("取消筛选：海岸 3", "en-US")).toBe("Remove tag filter: 海岸 (3)");
    expect(translateUiText("选择重叠的素材 3", "en-US")).toBe("Choose from 3 nearby clips");
    expect(translateUiText("远程（Host）照片，海岸.jpg，拍摄于 10:20，标签：未标注，描述：蓝色海岸", "en-US"))
      .toBe("Remote (Host) Photo · 海岸.jpg · captured 10:20 · tags: Untagged · Description: 蓝色海岸");
  });

  it("translates native failures and progress but keeps paths and provider details", () => {
    expect(translateUiText("无法监听端口 8123：busy", "en-US")).toBe("Could not listen on port 8123. busy");
    expect(translateUiText("标签组名称不能为空。", "en-US")).toBe("Tag group name is required.");
    expect(translateUiText("正在校验更新安装包…", "en-US")).toBe("Verifying the installer…");
    expect(translateUiText("无法打开项目文件夹：D:/旅行", "en-US"))
      .toBe("Could not open the project folder: D:/旅行");
    expect(translateUiText("无法连接 GitHub：offline 备用检查也失败：GitHub 返回 HTTP 404。", "en-US"))
      .toBe("Could not connect to GitHub: offline The fallback update check also failed. GitHub returned HTTP 404.");
  });
});
