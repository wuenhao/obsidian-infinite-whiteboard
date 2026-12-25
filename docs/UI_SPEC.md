# Infinite Whiteboard UI 设计规范（Apple 无边记设计语言）

> 本规范是 Infinite Whiteboard 所有界面设计与样式修改的**唯一权威标准**。任何新增面板、按钮、浮层、交互手柄或样式调整都必须遵守本规范，并通过 `npm run test:ui-spec` 静态校验与 Gate 4 双引擎（Chrome + WebKit）浅/深色 × 桌面/平板/手机运行时校验。

---

## 1. 设计原则与四区空间架构

产品整体对齐 **Apple 无边记（Freeform）** 的克制、清晰、原生质感，**禁止继承宿主 Obsidian 紫色主题**（严禁使用 `--interactive-accent`）。

| 区域 | 位置 | 常驻内容 | 硬性约束 |
|---|---|---|---|
| **① 顶部工具栏** | 视图标题栏右侧 | 固定 **6 槽位**：`撤销` · `重做` · `+ 插入元素` · `图形工具条` · `纸张与背景`（`sticky-note` 折角纸张图标）· `画板设置`（`settings` 齿轮图标） | 隐藏画板视图原生 `...` 更多按钮（仅隐藏 `.view-actions > .view-action:not(.infinite-board-header-action)`）；桌面按钮 `32×32px`（触控 `44×44px`），圆角 `9px` |
| **② 浮层面板群** | 右上角 / 侧边 / 右下 | `InsertMenuPanel`、`PaperMenuPanel`、`BoardMenuPanel`（互斥，内含「诊断与日志」与「界面大小」）；`ShapePaletteBar`（左右停靠为**单列极窄竖条 `~50px`**，顶部带拖动手柄可上下滑动并磁吸顶/中/底三档，可切顶部、可收起、可关闭）；`BrushSettingsPanel`；`BoardMinimapView` | 互斥弹窗宽度 `min(312px, calc(100% - 24px))`，圆角 `20–22px`；严禁遮挡中心书写区或溢出视口 |
| **③ 底部常驻区** | 底部居中 + 右下配对 | 居中 PencilKit 文具 Dock（选择/抓手 + 画笔轨 + 颜色圆点 + 收起；桌面端悬停预览 `-5px`，点击选中**立即完全伸出 `-16px`**，再点击打开笔刷设置）；右下角配对 `[ − \| 100% \| + \| ⛶ ]`（`zoom-pill`）与 `[ 🗺 ]`（`minimap-toggle`）；支持 `界面大小：自动 / 紧凑 / 舒适`（14 寸 Mac 与 12.9 寸 iPad 保持 `1.0`，Windows 与窄/低桌面窗口自动缩放至 `0.84–0.88`） | 桌面与平板端三者**下边缘对齐（误差 ≤ 1px）**，`zoom-pill` 与 `minimap-toggle` 间距 `8px`（允许 `6–12px`）；窄屏/手机自动避让至顶部左右 |
| **④ 上下文选择区** | 选中对象上方 + 兄弟浮层 | 紧凑主工具栏（**单选 ≤ 4 按钮、多选 ≤ 6 按钮**）+ 3 个互斥独立兄弟弹层（样式 / 排列 / 更多，**内部统一使用 `.infinite-board-freeform-card` 圆角分组卡片 + `0.5px` 内缩分隔线 + 蓝色引导图标**） | 弹层必须作为 `contentEl` 兄弟节点挂载（绝不放进滚动容器内裁剪）；行内编辑文字时自动隐藏选择工具栏 |

---

## 2. 设计令牌表（Design Tokens）

所有语义变量统一定义在 `.infinite-board-view`（浅色）与 `.theme-dark .infinite-board-view`（深色）：

| 令牌 | 浅色模式 | 深色模式 | 用途 |
|---|---|---|---|
| `--freeform-blue` | `#007aff` | `#0a84ff` | 主交互强调色、Tier-1 选中实底、选中环、焦点描边、滑块强调色 |
| `--freeform-blue-soft` | `rgba(0, 122, 255, 0.12)` | `rgba(10, 132, 255, 0.22)` | Tier-2 卡片/色调柔和选中底、`+ 书签` 胶囊底 |
| `--freeform-green` | `#34c759` | `#30d158` | iOS 开关开启态、已保存状态圆点 |
| `--freeform-amber` | `#ff9f0a` | `#ffd60a` | 未保存 / 保存中状态圆点 |
| `--freeform-red` | `#ff3b30` | `#ff453a` | 危险操作（删除）、错误 / 冲突状态圆点 |
| `--freeform-sheet-bg` | `rgba(247, 247, 250, 0.84)` | `rgba(34, 34, 38, 0.84)` | 桌面端毛玻璃弹窗底色 |
| `--freeform-sheet-solid` | `#f5f5f8` | `#232327` | 移动端 / 平板端实色弹窗底色 |
| `--freeform-card-bg` | `rgba(255, 255, 255, 0.96)` | `rgba(48, 48, 52, 0.94)` | 分组卡片底色 |
| `--freeform-pill-bg` | `rgba(255, 255, 255, 0.86)` | `rgba(42, 42, 46, 0.86)` | 桌面端浮动胶囊底色 |
| `--freeform-pill-solid` | `#ffffff` | `#2c2c30` | 移动端 / 平板端实色胶囊底色 |
| `--freeform-sep` | `rgba(60, 60, 67, 0.11)` | `rgba(255, 255, 255, 0.11)` | `0.5px` 分隔线 |
| `--freeform-fill` | `rgba(118, 118, 128, 0.11)` | `rgba(120, 120, 128, 0.26)` | 分段轨道底、圆形关闭按钮底、滑块轨道底 |
| `--freeform-hover` | `rgba(118, 118, 128, 0.08)` | `rgba(255, 255, 255, 0.08)` | 悬停态背景 |
| `--freeform-label` | `#1c1c1e` | `#f2f2f7` | 主文字 / 主图标 |
| `--freeform-secondary` | `#6e6e73` | `#a1a1a6` | 分组小标题 / 次要说明 / 关闭图标 |
| `--freeform-tertiary` | `#aeaeb2` | `#636366` | 禁用态 / 弱提示 |
| `--freeform-blur` | `blur(32px) saturate(1.8)` | `blur(32px) saturate(1.8)` | 桌面毛玻璃（移动端强制 `none`） |
| `--freeform-card-shadow` | 轻量卡片阴影 + 0.5px 描边 | 深色卡片阴影 + 0.5px 描边 | 分组卡片 |
| `--freeform-shadow` | 浮层投影 + 0.5px 高光内沿 | 深色浮层投影 + 0.5px 高光内沿 | 大型弹窗与浮层 |
| `--freeform-pill-shadow` | 胶囊投影 + 0.5px 高光内沿 | 深色胶囊投影 + 0.5px 高光内沿 | 工具栏 / 缩放胶囊 / 状态胶囊 |

> **硬性禁令**：`styles.css` 内禁止出现 `--interactive-accent`。所有颜色与强调态必须引用 `--freeform-*` 令牌。

---

## 3. 两级统一选中态规范

为彻底杜绝不同控件选中态混用（如灰底、白底、半透蓝底混杂），所有 `.is-active` 严格划分为两级：

### Tier 1 — 模式开关 / 功能按钮 / 分段控制器
- **未选中**：透明或轨道底色 + `--freeform-label` / `--freeform-secondary`。
- **选中（`.is-active`）**：**实底 `var(--freeform-blue)` + `#ffffff` 文字与图标**（可配 `0 1px 4px rgba(0, 122, 255, 0.28–0.36)` 轻量蓝晕）。
- **适用控件（全部 9 类，浅/深色统一执行）**：
  1. 顶部工具栏激活按钮（`.infinite-board-header-action.is-active`）
  2. 底部导航工具 `选择` / `抓手`（`.infinite-board-navigation-tool.is-active`）
  3. 纸张与背景 — 线条间距分段（`.infinite-board-density-chip.is-active`）
  4. 笔刷面板 — 笔迹风格 / 擦除方式 / 选择方式分段（`.infinite-board-option.is-active`）
  5. 选择工具栏按钮（`.infinite-board-selection-action.is-active`）
  6. 样式弹层 — 字号预设（`.infinite-board-font-chip.is-active`）
  7. 样式弹层 — 连线方式 / 线型（`.infinite-board-style-chip.is-active`）
  8. 图形工具条 — 快速连线模式（`.infinite-board-shape-bar-connect.is-active`）
  9. 右下角导航地图开关（`.infinite-board-minimap-toggle.is-active`）

> **严禁**：出现灰色激活态、浅色白底/深色半透蓝底混搭或 `--interactive-accent` 紫底。

### Tier 2 — 自带内容色块的选择项
- **颜色圆点（底部色板 / 笔刷色盘 / 样式弹层色点）**：禁止实底覆盖，统一使用双层选中环：`box-shadow: 0 0 0 2px var(--freeform-card-bg), 0 0 0 3.8px var(--freeform-blue)`。
- **纸张纹路缩略图 / 壁纸色调卡片**：统一使用 `var(--freeform-blue-soft)` 浅蓝底 + `var(--freeform-blue)` 描边与文字标签。

---

## 4. 统一组件库规格

| 组件 | 尺寸与圆角 | 视觉细节 |
|---|---|---|
| **浮层容器**（菜单 / 笔刷 / 地图 / 图形条） | 圆角 `20–22px`，`border: 0` | 桌面使用 `--freeform-sheet-bg` + `--freeform-blur` + `--freeform-shadow`；平板/手机使用 `--freeform-sheet-solid` + `backdrop-filter: none` |
| **浮层标题栏** | 标题 `16px / 650 / -0.015em`（小地图 `13px / 650`） | 右侧关闭按钮统一为 `28×28px`（小地图 `24×24px`）圆形，`background: var(--freeform-fill); color: var(--freeform-secondary)` |
| **分组卡片** `.infinite-board-freeform-card` | 圆角 `14px`，内边距 `8–12px` | `--freeform-card-bg` + `--freeform-card-shadow`；行间分隔线 `0.5px solid var(--freeform-sep)`；分组小标题 `12px / 500 / --freeform-secondary` |
| **分段控制器** | 轨道 `border-radius: 9px; padding: 2px; background: var(--freeform-fill)` | 子项无边框、`border-radius: 7px; height: 26–28px; font-size: 12px`；激活态遵守 Tier 1 |
| **滑块** | 轨道高 `4px`，全圆角 `--freeform-fill` | `accent-color: var(--freeform-blue)`，`20×20px` 圆形白色滑柄（轻阴影），右侧数值 `font-variant-numeric: tabular-nums` |
| **iOS 拨动开关** | 轨道 `42×25px`，圆角 `999px` | 开启 `--freeform-green`，滑柄 `21×21px` 白圆平滑位移（移动端关闭过渡） |
| **诊断面板** `.infinite-board-diagnostics` | 圆角 `22px`，宽 `min(326px, calc(100% - 24px))` | 统一 Freeform 弹窗与分组卡片（环境与画板 / 存储与性能 / 输入与 Pencil / 最近插件事件）+ 实底蓝钮「复制完整诊断日志」；覆盖全插件事件而非仅限 Pencil |
| **画布选框与手柄** | `#007aff` 实线选框 + 白底蓝边圆角手柄 | 盒元素带 4 角圆点 + 4 边胶囊（边长 ≥ `56px` 显示）+ 底部单圆弧旋转抓手；**样式弹层开在元素下方时必须避让旋转抓手（`elementBottom + 48px`）** |
| **四向 `+` 快捷延伸** | 圆形 `26×26px`，GPU `translate3d` 定位 | **仅限流程图节点图形**（`supportsQuickAddHandles`：`rectangle` / `ellipse` / `diamond` / `pill` / `cylinder`）；便利贴、文字框、笔记卡片、分组框、图片、连线严禁显示 |
| **图片裁剪模式** | 白底蓝线 L 型四角标 + 四边短条 + 虚线边框 | 拖拽裁剪时显示三分法网格；「更多」菜单在 `crop !== {0,0,1,1}` 时提供「还原裁剪」 |

---

## 5. 深色外观与自适应墨水规范

- 纸张支持 4 种纹路（方格 / 点阵 / 横线 / 空白）× 3 档间距（紧凑 / 标准 / 宽松）× 5 种色调（3 浅 + 2 深：`dark #1e1e20`、`midnight #161c26`）。
- 默认开启「跟随 Obsidian 深色外观」，响应 `css-change` 实时刷新画板与 Markdown 嵌入卡片。
- **数据只读原则**：深色壁纸下仅在**显示层**（[dark-theme-colors.ts](file:///Users/wuenhao/Documents/ChatGPT/Infinite-Whiteboard-dev/src/rendering/dark-theme-colors.ts)）将近黑中性色自适应提亮为 `#f2f2f7`，**严禁改写 `.board` 持久颜色值**；PNG / PDF 导出默认跟随当前屏幕底色。

---

## 6. Obsidian 宿主防御、移动端性能与审核红线

1. **CSS 特异度防御**：所有插件按钮必须使用 `body .infinite-board-view button.<class>`（特异度 ≥ `(0,2,2)`），显式重置 `box-sizing: border-box; margin: 0; border: 0; box-shadow: none !important;`，并对图标加 `> svg { flex: 0 0 auto; }`，防止被 Obsidian iPad `app.css`（`.is-tablet button:not(.clickable-icon)`）挤压变形或加上默认阴影。
2. **移动端性能红线**：`.infinite-board-view:is(.is-phone, .is-tablet)` 下强制：
   - `--freeform-blur: none` 且 `backdrop-filter: none` / `-webkit-backdrop-filter: none`；
   - 弹窗与胶囊改用 `--freeform-sheet-solid` / `--freeform-pill-solid` 与轻量阴影；
   - 所有交互按钮 `transition: none !important`，所有入场/脉冲动画 `animation: none !important`。
   - 新增按钮选择器必须同步加入该零过渡列表。
3. **社区插件审核红线**：`src/` 与 `main.ts` 中严禁出现 `.innerHTML`、`.outerHTML`、`insertAdjacentHTML`、`<style`、`.cssText`、`navigator.userAgent`、`document.write(`、`eval(`。
4. **无障碍**：所有图标按钮必须具备中文 `aria-label` 与 `title`；开关/切换按钮维护 `aria-pressed`、`aria-expanded` 或 `aria-checked`；浮层支持 `Escape` 关闭。

---

## 7. UI 变更交付清单（Design Review Checklist）

每次新增或修改 UI 后，合入 `dev` 前必须逐项确认：
- [ ] 已使用 `--freeform-*` 令牌，未引入 `--interactive-accent` 或硬编码冲突色。
- [ ] 激活态符合 Tier 1 / Tier 2 规范（无灰色选中态或浅深割裂）。
- [ ] 浮层圆角、标题字重、关闭按钮、卡片阴影、分隔线、分段轨道均与 §4 对齐。
- [ ] 移动端零模糊/零过渡列表已包含新增按钮选择器。
- [ ] 图标按钮具备中文 `aria-label`、`title` 与对应 `aria-*` 状态。
- [ ] 已通过 `npm run test:ui-spec` 与 `npm run test:acceptance`（Gate 3 + Gate 4 双引擎）。
- [ ] 已生成并目视检查 **浅色与深色** 关键界面截图（确认无重叠、裁切、抓手遮挡或低对比度）。
