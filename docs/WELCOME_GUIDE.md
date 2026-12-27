# 手写功能介绍与更新说明（纯画笔笔迹）

`无限白板入门.board` 完全由插件自己的画笔笔迹（`ballpoint` 圆珠笔与 `highlighter` 荧光笔）组成，**不包含任何生成的位图附件**，符合 Schema v5。

## 结构设计
1. **封面与版本图例**：标题「无限白板 · 手写功能介绍」、当前版本号，以及红色手绘 `[新]` 标签图例。
2. **全量功能分区**（按分组框手写排版）：
   - 书写与画笔
   - 画布与选择
   - 图片与纸张
   - 导出、备份与同步
   - 本版新增项自动标注红色手绘 **`[新]`** 标签。
3. **试试手写练习区**：虚线框内内置 3 条可编辑（未锁定）的示例笔迹，可直接体验选中、拖动、擦除与撤销。
4. **联系我**（固定置于最后）：手写邮箱 `wuxiansiqi@gmail.com`、反馈小贴士与签名 `— 贤思齐`。

## 每次发版更新步骤
1. 编辑 [scripts/guide-content.mjs](../scripts/guide-content.mjs)：
   - 在本版新增的功能条目上设置 `new: true`；
   - 移除上一版已介绍条目的 `new: true` 标记。
2. 若希望所有老用户再次收到一次更新提醒，在 [src/onboarding/guide-board.ts](../src/onboarding/guide-board.ts) 递增 `WELCOME_GUIDE_VERSION`。
   - 新用户会自动创建 `Infinite Boards/无限白板入门.board`；
   - 已有旧版入门画板的老用户原文件**不会被覆盖**，点通知「立即打开」后会打开 `Infinite Boards/无限白板入门 (新版).board`。
3. 重新生成笔迹数据并运行验收：
   ```bash
   npm run guide:build
   node scripts/run-acceptance.mjs
   ```

## 数据来源说明
- 构建期开发依赖（不打入插件产物）：
  - 中文单线笔画中心线：`hanzi-writer-data`（衍生自 Make Me a Hanzi，Arphic Public License）
  - 拉丁单线字体：`hersheytext`（MIT）
- 最终产物 [src/onboarding/guide-strokes.generated.ts](../src/onboarding/guide-strokes.generated.ts) 仅包含量化后的笔迹坐标增量数据（约 223 KB）。
