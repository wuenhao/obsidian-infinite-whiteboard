# 版本发布验收测试方案（6 道自动化门禁 + 2 分钟真机清单）

本方案的目标是把能自动化验证的内容全部交给脚本一次性跑完，让你每次大版本只需要花 **~2 分钟** 验证无法被模拟的物理硬件和真实云同步行为。

## 一、一键验收命令

在 `Infinite-Whiteboard-dev`（`dev` 分支）执行：

```bash
# 完整 6 道门禁验收（含真实隔离 macOS Obsidian 宿主 E2E）
npm run test:acceptance

# 附带开发/正式版双通道隔离校验
node scripts/run-acceptance.mjs --vault "/path/to/YourVault"

# 快速回归（跳过真实 Obsidian 启动，适合日常开发）
node scripts/run-acceptance.mjs --quick

# CI / 无桌面宿主模式
npm run test:acceptance:ci
```

> **双引擎说明**：本机已安装 Playwright WebKit，Gate 2 / 3 / 4 会自动同时运行 Chrome 与 WebKit（接近 Safari / iPadOS 渲染内核）。在未安装 WebKit 的机器上可执行 `npx playwright install webkit` 开启。

每次运行都会在 `acceptance-reports/acceptance-YYYYMMDD-HHMMSS.md` 生成带构建指纹（分支、提交、dirty 文件数、`main.js` SHA-256、Pencil 冻结校验、性能指标与门禁表）的验收报告。该目录已加入 `.gitignore`，不会污染代码提交。

---

## 二、6 道自动化门禁说明

| 门禁 | 覆盖内容 | 对应命令 |
| --- | --- | --- |
| **Gate 1：核心与契约** | 17 组基础测试（Schema v1–v6 迁移、备份/恢复、冲突保护、崩溃恢复 `CR01`–`CR86`、嵌入契约 `CR76`、会话竞态、百万点边界等）、`tsc --noEmit`、生产构建 `esbuild`、`release:check`（Apple Pencil SHA-256 冻结校验）、`src/` 零循环引用检查；**正式发版前叠加 Obsidian 官方 `eslint-plugin-obsidianmd` 扫描（`0` `obsidianmd/*` Risks 门禁）** | `npm run check`（发版必加 `npm run test:obsidian-official`） |
| **Gate 2：像素渲染基线** | Chrome（及已安装的 WebKit）对比基线 `02253e1` 的笔画压感曲线、荧光笔与裁剪旋转图片输出像素 SHA-256 | `npm run test:render` |
| **Gate 3：跨端布局回归** | 真实 Obsidian `app.css` + `styles.css` 在桌面 / 平板 / 手机三种形态下的工具栏、色板、滑条拖拽、粘贴浮条、画板菜单与缩放胶囊回归 | `npm run test:ui` |
| **Gate 4：功能与明暗 HMI** | 纸张 4×3 像素区分与点击持久化、停顿自动拉直（Hold-to-Shape）+ 单步撤销、真实 Canvas PNG/PDF 导出（文件头/尾校验）、网格式整理 + 撤销、未关联附件仅移入系统回收站（禁用 `vault.delete`）、损坏画板只读修复副本、`PluginSettingTab` 冒烟、亮色/暗色 × 桌面/平板/手机无溢出无报错 | `npm run test:features` |
| **Gate 5：性能与体积预算** | 1,520 元素 / 10 万点 / 7.24 MB 大板冷暖基准与硬阈值：`parseMs ≤ 80`、`serializeWarmMs / serializeMutatedMs ≤ 15`、`indexMs ≤ 25`、`queryMs ≤ 5`、`main.js ≤ 1.8 MiB` | `npm run test:perf-budget` |
| **Gate 6：真实 macOS 宿主** | 在全新临时 Vault 与独立 `--user-data-dir` 启动真正的 macOS Obsidian（绝不连接日常实例），实测欢迎引导 v7 升级创建、手写保存、撤销/重做、备份/恢复命令、v4→v6 迁移备份、冲突保护、关闭失败兜底、30 次切换防 DOM 泄漏、原生 `.board` 嵌入全链路、Canvas 互操作、强制关闭会话快照恢复与热重载安全 | `OBSIDIAN_CHECK_WELCOME=upgrade npm run test:host` |

---

## 三、分级验收策略（最小化人工测试）

| 变更级别 | 示例 | 自动化要求 | 人工真机成本 |
| --- | --- | --- | --- |
| **Tier A（重构 / UI 微调）** | 模块拆分、样式微调、文案优化、且 Pencil 冻结哈希未变 | 跑通 Gate 1–5（`--quick`），重大重构跑通 Gate 1–6 | **~1 分钟**：iPad 随便写几笔 + 切换一次纸张 |
| **Tier B（大版本 / 存储 / 新功能）** | 新增核心功能、修改持久化/同步逻辑、或拟发布正式版 | 必须完整跑通 **Gate 1–6** 且无 `FAIL` | **~2 分钟**：下方 4 项真机清单 |

---

## 四、2 分钟纯真机验收清单（仅剩无法模拟的物理项）

1. **iPad Apple Pencil 手感与手势（30 秒）**：连续快速书写、手掌误触抑制、画线停顿自动拉直、右上角菜单切换纸张。
2. **iPad 系统级粘贴（20 秒）**：长按画布粘贴一张剪贴板图片。
3. **真实 Obsidian Sync 往返（40 秒）**：Mac / iPad 一端编辑保存 → 等同步完成 → 另一端打开确认笔迹与图片完整无冲突。
4. **Windows 导出与路径检查（30 秒）**：在 Windows 打开画板并执行一次 PNG/PDF 导出，确认文件可正常打开。

---

## 五、正式发布门禁

- 正式发版前必须额外通过 `npm run test:obsidian-official`（Obsidian 官方 `eslint-plugin-obsidianmd` 扫描，`0` `obsidianmd/*` Risks 门禁），避免上架后被社区商店自动下架。
- 未收到用户明确指令 **`确认发布 X.Y.Z`** 前，严禁修改正式版版本号、提交 tag、推送或改动 `public-release` / 正式版插件目录。
- 每次正式发布前，保留一份本次 `acceptance-reports/acceptance-*.md` 作为发布依据。
