# 无限白板 HMI 架构设计（Apple 无边记设计语言）

> 目标：全面对齐 Apple 无边记（Freeform）的克制、清晰、原生的视觉语言与交互层级，在 Mac、Windows、iPad、iPhone 和 Android 上保持一致且可扩展的画板体验，同时保护 Apple Pencil 书写区与移动端性能。

## 1. 视觉系统令牌（Tokens）

在 `.infinite-board-view` 中统一定义无边记语义色（不继承宿主 Obsidian 紫色主题，确保与 PencilKit 文具工具栏浑然一体）：

| 令牌 | 浅色模式 | 深色模式 | 用途 |
|---|---|---|---|
| `--freeform-blue` | `#007aff` | `#0a84ff` | 统一交互强调色、图标、选中环、焦点描边 |
| `--freeform-green` | `#34c759` | `#30d158` | iOS 拨动开关开启态、已保存状态圆点 |
| `--freeform-amber` | `#ff9f0a` | `#ffd60a` | 未保存 / 保存中状态圆点 |
| `--freeform-red` | `#ff3b30` | `#ff453a` | 错误 / 同步冲突状态圆点 |
| `--freeform-sheet-bg` | `rgba(242,242,247,0.94)` | `rgba(28,28,30,0.95)` | 分组弹窗底色（iOS System Grouped Background） |
| `--freeform-card-bg` | `#ffffff` | `#2c2c2e` | 圆角分组卡片背景 |
| `--freeform-sep` | `rgba(60,60,67,0.12)` | `rgba(255,255,255,0.12)` | 0.5px 内缩分隔线 |

**关键规范**：弹窗、缩放胶囊与选择条内所有 `<button>` 显式重置 `box-shadow: none; border: 0; background: transparent;`，彻底阻断 Obsidian `app.css` 默认按钮阴影和居中排版泄露。

## 2. 四区布局架构（4-Zone Scalable HMI）

| 区域 | 位置 | 常驻内容 | 设计约束 |
|---|---|---|---|
| **① 顶部 5 槽位栏** | 视图标题栏右侧 | `撤销` · `重做` · `+ 插入元素` · `适合内容` · `画板与纸张` | 严格控制在 **5 个图标以内**，`+` 打开可视化 Bento 插入浮层，画板级能力收拢至「画板与纸张」弹窗 |
| **② 统一浮层弹窗** | 右上角紧凑浮层 (`InsertMenuPanel` / `BoardMenuPanel`) | 插入浮层采用 **2×2 可视化 Bento 卡片**（便利贴 / 文字框 / 笔记卡片 / 插入图片）+ 5 栏矢量图形栏；画板菜单包含纸张缩略图、底色、停顿拉直开关、工具与反馈邮箱 | 固定紧凑宽度 `min(304–312px, calc(100% - 24px))`，手机/平板禁用 `backdrop-filter` 使用实色 |
| **③ 底部文具工具栏 & 双对称胶囊** | 底部居中 Dock + 左下 `Zoom Pill` + 右下 `Map Toggle` | 文具栏保持 PencilKit 质感；左下角 `− 100% +` 缩放胶囊；右下角对称迷你地图与区域书签按钮（打开呈 `#007aff` 激活态） | 窄屏/手机自动将缩放与地图按钮移至顶部两侧避让底部工具栏 |
| **④ 上下文操作条 & 独立样式面板** | 选中对象上方 / 独立兄弟浮层 | 选中框使用 Apple Freeform **实线 `#007aff` + 带阴影圆角手柄**；分组操作条带分隔线与危险红色删除悬停态；样式面板作为工具条兄弟节点挂载（永不被滚动容器裁剪），提供颜色激活环、实时字号/粗细步进器与底色选择；行内编辑器隐藏外围操作条并提供触控友好的「完成」胶囊 | 仅在需要时出现，不遮挡旋转手柄、输入法与 Pencil 落笔区域 |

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
