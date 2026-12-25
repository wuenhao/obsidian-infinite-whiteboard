# Infinite Whiteboard 测试与验收规范

> 本规范是 Infinite Whiteboard 所有功能开发、Bug 修复、重构、UI 调整与发版前验收的**唯一权威标准**。原则：**先保护用户数据与 Apple Pencil 书写体验，再追求功能迭代速度；严禁仅凭桌面构建通过宣称多端可用。**

---

## 1. 测试铁律与证据分层（L0–L6）

### 不可妥协的 4 条铁律
1. **用户数据零丢失**：旧版 `.board` 向前兼容、序列化白名单纯净、未知/损坏文件只读保护、清理附件只走系统回收站（严禁 `vault.delete`）。
2. **Apple Pencil 冻结基线**：`main.js` 中 `onCanvasPointerDown` 至 `touchPoint` 切片 SHA-256 必须与发布基线完全一致（Gate 1 强制校验）。
3. **旧笔迹与图片像素兼容**：不得修改 `drawStrokeElement` 与 `drawImageElement`；Chrome 与 WebKit 基准像素哈希必须零漂移（Gate 2 强制校验）。
4. **开发/正式物理隔离**：开发安装只能使用 `npm run dev:install -- "<vault>/.obsidian/plugins/infinite-board-dev"`，并由 `npm run isolation:check` 校验；严禁触碰 `infinite-board` 与用户 `data.json` / `.board`。

### 证据分层（汇报必须如实标注层级）

| 层级 | 验证环境 | 覆盖内容 | 不能证明的内容 |
|---|---|---|---|
| **L0 静态契约** | Node / grep / tsc | TypeScript 严格检查、零循环依赖、运行时无桌面专用 API、Pencil 冻结哈希、`UI_SPEC` 静态规范 | 运行时交互与视觉表现 |
| **L1 纯逻辑单测** | Node (`tests/core.test.ts`) | 解析/迁移、序列化、空间索引、撤销/重做、几何运算、状态机（如 `HoldToShapeScheduler`） | DOM 样式与浏览器行为 |
| **L2 渲染像素兼容** | Playwright (Chrome + WebKit) | 旧笔迹与裁剪/旋转图片基准像素哈希 | 真机 Pencil 压感与帧率 |
| **L3 跨端 UI & 交互 E2E** | Playwright (Chrome + WebKit) | 浅/深色 × 桌面/平板/手机布局、真实事件链交互、Tier-1 选中态色值、导出/修复/菜单 | 真实 Electron 生命周期与物理触控 |
| **L4 性能与包体预算** | Node 基准脚本 | 1520 元素 / 100k 点 / 7.24 MB 画板的解析、序列化、索引、查询延迟与 `main.js` 体积 | iPad 真机主线程抖动 |
| **L5 隔离真实宿主** | 独立临时 Vault + macOS Obsidian | 插件加载、真实保存/备份/恢复/冲突/升级、引导看板版本 | iPadOS / iOS / Windows 差异 |
| **L6 真机验收** | 物理 iPad / Windows / 手机 | Apple Pencil 连写压感、单指手势、键盘弹起/收起、深浅主题、Obsidian Sync 同步 | —（最终依据） |

---

## 2. 变更类型 → 必补测试与必跑门禁矩阵

| 变更类型 | 必补测试 | 必跑命令 | 截图复核 | 真机验收 |
|---|---|---|---|---|
| **UI / CSS / HMI 调整** | `test:ui-spec` + Gate 4 运行时校验（尺寸/选中态/不越界） | `npm run build && npm run test:acceptance` | **必须**（浅色 + 深色） | 建议 iPad/手机 |
| **交互 / 选择 / 工具逻辑** | 单测 + 真实 `PointerEvent`/`click` E2E + 一步 `undo`/`redo` | `npm run build && npm run test:acceptance` | 若改选框/手柄则必须 | **必须** iPad |
| **Bug 修复** | **必须**补能复现原缺陷的回归测试（单测 + E2E） | `npm run build && npm run test:acceptance` | 涉及视觉则必须 | 原复现设备必测 |
| **渲染 / 笔迹引擎** | 几何/压感/擦除字段保留单测 + 像素防撕裂校验 | `npm run build && npm run test:acceptance` | **必须**（对比效果） | **必须** iPad 连写 |
| **Schema / 迁移 / 持久化 / Sync** | 连续迁移、损坏只读保护、冲突副本、附件回收站单测 | `npm run build && npm run test:acceptance` | 否 | **必须** 双端 Sync |
| **发版前夕** | 全部历史回归 + 手动确认发布范围与版本号 | `npm run test:acceptance -- --vault "<日常Vault>"` | **必须** | **必须** 全目标端 |

---

## 3. 真实用户路径 E2E 编写规范（防“假通过”）

为了避免“单测全绿但用户真机点不动”，E2E 测试（[check-acceptance-features.mjs](file:///Users/wuenhao/Documents/ChatGPT/Infinite-Whiteboard-dev/scripts/check-acceptance-features.mjs)）必须遵守：

1. **模拟真实输入事件**：优先通过 `click()`、`PointerEvent`（含 `pointerdown` / `pointermove` / `pointerup` / `pointercancel`）、`FocusEvent` 驱动真实 DOM 与视图事件，禁止只直接调用内部 helper 方法就宣称端到端通过。
2. **覆盖真实操作边界**：
   - 双击/双点：带 `3–5px` 微抖动；覆盖打开后 `180ms` 内的误失焦保护；覆盖分组内元素与抓手模式。
   - 拖拽类交互（移动/缩放/裁剪/旋转）：拖拽中途**必须显式调用 `render()` / `selectionToolbarView.update()`**，防止“第一帧被工具栏刷新杀掉”这类隐蔽回归。
   - 停顿类交互（如自动拉直）：模拟 `80ms` 内连续快速 `pointermove` 后停顿等待阈值，并在拉直后再触发抬笔 `pointerup` 验证无多余尾刺。
   - 撤销链路：每个持久修改验证一步 `undo()` 完整回退（包括关联连线箭头）。
3. **测试夹具不可失真**：
   - 修改元素位置/属性必须走命令链路（例如 `recordSelectionUpdate`），**严禁直接原地改对象坐标**（否则与命令快照/空间索引脱节导致误测）。
   - 多个待测试元素必须错开坐标放置，避免默认重叠在视口中心引发命中错位。

---

## 4. UI 规范自动化校验与视觉核查

1. **静态 UI 规范门禁**：`npm run test:ui-spec`（[check-ui-spec.mjs](file:///Users/wuenhao/Documents/ChatGPT/Infinite-Whiteboard-dev/scripts/check-ui-spec.mjs)），已纳入 Gate 1，自动检查：
   - `styles.css` 零 `--interactive-accent`；
   - 浅色与深色 `--freeform-*` 核心令牌齐全；
   - 移动端（`.is-phone, .is-tablet`）强制 `--freeform-blur: none`、`backdrop-filter: none`、`transition: none !important`、`animation: none !important`；
   - `src/` 与 `main.ts` 零 Obsidian 审核禁用写法（`innerHTML`、`outerHTML`、`insertAdjacentHTML`、`<style`、`cssText`、`navigator.userAgent`、`document.write(`、`eval(`）。
2. **运行时 UI 一致性门禁**（Gate 4 Chrome + WebKit，浅/深色 × 桌面/平板/手机）：
   - 校验全部 **9 类 Tier-1 `.is-active` 控件**计算背景色严格为 `rgb(0, 122, 255)`（浅色）/ `rgb(10, 132, 255)`（深色），文字/图标色为 `rgb(255, 255, 255)`；
   - 校验按钮与 SVG 未被 Obsidian `app.css` 挤压、圆形色点未变成椭圆、浮层不越出视口、桌面/平板底部三控件底边对齐（误差 ≤ `1px`）。
3. **视觉截图核查**：新增或修改 UI 后，必须使用 Playwright 抓取浅色与深色截图（临时存放在 scratch/tmp，不污染仓库），用人眼或视觉审查工具逐张确认无遮挡、无裁切、无低对比度、无抓手重叠。

---

## 5. 全量 6 关验收流水线与性能预算

| 关卡 | 内容 | 命令 / 开关 |
|---|---|---|
| **Gate 1** | 核心单测 + TypeScript 严格检查 + esbuild + `release:check`（Pencil 冻结 SHA-256）+ 零循环依赖 + **`UI Spec 静态契约`** +（可选渠道隔离校验） | `npm run check`、`npm run test:ui-spec` |
| **Gate 2** | Chrome 与 WebKit 旧笔迹及图片渲染像素哈希对比 | `npm run test:render` |
| **Gate 3** | Chrome 与 WebKit 三端（tablet / desktop / phone）工具栏、滑块、手势回归 | `npm run test:ui` |
| **Gate 4** | Chrome 与 WebKit 功能 E2E + 浅/深色 × 三端 HMI & Tier-1 选中态校验 | `node scripts/check-acceptance-features.mjs` |
| **Gate 5** | 1520 元素 / 100k 点 / 7.24 MB 大画板性能预算与 `main.js` 体积预算 | `node scripts/check-perf-budget.mjs` |
| **Gate 6** | 真实隔离临时 Vault + macOS Obsidian 宿主 E2E | `npm run test:host` |

常用运行方式：
```bash
npm run test:acceptance                        # 全量 6 关
npm run test:acceptance -- --quick             # 跳过 Gate 6（开发中间态快速验证）
npm run test:acceptance -- --vault "<日常Vault>" # 同时执行 dev/release 渠道隔离校验
```

**硬性性能预算**（超出即 FAIL）：
- `parseMs ≤ 80ms`
- `serializeWarmMs ≤ 15ms`
- `indexMs ≤ 25ms`
- `queryMs ≤ 5ms`
- `mainJsBytes ≤ 1,415,577`（约 1.35 MB）

---

## 6. Bug 修复强制闭环流程

1. **复现与定因**：先定位真实根因，不得猜测性重写输入或渲染链路。
2. **编写回归测试**：在 `tests/core.test.ts` 与/或 `scripts/check-acceptance-features.mjs` 补齐能稳定复现问题的断言。
3. **最小手术修复**：严格遵循模块边界与冻结块保护。
4. **全量验收**：运行 `npm run build && npm run test:acceptance`，必须 `0 failed`。
5. **视觉核查**（涉及 UI/绘图时）：检查浅/深色截图并修复细节问题后重跑验收。
6. **开发通道安装与隔离校验**：
   ```bash
   npm run dev:install -- "/Users/wuenhao/Documents/Obsidian仓库/.obsidian/plugins/infinite-board-dev"
   npm run isolation:check -- "/Users/wuenhao/Documents/Obsidian仓库"
   ```
7. **本地提交**：仅在 `dev` 分支提交；未获明确指令禁止升版本号、合并 `public-release`、推送或打 tag。

---

## 7. 真机验收清单与发布门禁

- **iPad（重点设备）**：
  - Apple Pencil 快速连续书写不漏笔、不断线、压感顺畅；
  - 便利贴 / 文字 / 图形双击编辑，键盘弹出/收起后笔尖坐标零偏移；
  - 单指点选与双击编辑不破坏双指缩放/平移；
  - 停顿自动拉直（直线/箭头/矩形/椭圆）无抬笔尾刺；
  - 图片进入裁剪模式、拖拽 L 型角标裁剪、在「更多」菜单点击「还原裁剪」；
  - 深色主题自动切换深色壁纸且黑色笔迹清晰可见；
  - Obsidian Sync 跨端同步无冲突覆盖。
- **Windows / 手机**：常规书写、选框操作、导出 PNG/PDF、暗色外观、窄屏安全区无遮挡。
- **发布门禁**：仅当用户明确发送类似 **「确认发布 X.Y.Z」** 后，才允许同步版本号、执行最终验收、提升至 `public-release` 并发布；发布后提醒桌面端重载插件、移动端彻底退出重开。
