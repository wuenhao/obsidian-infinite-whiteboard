# 大版本发布测试方案（7 层门禁 SOP）

本文档结合全量代码走查、多轮 Codex 深度数据安全审计以及真实用户实测经验，定义 `Infinite Whiteboard` 每个版本（特别是大版本）发版前必须通过的标准测试门禁。

> 配套文档：
> - 快速自动化门禁说明：[RELEASE_ACCEPTANCE.md](./RELEASE_ACCEPTANCE.md)
> - 细粒度测试规范：[TESTING_SPEC.md](./TESTING_SPEC.md)
> - 真机测试执行记录模板：[DEVICE_ACCEPTANCE.md](./DEVICE_ACCEPTANCE.md)

---

## 一、走查沉淀的 4 条测试铁律

1. **接 Obsidian 宿主管线的功能，绝不只测纯函数**
   - 典型教训：单测只校验了画布预览绘制函数 `renderBoardPreviewToCanvas`，未测真实 Obsidian 的 `![[xxx.board]]` 渲染管线，导致上线前用户实测发现实时预览/阅读视图出不来图。
   - 规则：嵌入（实时预览/阅读视图/悬停预览/Canvas 互操作）、文件加载卸载、命令/Ribbon 菜单、插件启停热重载，**必须进入 Gate 6 真机隔离 Obsidian 宿主 E2E**。
2. **数据安全必测“失败 + 并发交错”**
   - 保存、Sync 冲突、崩溃恢复（M03）、附件防误删四条链路，不能只测成功路径，必须覆盖：异步写入中途失败、异步 I/O 期间产生更高版本修订、主动丢弃与后台重试交错、跨窗口/跨标签并发替换。
3. **双内核必测（Chrome + WebKit）**
   - macOS / Windows / Android 基于 Chromium，iPad / iPhone 基于 WebKit；像素渲染、工具栏布局与真实 IndexedDB 事务必须在双引擎同时通过。
4. **发版前真实用户路径走查不可省略**
   - 凡是更新日志、文档或演示视频里会展示的每一个卖点，必须在真实克隆库（非空白库）里按普通用户步骤亲手跑通一遍。

---

## 二、7 层发布测试门禁（Gate 1 → Gate 7）

### Gate 1：静态契约、红线与 17 组核心数据安全回归（自动化，~30s）
- **命令**：`npm run check`、`npm run test:ui-spec`、`npm run test:obsidian-official`、`npm run isolation:check -- "<Vault路径>"`（严格对齐 `scripts/run-acceptance.mjs` 的 Gate 1，并叠加官方商店审核扫描）
- **必过标准**：
  - `tsc --noEmit` 零报错、`esbuild` 生产构建通过、`src/` 对 `main.ts` 零循环依赖。
  - `release:check`：`manifest.json` / `package.json` 版本一致、`isDesktopOnly: false`、**Apple Pencil 冻结块 SHA-256 零变动**。
  - `test:ui-spec`：源码零 `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `cssText` / 内联 `<style>` / `eval` / `navigator.userAgent`；`styles.css` 零 `--interactive-accent`；20 个明暗主题 token 与移动端性能规则完整。
  - `test:obsidian-official`：`eslint-plugin-obsidianmd` 官方审核规则扫描 `obsidianmd/*` Errors / `Risks = 0`（隔离临时目录执行，不污染仓库 `package-lock.json`）。重点防范 `no-unsupported-api`（超出 `minAppVersion`）、`no-static-styles-assignment`、`settings-tab/no-manual-html-headings` 等触发社区商店自动下架的红线（`0.5.0` 曾因此类 7 项 `Risks` 被自动下架）。
  - `isolation:check`：开发版 `infinite-board-dev` 与正式版 `infinite-board` 严格隔离；`--strict` 模式下工作树必须完全干净。
  - **17 组核心数据安全与状态机脚本（`scripts/check-foundation.mjs`）**：
    - **格式迁移与备份**：`v1`–`v6` 无损迁移、升级前原字节备份校验、损坏画板只读修复副本（`check-format-migrations.mjs`、`check-migration-backup.mjs`）。
    - **保存与同步边界**：冲突双副本保留、输入期延迟保存、IME 组合态保护、外部读取失败恢复（`check-save-boundaries.mjs`、`check-session-race.mjs`、`check-document-isolation.mjs`）。
    - **崩溃恢复全集（`CR01`–`CR86`）**：修订号严格绑定、后台转存与显式丢弃分离、预初始化孤儿独立队列与开库失败内存兜底、活跃槽位被替换时的直接孤儿保留、排队与 `stale` 同内容 alias 关联、弹窗保存/丢弃行级互斥、精确 ACK 提交后清理与仅重试 ACK、预初始化 16 条 / 16 MiB 统一预算、全局 alias 上限、读取异常不误删、连续失败不重复镜像、卸载共享身份、草稿与 Pencil 双期限分离（`check-crash-recovery.mjs`）。
    - **附件清理防误删**：IDB 不可用 fail-closed、跨视图在途导入保护、逐文件 `TFile` 身份复检（防止 Sync 同路径同 stat 替换误删）。
    - **嵌入契约（`CR76`）**：原生 `embedRegistry` 注册/刷新/点击打开/归属保护卸载、图片失效立即使在途解码失效、首屏加载去重，以及不支持时平滑回退 `registerMarkdownPostProcessor`（`check-board-embed.mjs`）。

### Gate 2：双引擎渲染像素兼容性（Chrome + WebKit，~5s）
- **命令**：`npm run test:render`（Chrome 与 WebKit 各跑一遍）
- **必过标准**：
  - 笔画压感曲线、荧光笔与裁剪旋转图片输出像素哈希严格匹配基线。

### Gate 3：跨端 UI 布局回归（Chrome + WebKit，~15s）
- **命令**：`npm run test:ui`（Chrome 与 WebKit 各跑一遍）
- **必过标准**：
  - Desktop / Tablet / Phone 三形态工具栏、色板、滑条拖拽、粘贴浮条与手机只读双指缩放无回归。

### Gate 4：功能 E2E、明暗 HMI 与真实 IndexedDB（Chrome + WebKit，~15s）
- **命令**：`node scripts/check-acceptance-features.mjs`、`node scripts/check-indexeddb-recovery.mjs`（双引擎）
- **必过标准**：
  - 5 类元素（笔画/图片/文字便利贴/笔记卡片/图形连线）、4×5 纸张底纹、Hold-to-Shape、PNG/PDF 导出、旋转文本框完成按钮位于 `visualViewport` 内且可点击、设置页与 Light/Dark × 3 形态无报错无溢出。
  - 真实浏览器 IndexedDB：重载恢复、同 scope 并发胜出、配额上限保护、事务回滚、已验证孤儿整页重载存活（`CR77-IDB`）与重载前零未捕获异常。

### Gate 5：大规模性能与包体积预算（自动化，~5s）
- **命令**：`node scripts/check-perf-budget.mjs`
- **硬红线**（1,520 元素 / 100,000 点 / 7.24 MiB）：
  - `parseMs ≤ 80 ms`、`serializeWarmMs ≤ 15 ms`、`serializeMutatedMs ≤ 15 ms`、`indexMs ≤ 25 ms`、`queryMs ≤ 5 ms`。
  - `main.js ≤ 1,887,437 B`（`1.8 MiB` 硬上限）。
- **包体积预警线（黄牌治理）**：
  - 剩余预算 **< 100 KiB** 时触发黄牌预警（当前 `1,430,610 / 1,887,437 B`，余量约 `446.1 KiB`）：大版本合入新功能前必须评估体积增量，必要时先做瘦身或模块治理，禁止临发版调高预算上限。

### Gate 6：真实隔离 Obsidian 宿主 E2E（自动化，~15–20s）
- **命令**：`OBSIDIAN_CHECK_WELCOME=upgrade node scripts/check-obsidian-host.mjs`（独立临时 Vault + 独立 Profile，绝不触碰日常库）
- **必过场景**：
  - 升级保留旧设置并自动生成 `v7` 入门画板（不抢占焦点）；
  - 真鼠标手写绘制、保存、撤销/重做与未完成变换回滚；
  - 完整备份/恢复命令、`v4`→`v6` 迁移前原字节备份、真实冲突双副本保护、关闭失败保底；
  - 30 次切文件 GC 后 DOM 节点与事件监听无泄漏；
  - **`.board` 嵌入全链路**：实时预览（Live Preview）非空像素出图 → 阅读视图（Reading View）出图 → **修改保存自动刷新计数** → **悬停预览（Page Preview）出图** → 点击「打开」按钮跳回 `InfiniteBoardView`；
  - **Obsidian Canvas 互操作**：`.canvas` 文件节点嵌入 `.board` 正常渲染；
  - **强制关闭标签页恢复（`CR49`）**：精确按 `snapshotId` 恢复目标会话快照，绝不误选同路径同 `sessionId` 干扰快照；
  - **插件热重载安全**：连续 2 次禁用 → 重新启用 `infinite-board-dev`，验证 `embedRegistry` / 命令 / Ribbon 图标零残留零重复，重开画板正常且零 `pageerror`。

### Gate 7：Codex 只读审查 + 四端真机矩阵 + 卖点走查（人工/双智能体）
- **A. Codex 只读复审签字**
  - 涉及持久化、同步、崩溃恢复、附件清理、输入路由或 Obsidian 内部 API（如 `embedRegistry`）的变更，必须获得 Codex **`GO / LGTM`**（0 Blocker、0 Major）。
- **B. 四端真机 12 分钟清单**

| 平台 | 预计耗时 | 必测项 |
|---|---:|---|
| **iPad + Apple Pencil** | 5 min | 大画板连续书写 30s 无掉笔卡顿、防手掌误触、Hold-to-Shape、旋转文字 + 软键盘完成按钮、长按画布粘贴图片、**未保存时上滑强杀 Obsidian 后重开验证崩溃恢复弹窗** |
| **iPhone** | 2 min | 只读模式双指缩放无误画、切换批注模式、软键盘弹出不遮挡编辑框、笔记内 `![[xxx.board]]` 自适应宽度 |
| **Obsidian Sync 多设备** | 3 min | Mac 与 iPad 离线同改一画板 → 联网同步确认本地与同步双副本完整保留；新增带图片画板同步到另一端后附件完整加载 |
| **Windows / Android** | 2 min | 中文/特殊字符文件名创建与重命名、`![[xxx.board]]` 实时预览与阅读视图出图、PNG/PDF 导出正常 |

- **C. Release Notes 真实用户走查**
  - 在真实克隆库中，按发版说明与宣传片中的每一个操作步骤从头走一遍，确认旧版本画板打开、编辑、嵌入、导出均无异常。

---

## 三、按版本级别的执行矩阵

| 版本类型 | 必过门禁 | 预计耗时 |
|---|---|---|
| **Patch 补丁版（`0.4.x`）** | `npm run test:obsidian-official`（`0` Risks）+ `npm run test:acceptance -- --strict --vault "<Vault>"`（Gate 1–6 全绿）+ 变更范围 Codex 复审 + 受影响单端验证 | ~10 min |
| **Minor 功能版（`0.x.0`）** | `npm run test:obsidian-official`（`0` Risks）+ Gate 1–6 全绿 + Codex 完整只读复审 `GO` + iPad Pencil 与 Sync 真机验证 + 新功能真实用户走查 | ~30 min |
| **Major 大版本（`x.0.0` 或涉及 Schema / 架构变更）** | `npm run test:obsidian-official`（`0` Risks）+ **Gate 1–7 全部必过** + 四端真机完整矩阵 + 真实旧库升级浸泡测试 + 包体积与性能预算审计 | ~1 hr |

---

## 四、发版签收红线

- **一键总验收命令**：
  ```bash
  npm run test:obsidian-official && npm run test:acceptance -- --strict --vault "/path/to/YourVault"
  ```
- **发布证据留存**：每次正式发版前保留对应的 `acceptance-reports/acceptance-YYYYMMDD-HHMMSS.md`（必须显示 `PASS` 且 `0 failed, 0 skipped`）及 Codex 终审报告。
- **权限红线**：未收到用户明确指令（如 `确认发布 X.Y.Z`）前，严禁修改正式版版本号、打 tag、推送远程或改动 `public-release` / 正式版插件目录。
