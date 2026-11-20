# Infinite Whiteboard Community 发布手册

本文记录 Infinite Whiteboard（中文名：无限白板）从开发版到 Obsidian Community 正式版的完整流程。后续每次发布都按本文执行，不再依赖临时记忆。

## 固定信息

以下信息关系到已有安装、设置目录、`.board` 文件兼容性和社区插件身份，未经明确评估不得修改：

| 项目 | 固定值 |
| --- | --- |
| Community 显示名 | `Infinite Whiteboard` |
| 中文名 | 无限白板 |
| 作者 | 贤思齐 |
| 正式插件 ID | `infinite-board` |
| 开发插件 ID | `infinite-board-dev` |
| GitHub 仓库 | <https://github.com/wuenhao/obsidian-infinite-whiteboard> |
| Community 页面 | <https://community.obsidian.md/plugins/infinite-board> |
| 许可证 | MIT |

插件 ID 是 Obsidian 识别插件的身份。修改正式 ID 会被视为一个全新插件，用户原有安装、设置和升级关系都不会自动迁移，因此必须永久保持 `infinite-board`。

## 两套版本渠道

开发版和正式版使用不同插件 ID，可以安装在同一 Vault 中，但不要同时启用：

| 渠道 | 来源 | 插件 ID | 设置文件 |
| --- | --- | --- | --- |
| 日常开发版 | 本地构建 | `infinite-board-dev` | `.obsidian/plugins/infinite-board-dev/data.json` |
| Community 正式版 | GitHub Release | `infinite-board` | `.obsidian/plugins/infinite-board/data.json` |

日常使用时启用开发版，偶尔切换正式版检查发布效果。切换前先关闭当前插件，再启用另一个版本。不要把两个 ID 合并，也不要用正式版文件覆盖开发版目录。

安装开发版：

```bash
# 必须在 dev 分支执行
npm run dev:install -- "/path/to/YourVault/.obsidian/plugins/infinite-board-dev"
```

安装本地正式构建：

```bash
# 必须在 public-release 分支执行
npm run release:install -- "/path/to/YourVault/.obsidian/plugins/infinite-board"
```

两个安装脚本都会校验当前分支、目标目录和文件哈希，并保留目标目录中已有的 `data.json`。在 `dev` 分支执行正式安装会被直接拒绝。

## 分支职责

仓库使用两个长期分支：

| 分支 | 职责 |
| --- | --- |
| `dev` | 日常开发、试验功能、小版本提交；允许尚未发布的代码 |
| `public-release` | 面向社区发布的干净历史；推送到 GitHub 默认分支 `main` |

规则：

1. 日常提交先进入 `dev`。
2. 只有确认要发布的快照才进入 `public-release`。
3. `public-release` 推送命令是 `git push origin public-release:main`。
4. 不在 `public-release` 中混入本机路径、测试画板、临时交接记录或未完成功能。
5. 发布前必须比较 `dev` 和 `public-release`，确认差异正是本次准备公开的内容。

GitHub 上的默认分支是 `main`。Obsidian Community 会读取 `main` 分支 HEAD 中的 `README.md`、`manifest.json`、`LICENSE` 和相对图片链接，因此 README、截图和文档更新必须进入 `main`。

## 发布授权门禁

开发完成后不得自动进入发布流程。必须先停止开发，向用户报告：

- 拟发布版本号和用户可见变化。
- 已通过的测试及尚未完成的真机验收。
- 已知风险。
- 准备执行的提交提升、GitHub Release 和 Community 发布步骤。

只有用户明确回复“确认发布 X.Y.Z”或同等明确的指令后，才可以开始正式发版。以下内容都不构成授权：

- “继续”“你自己看着办”或笼统的肯定。
- 之前版本的发布确认。
- 另一个任务中的确认。
- 沉默或没有回复。

确认只对当次报告的版本号和内容有效。版本、提交范围或用户可见行为发生变化后，必须重新申请确认。即使已经确认，也不得顺带发布未列出的内容。

## 先判断发布类型

### 只修改文档、截图或 README

例如补充使用说明、调整截图、新增发布文档：

- 不提升插件版本。
- 不创建 Git 标签。
- 不创建 GitHub Release。
- 只需把文档提交同步到 `public-release`，再推送到 GitHub `main`。
- Community 页面读取默认分支内容，GitHub 和社区页面可能有短暂缓存，等待刷新即可。

### 修改运行代码、依赖或用户可安装内容

例如修复功能、修改样式、修改 `main.js` 行为、升级依赖或改变 Manifest 中安装相关的元数据：

- 必须提升版本。
- 必须创建与 Manifest `version` 完全一致的新 Git 标签。
- 必须发布新的 GitHub Release。
- Community 已上架后不需要重新提交“新插件”，Obsidian 会从匹配版本号的 GitHub Release 下载安装包。

### 收到 Community 审核意见

审核意见通常对应真实运行代码、Manifest、README 或发布产物问题：

- 修复后提升版本，发布新的 GitHub Release。
- 不复用、移动或重打已经推送的版本标签。
- 如果只是修正说明或截图，按“只修改文档”处理；如果审核仍要求新版本，则以审核结果为准。

## 发布前检查

先确认工作区干净，并且位于准备发布的 `dev` 提交：

```bash
git status --short --branch
git fetch origin
git log --oneline --decorate -10
```

首次安装依赖或 `package-lock.json` 变化后使用：

```bash
npm ci
```

涉及 Pencil 输入、渲染、缓存、空间索引、历史记录、保存或图片处理的版本，还必须按 `AGENTS.md` 和 `IPAD_REGRESSION.md` 执行大画板与真机回归。没有真机证据时，只能写“自动测试/桌面测试通过”，不能写“iPad 已验证”。

## 更新版本号

版本遵循语义化版本：

- 修复：patch，例如 `0.4.84 → 0.4.85`
- 向后兼容的新功能：minor，例如 `0.4.85 → 0.5.0`
- 破坏性公开变更：major，例如 `0.5.0 → 1.0.0`

以下示例统一使用：

```bash
RELEASE_VERSION="0.4.85"
```

这只是命令示例。实际执行时替换为本次要发布的版本，不要重复发布已有标签。

先同步 `package.json` 和 `package-lock.json`：

```bash
npm version "$RELEASE_VERSION" --no-git-tag-version
```

然后同步更新：

1. `manifest.json` 的 `version`。
2. `versions.json` 中新增 `"$RELEASE_VERSION": manifest.minAppVersion`。
3. `src/platform/runtime-integrity.ts` 中的 `RUNTIME_VERSION`。
4. `CHANGELOG.md` 新增 `## $RELEASE_VERSION ...` 条目。
5. 如有功能、安装方式、兼容范围或截图变化，同步更新 `README.md`。

发布脚本会强制检查这些值是否一致，并检查正式插件 ID、社区显示名、作者、移动端可用性、运行时代码中的桌面专用依赖、发布产物以及冻结的 Pencil 输入区块。

## 本地验证

完整质量门槛：

```bash
npm run check
```

该命令依次执行：

1. 单元测试和会话竞态测试。
2. TypeScript 检查和生产构建。
3. Community 发布契约检查。

需要单独检查时可运行：

```bash
npm run test
npm run build
npm run release:check
```

本地可选打包：

```bash
npm run release:package
```

它会生成 `infinite-board-X.Y.Z.zip`。这个 ZIP 仅用于本地留档或手动分发；GitHub Release 需要分别上传 `main.js`、`manifest.json` 和 `styles.css`，不要把 ZIP 代替这三个附件。

提交前再做一次差异检查：

```bash
git diff --check
git status --short
git diff --stat origin/dev...HEAD
```

人工确认公开内容中不包含：

- 本机绝对路径或用户 Vault 内容。
- `data.json`、测试画板、截图附件或临时日志。
- GitHub Token、Obsidian 凭据或其他密钥。
- 未完成功能、调试输出或仅供本机使用的开关。

## 将发布快照提升到公开分支

先在 `dev` 完成版本提交并记下提交 SHA。然后在 `public-release` 工作区执行：

```bash
git fetch origin
git switch public-release
git pull --ff-only origin main
git cherry-pick <release-commit-sha>
npm ci
npm run check
git status --short
git diff --check origin/main...HEAD
```

如果本次发布由多个提交组成，按从旧到新的顺序逐个 cherry-pick。不要直接把未筛选的整个 `dev` 分支合并进 `public-release`。

确认 `public-release` 的 HEAD 正是准备发布的完整快照后，推送到 GitHub 默认分支：

```bash
git push origin public-release:main
```

推送后用 GitHub 页面或以下命令确认远端 `main` 已更新：

```bash
git fetch origin
git rev-parse public-release
git rev-parse origin/main
```

两个 SHA 应完全一致。

## 创建版本标签和 GitHub Release

只有“运行代码或可安装内容”的发布才创建标签。标签必须：

- 与 `manifest.json` 的 `version` 完全一致。
- 使用纯版本号，例如 `0.4.85`。
- 不使用 `v0.4.85` 形式；只有旧开发阶段的历史标签使用过 `v` 前缀。

在准备发布的 `public-release` HEAD 上创建并推送标签：

```bash
git tag -a "$RELEASE_VERSION" -m "Infinite Whiteboard $RELEASE_VERSION"
git push origin "$RELEASE_VERSION"
```

推送标签后，GitHub Actions 的 `Release Obsidian plugin` 工作流会自动：

1. 安装锁定依赖。
2. 运行 `npm run check`。
3. 为 `main.js`、`manifest.json`、`styles.css` 生成构建证明。
4. 创建包含三个附件的 GitHub Draft Release。

检查工作流和草稿：

```bash
gh run list --workflow release.yml --limit 5
gh release view "$RELEASE_VERSION" --json isDraft,tagName,url,assets
```

草稿 Release 必须满足：

- `tagName` 与 `manifest.json.version` 一致。
- 附件名为 `main.js`、`manifest.json`、`styles.css`。
- `manifest.json` 附件中的 `id` 仍为 `infinite-board`。
- `manifest.json` 附件中的版本号与标签一致。
- 工作流测试全部通过。

确认无误后，在 GitHub 页面完善 Release Notes，并手动发布草稿。不要把失败或未检查的草稿直接公开。

如果工作流失败：

1. 不要把已有标签移动到新的提交。
2. 修复问题并提升到下一个 patch 版本。
3. 重新执行完整发布流程。

## 发布到 Obsidian Community

### 首次提交

社区只要求首次提交插件；后续新版本不需要再次提交一个新插件。

1. 登录 <https://community.obsidian.md>。
2. 在账号设置中绑定 GitHub 账号。
3. 打开 **Plugins → New plugin**。
4. 填写公开仓库 URL：`https://github.com/wuenhao/obsidian-infinite-whiteboard`。
5. 确认社区读取到默认分支 `main` 中的 Manifest。
6. 提交审核，并处理自动审核给出的错误。

首次提交前应确认：

- `main` HEAD 的 `manifest.json` 已准确填写版本、作者、描述和移动端兼容信息。
- `README.md` 和相对图片链接在 GitHub 上能正常打开。
- 与 Manifest 版本匹配的 GitHub Release 已发布，并包含三个安装附件。
- `id` 在全社区唯一，且不包含 `obsidian`。

### 后续版本

插件上架后，每次新版本只需：

1. 更新 Manifest 与全部版本文件。
2. 推送新的 `main`。
3. 创建匹配版本的新标签。
4. 发布新的 GitHub Release。
5. 等待 Community 页面和 Obsidian 客户端识别新版本。

不必为每个版本重新填写“新插件”。如果社区后台显示审核状态或版本仍未更新，先检查 GitHub Release 是否已公开、标签和 Manifest 是否完全一致；不要重复创建同版本 Release。

## 发布后验收

至少完成以下检查：

```bash
gh release view "$RELEASE_VERSION" --json tagName,isDraft,assets,url
git rev-parse "$RELEASE_VERSION"
git rev-parse public-release
```

确认：

- 标签、Release、Manifest 三者版本一致。
- Release 已公开，不是 Draft。
- Release 含三个附件，文件名正确。
- GitHub 默认分支的 README 和截图可正常显示。
- Community 页面可以打开，显示名、作者、描述和截图正确。
- Obsidian 能在测试环境安装正式版并读取原有 `.board` 文件。
- 日常 Vault 仍可继续使用 `infinite-board-dev`，设置没有被正式版覆盖。

Obsidian Sync 完成不代表插件已重载。桌面端应关闭并重新启用插件或重启 Obsidian；移动端应彻底退出 Obsidian 后重新打开。

尚未验证的设备必须如实记录。自动测试和桌面验证不能替代 iPad、Windows 或 Android 真机验收。

## 失败与回滚

- 文档错误：直接在 `main` 上提交修正，不需要提升插件版本。
- 尚未公开的草稿 Release 有问题：修复代码、提升版本并生成新的草稿；不要复用已推送的标签。
- 已公开版本存在严重问题：尽快发布更高版本号修复。不要删除用户已经能下载的版本，也不要移动标签。
- Manifest 元数据写错：按运行代码发布处理，提升版本并生成新 Release，确保客户端能获取修正后的 Manifest。
- 本地开发版出问题：只回退或修复 `dev`，不要影响正式版目录和两个渠道各自的 `data.json`。

## 每次发布清单

```text
[ ] 已判断改动是否真的需要新版本
[ ] manifest.json / package.json / package-lock.json / versions.json 已同步
[ ] runtime-integrity.ts 与 CHANGELOG.md 已同步
[ ] README 和截图在 GitHub 可正常显示
[ ] npm run check 全部通过
[ ] 已在开发版检查功能，必要项已完成真机回归
[ ] 公开分支没有本机路径、密钥、测试数据或未完成功能
[ ] public-release 已推送并确认等于 GitHub main
[ ] 标签与 Manifest 版本完全一致，未使用 v 前缀
[ ] GitHub Actions 通过
[ ] Draft Release 含 main.js、manifest.json、styles.css
[ ] GitHub Release 已手动发布
[ ] Community 页面版本和 README 显示正常
[ ] 正式版安装、开发版切换和设置文件均未被破坏
```

## 官方参考

- [提交插件到 Obsidian Community](https://docs.obsidian.md/Plugins/Releasing/Submit%20your%20plugin)
- [Manifest 规范](https://docs.obsidian.md/Reference/Manifest)
- [开发者政策](https://docs.obsidian.md/Developer+policies)
- [插件提交要求](https://docs.obsidian.md/Plugins/Releasing/Submission+requirements+for+plugins)
- [插件审核指南](https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines)
