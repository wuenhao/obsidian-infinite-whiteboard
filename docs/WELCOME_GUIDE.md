# 首次使用介绍画布

开发版新增“无限白板入门”介绍画布，正式发布工作区保持不变。新安装用户和从旧版本升级的用户，插件会在 Obsidian 完成启动后自动把介绍画板写入仓库。创建过程在后台完成，不会强制切走用户当前正在编辑的文档。插件会显示一条通知，用户可以从 `Infinite Boards/无限白板入门.board` 打开，也可以使用命令面板中的“打开无限白板入门”。

介绍画板使用现有 schema v5，不增加文字、形状或 URL 类型。说明卡片以本地生成的手写风格图片保存在 `Infinite Boards/无限白板入门.assets/`，卡片和图标锁定，避免用户误拖或误写。最后的练习区域保留真实笔迹元素，用户可以直接用钢笔、荧光笔和橡皮操作。插图素材为本地文件，不联网、不请求远程网页、不依赖外部字体。

画板内容从上到下包含以下区域。

- 封面，说明“放张图 → 写几笔 → 圈起来整理”的基本路径。
- 工具栏，解释选择、移动画布、圆珠笔、钢笔、荧光笔、激光笔、橡皮和颜色。
- 顶部操作，解释撤销、重做、插入图片和适合内容。
- 选中图片后的操作，解释缩放、裁剪、旋转、复制、锁定、查看、删除、对齐和等距分布。
- 图片工作流，解释插入、批注、缩放、命令面板、备份恢复和多端使用。
- 练习区，保留可书写的空白区域，并放置一张手写风格小插图。

首次创建按顺序写入附件和画板。若附件写入中断，下一次启动会重试，且只复用内容一致的素材。再次打开会保留已存在的介绍画板和练习笔迹。插件设置中的入门版本记录用于区分新安装、旧版本升级和已经处理过的用户。通过 Obsidian Sync 传递时，图片附件需要和 `.board` 一起同步。

自动创建只涉及 `Infinite Boards/无限白板入门.board` 和 `Infinite Boards/无限白板入门.assets/`。已有文件不会被覆盖，同名路径被其他文件占用时会停止并提示。插件不会重命名、改写或删除用户原有文档。

实现入口为 `src/onboarding/guide-board.ts`，卡片生成脚本为 `scripts/render-welcome-art.mjs`，模型与交互验证为 `scripts/check-welcome-guide.mjs`。素材生成和卡片截图属于构建期，运行时只读取内嵌卡片图片及本地插图。

素材源图 `assets/welcome/practice-doodle.jpg` 由 ComfyUI 生成，使用的英文提示词为：A hand-drawn notebook doodle illustration for a Chinese infinite whiteboard tutorial, showing a friendly pencil, a small grid canvas, sparkles, arrows, and a simple play button, warm cream paper background, dark charcoal ink with muted yellow and blue accents, rough marker lines, minimal flat illustration, no words, no letters, no logos, centered composition with generous margins.

`OBSIDIAN_CHECK_WELCOME=1 npm run test:host` 在全新隔离仓库中验证自动创建、命令打开、练习落盘及重复打开。`OBSIDIAN_CHECK_WELCOME=upgrade npm run test:host` 使用有旧版设置的隔离仓库，另外检查原来的工具、橡皮和选择设置。真机重点检查竖屏与分屏下的说明可读性、触控滚动与 Pencil 练习。
