# `.board` 文档格式契约

状态：2026-12-24，schema v6。对应 `src/model/types.ts`、`document-contract.ts`、`migrations.ts`、`board.ts` 和白名单序列化器。本文描述当前实现；标为后续的能力不代表已经实现。

## 四种版本分别负责什么

| 标识 | 含义 | 何时变化 |
| --- | --- | --- |
| 插件版本 | 可安装软件版本，目前 0.4.84 | 仅经用户确认的正式发布提升 |
| schemaVersion | 持久文档结构/语义，目前 6 | 当前旧写入器不能无损保存的格式变化 |
| revision | 一个文档的内容因果关系 | 每次成功保存推进 revisionId 与 generation |
| 显示算法版本 | 当前未单独持久化此字段 | 先保持现有算法；确需视觉不兼容变化时另行设计 |

基础阶段不为占位而新增 schema 或显示版本。软件回退不自动降低文件 schema。

## 根结构

文档为 UTF-8 JSON 对象，当前写入为紧凑 JSON。空格/换行不是语义合同，但原始字节用于保存前比较与备份，不把格式化差异自动认作同一内容。

| 字段 | 数据与语义 |
| --- | --- |
| schemaVersion | 整数 1–6；缺省仅代表历史 v1。字符串/null/非整数/非有限数字非法，未来版本拒绝 |
| updatedAt | 时间字符串，用于记录；不使用设备时钟决定 Sync 谁覆盖谁 |
| revision | documentId、revisionId、parentRevisionId、ancestors、generation |
| camera | x/y 为 CSS 画布坐标偏移，zoom 为世界坐标到 CSS 坐标的比例 |
| elements | 元素数组，数组从前到后就是从底到顶的绘制/图层顺序 |

世界点投影为 `screen = world * zoom + camera offset`。坐标不受设备像素比影响；zoom 当前限制 0.1–8。camera 缺省按 x=0、y=0、zoom=1 补齐，提供的数字必须有限。

revision 的标识为非空字符串；parent 为 null 或非空标识，ancestors 为最多 32 个不重复的非空字符串；generation 为非负安全整数。规范化会把 parent 纳入祖先列表。祖先窗口之外不能证明因果关系时应保护为冲突，不能凭时间或 generation 强制覆盖。

## 元素

共同字段：稳定且唯一的非空 `id`、`type`、`createdAt`、`updatedAt`、可选布尔 `locked`。v3 及以后缺 ID 拒绝；历史旧格式可生成 ID，首次成功写回固定下来。删除/复制/移动的规则分别由命令管理；复制产生新 ID，移动/旋转不换 ID。

| 类型 | 字段 |
| --- | --- |
| stroke | tool：pen / ballpoint / highlighter；color、size、opacity、brush、points |
| image | path、x、y、width、height、rotation、crop |
| text | x、y、width、height、rotation、text、fontSize（10–96）、color、可选 backgroundColor、variant（text / sticky） |
| note | path（合法 Vault 相对路径）、x、y、width、height、rotation、可选 title |
| shape | kind（rectangle / ellipse / diamond / pill / cylinder / container / line / arrow）、x、y、width、height、rotation、strokeColor、可选 fillColor、strokeWidth（1–32）、可选 opacity（0.05–1）、可选 label、可选 startElementId / endElementId、可选 lineStyle（solid / dashed）、可选 routing（straight / orthogonal） |

`shape.kind` 在 Schema v6 内新增 `pill`（起止胶囊）、`cylinder`（数据库圆柱）与 `container`（架构分组框 / 泳道）三种流程与架构图形，版本号保持 6，v1–v5 文档的零损迁移不变。

可选 `lineStyle` 只接受 `solid` / `dashed`；缺省按实线绘制，`container` 缺省按虚线绘制。可选 `routing` 只接受 `straight` / `orthogonal`，且仅对 `line` / `arrow` 生效：`orthogonal` 表示在世界坐标中绘制「水平→垂直→水平」或「垂直→水平→垂直」的三段直角折线，端点落在两端元素边框外 6px，折线永远横平竖直；它不改变 `.board` 结构，`x` / `y` / `width` / `height` / `rotation` 仍由 `syncConnectorGeometry` 维护，因此旧读取器不会丢失任何语义。出现其他枚举值时按未知持久语义拒绝，不静默剥离。
`text`、`note`、`shape` 仅允许出现在 `schemaVersion >= 6` 的文档中；旧版本文档包含新元素类型会被拒绝写入。`note.path` 与 `image.path` 共用 `isVaultRelativePath` 安全校验，拒绝 `..`、绝对路径、URL 与反斜线；笔记正文摘录仅在会话内存缓存，绝不写入 `.board`。

笔迹 points 是非空采样数组，每点为 x、y、pressure、time。x/y 必须为有限数字，任一点非法都拒绝普通加载，不能过滤后回写。pressure 历史缺省为 0.25、time 为 0；已提供但类型错误/非有限则拒绝。pressure 当前规范化到 0–1。time 是输入事件时间值，用于采样，不代表跨设备绝对时间。

brush 快照包含 kind、color、size、opacity、pressure。pressure 模式为 off / soft / standard / strong，kind 必须与 tool 一致；旧文件缺 brush 按笔迹属性和当前固定默认配置补齐。size 最小 0.1，opacity 限制 0.01–1；历史缺省颜色/粗细来自对应笔刷默认值。快照是旧笔迹外观的输入，不能让新偏好改写旧快照。

image 的 x/y/width/height 定义未旋转可见矩形；宽高必须为正数。rotation 是绕矩形中心顺时针的角度，规范化到 0–360 度。crop 用源图归一化比例描述可见区域，x/y 位于 0–1，width/height 为正且不越出源图；当前解析对范围作夹取，缺省全图。实际旋转边界不等于未旋转矩形，渲染、命中、缩放与适合内容须复用同一几何规则。

## 附件与临时状态

path 为 Vault 相对路径，只允许普通正斜线分段；不接受绝对路径、URL、反斜线、冒号、空段、`.` / `..` 或控制字符。图片通常位于相邻 `<画板名>.assets/`，但 path 才是引用依据；重命名画板不隐式移动或删除附件。附件可能晚于 `.board` 经 Sync 到达，缺附件不等于应删除元素。

仅复制 `.board` 不能保证携带图片。迁移备份保持旧引用且不修改附件；完整可迁移备份需要把引用附件和清单一起保存。

激光笔、选区、预览、输入诊断、DOM、Path2D、解码缓存、对象 URL 和任务状态均不持久化。保存明确列出根字段、元素字段、笔刷、点和 camera，不能依赖任意对象 spread 透传临时属性。

## 读取与未知数据

- 在来源边界验证键、值类型和支持的元素，未知持久字段或类型不静默剥离后保存。
- 提供的数值字段必须有限、文本/布尔类型正确；规范化的默认值只处理已定义的历史缺省或范围规则。
- 旧集合 strokes/images 只属于 v1/v2，v3+ 拒绝混入；旧版本也不能带新集合 elements/revision 混淆语义。
- 解析失败、格式过新或内容损坏时，进入源文件防写保护；当前 UI 仍待真实宿主验收，不承诺未来内容能被当前渲染器显示。
- 当前严格检查可发现未见过的字段，但不能补救已经发布的旧代码：新字段只要旧版不能无损保存，就必须通过旧版已认识的 schema 门禁拒绝其写入。

## 连续迁移与写回

| 来源 | 下一步 |
| --- | --- |
| v1 | 标记 v2，保留旧集合 |
| v2 | 图片在下、笔迹在上，合并成有序 elements 并补日期 |
| v3 | 图片补 rotation=0 与全图 crop |
| v4 | 添加稳定的旧文档因果身份，进入 v5 |
| v5 | 升级文档门禁为 v6（支持 text / note / shape 持久元素） |
| v6 | 无格式迁移 |

打开只在内存迁移，不自动写回。首次实际编辑保存前，原始 JSON 放到 `<原画板完整路径>.backups/schema-<来源版本>-<内容键>.board`，验证读回与原文完全一致；备份失败或空间不足就不升级覆盖。内容键用于查找而非密码学校验；去重以完整原文比较为准，不同内容绝不覆盖已有备份。不存在自动清理。

备份目录跟随当次来源路径命名，画板重命名时不暗中迁移旧备份。旧附件当前没有被迁移改变，所以保留原引用；将来涉及附件改写时必须先扩充备份范围，再实施迁移。恢复原格式应写入新文件，不能用直接覆盖日常原件演练回退。

## 兼容检查

`tests/fixtures/formats/v1.board` 至 `v6.board` 是固定合成样本。`check-format-migrations.mjs` 验证压力、笔刷、图层、锁定、几何、资源引用和稳定往返；`check-migration-backup.mjs` 验证首次写回前备份以及磁盘/读回失败。

这些检查不等于真实所有历史文档已逐一验收。后续显示回归、实际 Sync、多端字体/媒体等验证仍按基础计划执行。

## 完整备份目录（独立于文档 schema）

命令“完整备份当前画板（含图片附件）”在 `Infinite Board Backups/backup-…/` 创建 `document.board`、`assets/` 和最后写入的 `manifest.json`。快照包含当前可识别文档内容；原画板和源附件不被改动。manifest 使用独立的 `format=infinite-whiteboard-backup` / `version=1`，记录来源路径、每份文件的 SHA-256/字节数、附件来源到包内路径的映射及缺失列表。

这是可复制的目录备份，不是 ZIP，也不应直接把包内 `document.board` 当成已重定位的恢复文件。跨 Vault 搬迁需复制整个目录后运行“从完整备份恢复新画板”，输入其 Vault 相对路径。恢复先校验清单与全部附件，再在 `Infinite Board Restores/restored-…/` 创建独立目录，重映射图片引用，最后写 `Restored.board` 并使用新的文档因果身份。元素 ID/几何/压力与图层不变。

附件晚到或读/写/校验失败会产生明确的 incomplete 清单，不能宣称完整备份；恢复拒绝不完整、未知版本、路径逃逸、重复映射及校验不符。恢复中发生写失败时保留新建目录用于诊断，不覆盖源文件，也不自动清理部分附件。SHA-256 用来检测完整性，不是备份真实性的签名。

备份需要额外存储空间，包含原质量图片，当前按附件逐份读取/校验，不把所有图片一次性保存在内存中。损坏或未来格式无法解析时不承诺完整附件导出，仍须保留原始文件。实际宿主命令交互与跨端目录搬迁待 F20/F21 验收。

## 会话应急恢复

关闭时主文件和恢复副本都写失败，会在插件当前会话内保留序列化内容；独立的“恢复本次会话未保存画板”命令可以在标签已关闭后创建新的恢复文件。创建后读取核对，成功才清除相应快照。它不会覆盖原件，也不写入插件data.json。

这不是持久化备份：退出应用、强杀或停用插件可能丢失内存快照。UI明确提示先恢复存储并另存；同一失败会话只保留最新快照，不会按容量自动删除尚未保存内容。常规保存/恢复副本成功后会清理对应待恢复项，避免正常使用长期保留额外文档副本。
