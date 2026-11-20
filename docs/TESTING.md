# 独立测试环境

所有命令在 `Infinite-Whiteboard-dev` 的 `dev` 分支执行。合成 Vault 与内存 Vault 不使用日常画板、插件设置或 Sync 凭证。

## 自动检查

- `npm run check`：核心逻辑、合成性能、实际视图适配器的异步会话、临时目录安装检查、构建和发布合同。
- `node scripts/check-session-race.mjs`：读、写、附件导入的延迟边界，使用 `tests/helpers/view-harness.mjs`。
- `node scripts/check-install-safety.mjs`：临时创建两个模拟插件目录，检查链接、错误路径、分支限制、正常安装及部分写入回滚；测试结束仅清理本次新建的临时根目录。

视图 harness 的 `deferred()` 和 `waitFor()` 控制具体完成边界，避免依赖固定 sleep；它运行真实 `main.ts` 的视图方法，宿主 I/O 被内存适配器替代。它不能证明真实 Obsidian 的原子写入或跨设备 Sync 行为。

## 创建可打开的合成 Vault

先选一个父目录已存在、目标目录尚不存在的绝对路径，例如：

```bash
npm run test:vault -- "/private/tmp/infinite-whiteboard-synthetic-vault"
npm run dev:install -- "/private/tmp/infinite-whiteboard-synthetic-vault/.obsidian/plugins/infinite-board-dev"
```

创建脚本拒绝现有目录；不会从用户仓库复制文件。初始只有合成笔迹、PNG 附件和一个 `.board`，第三方插件全部关闭。需要实际交互时，在 Obsidian 中打开这个独立仓库，再启用开发插件；不要为验收切换日常 Vault 的启用状态。

重复实验使用新的目录。完整恢复测试也应落到新目录，不能用覆盖重要画板的方式验证回滚。

## 证据分层

- Node/模拟 Vault：算法、事务决策、异步顺序和失败注入。
- 浏览器：页面交互、布局、Canvas 与宿主 API 适配假设。
- 真实桌面 Obsidian：宿主生命周期、文件事件和插件加载。
- iPad/iPhone/Android/Windows 与真实 Sync：对应设备输入、后台和同步行为。

每项结果注明实际覆盖层；缺少设备时保留待验收，不能合并为“多端通过”。

## 浏览器与真实宿主

`npm ci` 安装固定的 Playwright 开发依赖，运行时插件不引入 Playwright。macOS 已有 Chrome 时运行 `npm run test:ui`；自带 Chromium 则先 `npx playwright install chromium` 并用 `UI_BROWSER=chromium npm run test:ui`；WebKit 用 `npx playwright install webkit` 后执行 `UI_BROWSER=webkit npm run test:ui`。

浏览器脚本读取安装宿主的 CSS，默认 `/Applications/Obsidian.app/Contents/Resources/obsidian.asar`，可用 `OBSIDIAN_ASAR` 指定实际归档。UI 验收要求此宿主资源；当前 Linux CI 只跑核心检查，未宣称CI已包含UI。模拟的宿主API集中在脚本里，画布、Pointer、iframe、布局和Component释放运行实际代码。截图只保存临时证据目录，不会全部加载到对话。

`npm run test:host` 在新建的临时合成Vault与独立 `--user-data-dir` 配置下启动真正的 macOS Obsidian，连接该进程随机调试端口并核实 Vault 绝对路径，随后信任本脚本生成的仓库、启用开发插件并测试实际保存/备份/恢复/迁移/冲突。`OBSIDIAN_EXECUTABLE` 可指定受测应用。不会连接或修改已运行的日常实例，不需要启用日常Obsidian CLI；测试结束关闭自己启动的进程，保留合成证据目录供检查。

部分签名版Electron关闭了主进程 `--inspect`，因此脚本使用自己创建的浏览器调试端口，不依赖Playwright的Electron主进程协议。Obsidian内部API仅用于独立测试驱动，插件运行代码仍使用公开Vault/Plugin接口。

普通开发CI只读权限，在一次性checkout中把当前提交命名为dev以验证安装分支门禁；不会推送或发布。增加UI CI需要另行提供合法的宿主CSS资源，不能把缺资源时的跳过写成通过。

`npm run test:render` 对照本地02253e1与当前源码的浏览器Canvas输出，固定压力笔迹及裁剪/旋转图片像素应一致；`UI_BROWSER=webkit npm run test:render` 执行WebKit对照。比较在同一引擎内进行，不要求Chrome/WebKit之间的抗锯齿像素相同。
