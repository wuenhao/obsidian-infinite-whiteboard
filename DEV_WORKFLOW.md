# 本地开发与社区发布

本工作区是日常开发分支 `dev`。社区正式版从 `public-release` 分支和正式版本标签发布。

## 当前任务顺序

当前优先完成[基础建设任务](docs/FOUNDATION_PLAN.md)，具体缺陷证据见[代码审查](docs/CODE_REVIEW_AND_PLAN.md)。基础验收完成后再确定形状、文字、网页或视频 URL 等候选功能。

两个插件目录及设置独立，但日常 `.board` 和附件仍共用。涉及文件格式或附件策略的实验先使用独立测试 Vault；未经兼容验收的新格式不得写入日常画板。

## 硬性边界

- 所有开发、调试、测试、提交和开发版安装只在 `dev` 分支进行。
- 日常 Vault 中的 `.obsidian/plugins/infinite-board` 是正式版目录，开发期间只读。
- 开发构建只能安装到 `.obsidian/plugins/infinite-board-dev`。
- 日常只启用 `infinite-board-dev`，正式版保持安装但关闭。
- 不修改任何一侧的 `data.json`，不在两个插件目录之间复制文件。
- 满足功能后先报告版本、改动、测试和风险，得到用户明确发布确认后，才允许进入 `public-release` 和执行社区发布。

## 当前使用方式

日常使用的 Obsidian 仓库是：

```text
/path/to/YourVault
```

这个仓库同时保留两个独立安装：

```text
# 日常开发版
/path/to/YourVault/.obsidian/plugins/infinite-board-dev

# 社区正式版
/path/to/YourVault/.obsidian/plugins/infinite-board
```

开发版的插件 ID 是 `infinite-board-dev`；正式版的插件 ID 是 `infinite-board`。安装脚本只修改开发目录中的 Manifest，不会覆盖正式版。

两个插件不能同时启用，因为二者注册相同的画板 View 类型。日常默认启用开发版。

### 临时查看正式版

1. 打开 Obsidian 设置 → 第三方插件。
2. 关闭 `Infinite Whiteboard Dev`，启用 `Infinite Whiteboard`。
3. 看完后关闭 `Infinite Whiteboard`，重新启用 `Infinite Whiteboard Dev`。

切换只涉及启用状态，不会删除任一插件的 `data.json`、画板或附件。

## 日常开发

```bash
cd /path/to/Infinite-Whiteboard-dev
npm run dev
```

完成一轮修改后运行：

```bash
npm run dev:install -- \
  "/path/to/YourVault/.obsidian/plugins/infinite-board-dev"
```

然后在 Obsidian 的第三方插件中重新加载开发版，或停用后再启用。安装脚本保留开发版现有的 `data.json`。

日常小改动只提交到 `dev` 分支，不提升正式发布版本，也不创建版本标签。需要连续调试时，可以让 `npm run dev` 保持运行；结束监听后执行一次 `dev:install`，把最新构建同步到当前仓库。

检查开发版与正式版是否仍然隔离：

```bash
npm run isolation:check -- \
  "/path/to/YourVault"
```

该检查只读取状态，会确认当前位于 `dev` 分支、两个插件 ID 正确、日常 Vault 只启用开发版，并且两个 `data.json` 不是同一个文件。

## 准备正式发布

1. 在 `dev` 分支完成开发和测试，不提前提升正式版本号，并先跑通 `npm run test:obsidian-official`（确认官方 `eslint-plugin-obsidianmd` 扫描 `0` `obsidianmd/*` Risks）。
2. 向用户提交发布申请，列出拟发布版本、改动、测试结果、真机验收缺口和风险。
3. 等待用户明确回复“确认发布 X.Y.Z”。没有得到确认时必须停在开发阶段。
4. 用户确认后，再同步 `manifest.json`、`package.json`、`package-lock.json`、`versions.json`、运行时版本和 `CHANGELOG.md`。
5. 运行 `npm run check` 和 `npm run test:obsidian-official`（确保 `0` `obsidianmd/*` Risks，避免触发社区商店自动下架）。
6. 只把本次确认范围提交到 `dev`，再按提交白名单提升到 `public-release`。
7. 推送 `public-release:main`，使用与 Manifest 完全一致的版本号创建标签，例如 `0.4.85`。
8. 推送标签，等待 GitHub Release。
9. 检查 Release 产物后发布，再更新 Obsidian Community。

只有正式发布才创建 `x.y.z` 标签。日常开发提交和提交哈希不是发布版本。
