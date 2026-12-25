# 无限白板 HMI 架构设计（Apple 无边记设计语言）

> 目标：全面对齐 Apple 无边记（Freeform）的克制、清晰、原生的视觉语言与交互层级，在 Mac、Windows、iPad、iPhone 和 Android 上保持一致且可扩展的画板体验，同时保护 Apple Pencil 书写区与移动端性能。
>
> **权威执行规范**：详见 [UI_SPEC.md](file:///Users/wuenhao/Documents/ChatGPT/Infinite-Whiteboard-dev/docs/UI_SPEC.md)（令牌、两级统一选中态、组件规格、Obsidian 宿主防御、移动端性能红线与审核清单）和 [TESTING_SPEC.md](file:///Users/wuenhao/Documents/ChatGPT/Infinite-Whiteboard-dev/docs/TESTING_SPEC.md)（测试分级、真实路径 E2E、自动化门禁与真机验收清单）。

## 1. 视觉系统令牌（Tokens）

在 `.infinite-board-view` 中统一定义无边记语义色（严禁使用宿主 `--interactive-accent`）：

| 令牌 | 浅色模式 | 深色模式 | 用途 |
|---|---|---|---|
| `--freeform-blue` | `#007aff` | `#0a84ff` | 统一交互强调色、Tier-1 实底选中态、选中环、焦点描边 |
| `--freeform-blue-soft` | `rgba(0, 122, 255, 0.12)` | `rgba(10, 132, 255, 0.22)` | Tier-2 卡片/色调选中底、`+ 书签` 胶囊底 |
| `--freeform-green` | `#34c759` | `#30d158` | iOS 拨动开关开启态、已保存状态圆点 |
| `--freeform-amber` | `#ff9f0a` | `#ffd60a` | 未保存 / 保存中状态圆点 |
| `--freeform-red` | `#ff3b30` | `#ff453a` | 危险操作、错误 / 同步冲突状态圆点 |
| `--freeform-sheet-bg` | `rgba(247, 247, 250, 0.84)` | `rgba(34, 34, 38, 0.84)` | 桌面毛玻璃弹窗底色（移动端使用 `--freeform-sheet-solid`） |
| `--freeform-card-bg` | `rgba(255, 255, 255, 0.96)` | `rgba(48, 48, 52, 0.94)` | 圆角分组卡片背景 |
| `--freeform-sep` | `rgba(60, 60, 67, 0.11)` | `rgba(255, 255, 255, 0.11)` | `0.5px` 内缩分隔线 |

**关键规范**：所有按钮使用 `body .infinite-board-view button.<class>`（特异度 ≥ `(0,2,2)`）显式重置 `box-shadow: none !important; border: 0; margin: 0;`，阻断 Obsidian `app.css` 默认样式泄露。

## 2. 四区布局架构（4-Zone Scalable HMI）

| 区域 | 位置 | 常驻内容 | 设计约束 |
|---|---|---|---|
| **① 顶部 6 槽位栏** | 视图标题栏右侧 | `撤销` · `重做` · `+ 插入元素` · `图形工具条` · `纸张与背景` · `画板设置` | 隐藏视图原生 `...` 菜单；`+` 打开 2×2 Bento 插入浮层；纸张与壁纸独立于 `PaperMenuPanel`；图形与连线独立于 `ShapePaletteBar` |
| **② 统一浮层弹窗** | 右上角 / 侧边浮层 | `InsertMenuPanel`、`PaperMenuPanel`、`BoardMenuPanel`（互斥）；可停靠可收起的 `ShapePaletteBar`（左/上/右）；分组卡片化 `BrushSettingsPanel` | 固定紧凑宽度 `min(312px, calc(100% - 24px))`，圆角 `20–22px`；手机/平板禁用 `backdrop-filter` 使用实色 |
| **③ 底部文具工具栏 & 右下配对胶囊** | 底部居中 Dock + 右下 `Zoom/Fit Pill` + `Map Toggle` | 文具栏保持 PencilKit 质感（`选择`/`抓手` 激活态统一为 `--freeform-blue`）；右下角配对 `[ − \| 100% \| + \| ⛶ ]` 与 `[ 🗺 ]`（底边对齐、间距 `8px`） | 窄屏/手机自动将缩放与地图按钮移至顶部两侧避让底部工具栏 |
| **④ 上下文操作条 & 独立兄弟弹层** | 选中对象上方 / 独立兄弟浮层 | 紧凑主工具栏（单选 ≤ 4、多选 ≤ 6）+ 互斥兄弟弹层（样式 / 排列 / 更多）；仅流程图节点图形显示四向 `+` 快捷延伸；图片裁剪模式使用白边蓝角 L 型角标与三分法网格 | 样式弹层在元素下方时避让底部旋转抓手（`+48px`）；行内编辑器隐藏外围操作条并提供「完成」胶囊 |

## 3. 移动端与暗色主题规则

- **安全区与避让**：手机端状态胶囊位于 `top: 94px; right: 12px`，缩放胶囊位于 `top: 94px; left: 12px`，`BoardMenuPanel` 位于 `top: 136px; right: 10px`。
- **GPU 性能约束**：`.infinite-board-view:is(.is-phone, .is-tablet)` 下的浮动菜单与缩放胶囊统一 `backdrop-filter: none`。
- **无障碍与键盘**：所有图标按钮具备中文 `aria-label` 与 `title`；支持 `Escape` 关闭菜单；焦点描边使用 `--freeform-blue`。

## 4. 后续功能扩展槽位

| 候选功能 | 推荐入口 | 所属模块 |
|---|---|---|
| **文字框 / 便签 / `[[双链]]` 卡片** | 顶栏或底部 Dock 新增「插入内容」入口（不挤占笔具位） | `src/tools/` + `element-visitor.ts` |
| **矢量形状与磁吸连线箭头** | 与停顿拉直共享几何定义，必要时收纳进「插入」弹窗 | `src/tools/hold-to-shape.ts` + schema v6 |
| **PDF 逐页导入批注** | 挂入现有 `插入图片` 或 `BoardMenuPanel → 画板工具` | `src/assets/` |
| **画板书签 / 视角大纲（Frames）** | 在 `BoardMenuPanel` 增加「视角书签」分组卡片 | `src/ui/` |
| **只读浏览 / 演示模式** | `BoardMenuPanel → 书写辅助` 增加 iOS 开关 | `src/ui/board-menu-panel.ts` |
| **画板内独立纸张属性** | schema v6 将 `paper` 可选写入 `.board`，本机偏好作默认值 | `src/rendering/paper-background.ts` |
