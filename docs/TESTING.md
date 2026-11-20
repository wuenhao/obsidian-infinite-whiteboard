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
