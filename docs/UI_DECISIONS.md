# 前端设计记录：UI UX Pro Max

项目前端使用用户指定的 [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) 技能。下面记录实际使用的版本、输入、适用取舍和交付检查，方便后续迭代在不推翻现有设计方向的前提下继续工作。

## 固定版本与保留位置

- 固定提交：`b8120d26abb98dd435d8fdc47f780e44475b357b`
- 本地副本：`.agents/skills/ui-ux-pro-max/`
- 来源和提交记录：`.agents/skills/ui-ux-pro-max/SOURCE.txt`
- 许可：`.agents/skills/ui-ux-pro-max/LICENSE`（MIT）
- 技能不是产品运行时依赖；安装包不会包含 Python 脚本或 CSV 规则库。

技能文件来自官方仓库的 `.claude/skills/ui-ux-pro-max/` 目录，保留完整数据、脚本和参考文档。

## 设计系统生成

实际执行的设计系统命令（项目根目录）：

```powershell
python .agents/skills/ui-ux-pro-max/scripts/search.py `
  "desktop video asset organizer media library productivity tool" `
  --design-system --persist --tokens css -p "Jingxu" `
  --output-dir "C:\MultipleVideoOrganizer" `
  --density 7 --motion 3 --variance 4
```

产物保存在 `design-system/jingxu/MASTER.md`、`tokens.json` 和 `tokens.css`。服务器返回的推荐未配置暗色模式，因此暗色主题是在相同语义概念上增补、并对文本对比度逐项验证后实现的。

### 生成结果中采用的部分

- **产品类别**：Productivity Tool。
- **风格**：Flat Design。界面以清晰文字、图标、色块和边界区分层级；除弹出菜单和模态层外不增加装饰性阴影。
- **页面骨架**：App Shell —— 侧边栏、筛选工具栏、数据区域、详情面板。没有把落地页的 Hero、营销 CTA 搬进工作区。
- **配色**：青绿色作为主色（筛选、焦点、时间轴关联、信息强调），橙色作为行动色（新建工作区、主要按钮）。原推荐色中的浅色模式对比度不足或偏弱的组合被替换为更深或更浅的经过检查的语义 token：
  - 浅色文本对比：正文/背景 13.77:1，次要文本/白色 6.33:1，弱文本/背景 4.94:1；主按钮白字/橙色 5.18:1。
  - 深色文本对比：正文/背景 16.04:1，次要文本/卡片 9.16:1，弱文本/卡片 6.04:1；深色主按钮深字/亮青 9.78:1。
- **间距**：吸收了高密度（7/10）参数，桌面工作区用 8px 基础网格；首页和空状态使用更宽松的留白。
- **动效**：采用克制的 3/10 级别，只用于 HUD/弹层/状态过渡，时长约 130–170ms。没有采用生成器中“滚动进入时 GSAP Reveal”的网页营销建议：桌面工作台中滚动显示全部内容即可，延迟出现反而妨碍扫视；同时完全支持 `prefers-reduced-motion`。
- **字体**：使用 Plus Jakarta Sans Variable 作为拉丁字母和数字字体（通过 `@fontsource-variable/plus-jakarta-sans` 自托管），中文使用系统 UI 字体回退。没有在运行时请求 Google Fonts，因此离线可用，也没有增加外部网络请求。

### 有意偏离

- 主题：增加经过对比度验证的明暗两套语义 token，默认跟随系统。上游生成器只给出浅色配色。
- 字体：保留推荐字体用于拉丁文本，但不采用其在线 CSS `@import`；中文有自己的字体回退。
- 阴影：Flat Design 不使用厚阴影。只有菜单、对话框、抽屉等浮层使用局部投影来建立层级。
- 动效：未导入 GSAP 或 ScrollTrigger；这属于桌面应用而非长落地页，且能减小包体。
- 响应式范围：镜序的最低窗口是 1024×700 的桌面窗口；不承诺手机 375px 布局。已检查 1024×720 与 1440×920 两个核心宽度和较长中文文件名；未把移动端布局或高倍系统文字缩放列为支持范围。
- 按钮尺寸：按照桌面鼠标界面采用 24–46px 的点击区，而没有把移动端 44px 的每个图标按钮要求机械套用；所有关键操作同时有可聚焦按钮，时间轴另有键盘/滚动条替代拖动。

## 定向查询及其应用

在生成设计系统后，按技能的单意图查询约定执行了以下查询：

| 查询 | 输出要点 | 在界面中的应用 |
| --- | --- | --- |
| `keyboard focus dense media grid --domain ux` | 焦点必须可见且不能被挡住 | 全局 `:focus-visible`；卡片、标签、对话框、菜单项都有可见焦点；焦点策略不会移除焦点环 |
| `long filenames tags wrapping overflow --domain ux` | 标识符可换行，截断要有完整值出口 | 文件名在详情面板完整换行显示；卡片最多两行省略，完整名称和全部标签在可访问名称及详情面板中 |
| `virtualized list rerender memo --stack react` | 稳定 ID 作为 key；按度量使用 memo | 网格/列表和时间轴使用虚拟化与 `asset.id` 稳定 key，不为每个简单组件盲目加 memo |
| `dragging movements pointer alternative --domain ux` | 拖动必须有非拖动的替代方式 | 时间轴的左右平移有 ‹ / › 按钮、方向键和滚轮替代鼠标拖动；缩放使用按钮与 Ctrl/⌘+滚轮；高度调整可用键盘；滑动条可点选与拖动 |
| `loading progress skeleton empty state --domain ux` | 有进度、空状态和加载反馈 | 首次扫描显示阶段和进度条；无素材、筛选无结果、缩略图加载、缺失和损坏都有各自的文案和图标 |
| `badge chip label wraps second line --domain ux` | 紧凑标签避免难看的换行，截断可获取 | 筛选/标签 chip 限制宽度并省略；完整标签在详情面板和 `aria-label` 中 |
| `icon button accessible label --domain icons` | 装饰图标隐藏、图标按钮要有名称 | 使用 Lucide 单一 SVG 图标家族；装饰图标 `aria-hidden`；每个图标按钮有 `aria-label`/`title`，无 emoji 图标 |
| `compact labels date time dense timeline --domain ux` | 日期格式应本地化、无歧义 | 时间轴刻度采用中文 `2025年05月10日` + `08:00:00` 两行格式，全年份和秒在任意缩放级别都不省略；“可视范围”和详情面板精确时间同步使用完整日期与秒 |

这些查询的输出是建议，不是自动生效的指令；上表是人工判断后真正落地的部分。查询和保存的设计系统不包含任何私有素材或用户数据。

## 交互与可访问性实现

- **可访问名称**：素材主按钮的名称包含文件名、状态、拍摄时间、时长、全部标签和打开方式；复选框按钮有独立名称和 `aria-pressed`；标签筛选使用 `aria-pressed`。
- **键盘**：素材主按钮聚焦后，`Enter`/双击调用系统播放器，空格切换选择。`Shift` 点击范围选择，`Ctrl`/`⌘` 点击增减选择。工具栏可全选当前结果。标签菜单、对话框、标签选择器使用 Radix 的键盘/焦点管理。
- **非颜色状态**：缺失、无法识别同时有图标和文字；选中素材有勾号、边框和 `aria-pressed`；标签名称始终显示，颜色只作为辅助。
- **批量反馈**：顶部状态条在操作后给出上下文文本，例如“已选择 3 条素材”“已更新 2 条素材的标签”。通知使用 `role="status"` 或 `role="alert"`，新的成功通知替换旧成功通知，避免连续整理时堆满屏幕。
- **长文本**：标题、路径、对话框中的路径和标签使用 `min-width: 0`、`overflow-wrap: anywhere` 或 ellipsis + 完整值路径；详情面板提供完整相对路径。
- **动效偏好**：`prefers-reduced-motion` 下禁用所有非必要动画和过渡。
- **数据反馈**：扫描、添加/删除标签、重建缩略图失败都有明确错误提示；删除标签/标签组前有确认对话框，并说明不会修改原视频。

### 自动化可访问性审计

使用 `@axe-core/playwright` 4.14.1 对首页、工作区、选中素材后的详情、打开的标签选择器、深色主题中的工作区及标签组对话框执行 WCAG 2 A/AA 与 2.1/2.2 AA 规则检查：

- 所有 ARIA 名称/角色、标签与可见内容一致性、对比度等规则已修正为零违规。
- 唯一保留的报告项是 **Target Size (Minimum, WCAG 2.5.8)**：在总览缩放级别，一些 12–120 秒的时间轴片段只有几像素宽，达不到 24×24 的指针目标尺寸；把它们强制放大到 24px 会扭曲真实时长比例。
- 该报告项使用 WCAG 2.5.8 的 **Equivalent** 例外处理：同一素材的“选中 / 取消选择 / 打开”功能在资源管理器中都有完整尺寸的卡片按钮和独立的 25×25 复选按钮；键盘用户也可以通过资源列表完成所有操作。时间轴是数据可视化概览，不是唯一的操作路径。
- 其余审计结果不包含违规项。`scripts/accessibility-check.mjs` 可重跑并记录该结果。

## 已执行的交付检查

在真实 Chromium/WebView 渲染结果上检查：

- [x] Lucide SVG 图标，无 emoji 图标
- [x] 所有 clickable 的按钮使用 pointer；disabled 使用 not-allowed
- [x] Hover/focus 状态有约 130ms 的过渡，没有位移造成的布局抖动
- [x] 浅色与深色主题的文字对比度达到 4.5:1（小字/正文；辅助说明均使用已验证的 token）
- [x] 关键路径键盘可操作，焦点有可见指示
- [x] `prefers-reduced-motion` 生效
- [x] 1024×720、1440×920 打开无横向溢出；1024 宽度下详情面板为抽屉、标签栏可折叠
- [x] 空/加载/无结果/缺失/损坏状态都有文案和可操作入口
- [x] 首次生成后，组件中不再写死普通颜色值；素材缩略图和标签色是用户数据的动态色
- [x] 本地无外网字体请求
- [x] 上述 axe 审计中除时间轴极小片段的目标尺寸（有完整的列表等价操作）外无剩余违规

页面级覆盖规则见 `design-system/jingxu/pages/workspace.md`。
