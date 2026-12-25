# 无限白板 · Infinite Whiteboard

**一张画板，所有设备继续。**

无限白板是一款支持 **iPad、Mac、Windows、iPhone（iOS）和 Android** 的跨平台无限画布插件。在 iPad 上手写批注，在 Mac 或 Windows 上整理截图与资料，在 iPhone 或 Android 上随时查看并继续编辑；通过你已有的 Obsidian 同步方式，在不同设备间打开同一个 `.board` 文件。

<p align="center">
  <img src="https://raw.githubusercontent.com/wuenhao/obsidian-infinite-whiteboard/HEAD/docs/screenshots/ipad-multiplatform.png" alt="无限白板在 iPad 上使用" width="72%">
  <img src="https://raw.githubusercontent.com/wuenhao/obsidian-infinite-whiteboard/HEAD/docs/screenshots/mobile-multiplatform.jpg" alt="无限白板在手机上使用" width="23%">
</p>

**多端支持：iPadOS · macOS · Windows · iOS · Android**

Infinite Whiteboard is a cross-platform infinite canvas plugin for **iPad, Mac, Windows, iPhone, and Android**. Sketch with Apple Pencil or touch on iPad, organize screenshots and references on desktop, and continue on your phone whenever inspiration strikes.

## Features

Items marked **(New)** were added after the `0.4.84` community release.

- Infinite canvas with pan, zoom pill, **Fit to Screen**, **Minimap & viewport bookmarks** **(New)**.
- **Calligraphy ink engine** with corner-preserving smoothing, speed taper, and live preview **(New)**.
- Apple Pencil writing with ballpoint, fountain pen, highlighter, and laser tools (original pressure samples & immutable brush snapshots).
- **6 favorite brush presets** & custom color picker **(New)**.
- **Hold to Straighten (Hold-to-Shape)**: pause ~0.5s to snap lines, arrows, boxes, and circles into native strokes **(New)**.
- **Standalone Paper & Background picker**: grid, crisp dot grid, ruled, or plain; 3 densities; 5 light/dark tones; **Follow Obsidian dark mode** with non-destructive ink inversion **(New)**.
- **Dockable Shape Palette**: 8 flowchart & architecture shapes, orthogonal connectors, and 4-way quick-add handles **(New)**.
- **Text boxes, sticky notes, linked Obsidian note cards**, unified font sizing, refined selection popovers & **live Markdown embed previews** **(New)**.
- Drag, select, or paste screenshots and photos, then crop, rotate, or lock them.
- Partial or whole-stroke erasing with one-step undo per gesture.
- Rectangle selection, freehand lasso, multi-select transforms, **grouping, batch restyle, grid arrange**, alignment, and distribution **(New)**.
- **Export PNG & PDF** with selectable Vault or local destination folder (matches screen wallpaper) & **Copy Selection as HD Image** **(New)**.
- **Quick New Board** from the folder context menu or Board Settings **(New)**.
- **Full Chinese / English UI** with **Follow Obsidian** language & **adaptive toolbar size** **(New)**.
- **Backup & restore bundles**, **safe repair copy**, **safe trash**, and **multi-category plugin diagnostics** **(New)**.
- **Bilingual handwritten feature guide** (pure native strokes) **(New)**.
- Local-first storage with no telemetry, online service, or automatic board upload.

## Installation

1. Open **Settings → Community plugins** in Obsidian.
2. Turn off Restricted Mode.
3. Select **Browse** and search for **Infinite Whiteboard**.
4. Install and enable the plugin.

## Usage

1. Select the pen icon in the left ribbon, right-click any folder, or run **Create new infinite whiteboard** from the command palette.
2. Write on the canvas, insert shapes/stickies/note cards, drag in images, or paste screenshots.
3. Use the stationery toolbar to switch brushes, favorite presets, laser, and eraser tools.
4. Use the top toolbar to undo, redo, insert elements, toggle the dockable shape bar, switch paper & dark wallpaper, or open Board Settings.
5. Boards are saved as `.board` files inside the vault and can be viewed across devices with Obsidian Sync.

## Compatibility and data

- Minimum Obsidian version: `1.5.0`.
- Supported platforms: iPadOS, macOS, Windows, iOS, and Android.
- `.board` files currently use schema v6 with continuous migration from older formats (v1–v5).
- Images use vault-relative paths and are stored in an `.assets` folder beside the board.
- The plugin sends no network requests and collects no telemetry.
- Concurrent editing of one board is not supported; parallel changes across devices are preserved as conflict copies instead of being silently overwritten.

## 中文说明

无限白板用于在 Obsidian 中整理截图、照片、流程图与 Apple Pencil 手写批注。标记 **（新增）** 的功能为相对线上 `0.4.84` 版本新增：

- **书写与画笔**：圆珠笔、钢笔、荧光笔与激光笔；**书法笔锋与保角防抖、面板实时预览（新增）**；**6 支常用笔刷收藏（新增）**；**停顿自动拉直（新增）**；局部或整笔橡皮擦与一键撤销。
- **画布、纸张与视图**：**独立纸张与深色壁纸入口，支持方格/清晰点阵/横线/空白、3 档间距、5 色壁纸及跟随深色自动反色（新增）**；**右下角缩放胶囊集成适应屏幕、小地图与书签（新增）**；**中英文与跟随 Obsidian 语言、多端工具栏大小自适应（新增）**；**文件列表右键与画板菜单快捷新建（新增）**；**文字字号调整与分组精简浮窗（新增）**。
- **图文、流程图与笔记**：图片拖入粘贴、裁剪、旋转与锁定；**可停靠独立图形条（8 种流程图/架构图图形与四向快速连线）（新增）**；**文字框、便利贴与双链笔记卡片（新增）**；**笔记内嵌实时预览（新增）**。
- **选择、导出与安全**：框选、套索、多选变换、对齐分布、**组合解组与网格整理（新增）**；**导出 PNG / PDF 并自选仓库或本机目标文件夹（新增）**；**复制选区为高清图片（新增）**；**完整备份/恢复、安全修复副本、安全回收站与全插件诊断日志（新增）**；**中英双语纯手写引导画板（新增）**。

插件采用本地优先设计：画板、附件和画笔偏好保存在用户自己的 Vault 中，不上传画板数据，也不包含遥测或在线服务。跨设备并行修改会保留冲突副本，避免静默覆盖。

## 开发

```bash
npm ci
npm run check
npm run dev
```

生产构建会生成 `manifest.json`、`main.js` 和 `styles.css`。官方发布使用与 Manifest `version` 完全一致的 Git 标签，并将这三个文件附加到 GitHub Release。

架构说明见 [ARCHITECTURE.md](./ARCHITECTURE.md)，完整版本记录见 [CHANGELOG.md](./CHANGELOG.md)，社区发布流程见 [docs/COMMUNITY_SUBMISSION.md](./docs/COMMUNITY_SUBMISSION.md)。

## 作者与反馈

贤思齐 · 邮箱：[wuenhao@hotmail.com](mailto:wuenhao@hotmail.com)

使用中有任何建议、Bug 或功能想法，欢迎直接发送邮件联系。反馈问题时可在画板右上角“已保存”状态连续点击 5 下打开并复制输入诊断日志。

## 许可证

[MIT](./LICENSE)
