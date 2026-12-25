# DnD 拖放 API

提供外部文件拖入宿主旁路通道、原生放置区域接管、曲目解析导入及向外拖出（Drag-out）操作能力。

::: warning 实验性
下文标为实验性的方法，以及 `dnd:copyCompleted`、`dnd:receiveChanged` 与 `dnd:resolveCompleted` 事件，在后续 2.x 版本中可能变化，需要 2.4.0 或更高版本的组件。见[实验性接口](../reference/versioning.md#实验性接口)。
:::

### dnd:copyCompleted

<!-- api-schema:begin event:dnd:copyCompleted -->
COPY 操作已记录的终态结果通知（至多向依然存活的原始发起文档投递一次；事件投递成功或查询成功不代表 COPY 操作最终成功）

发给它所涉及的窗口或面板里的页面。

**载荷**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `copyId` | `string` | 不透明 COPY 票据 copyId |
| `status` | `"prepared" \| "pending" \| "committing" \| "completed" \| "partial" \| "cancelled" \| "failed" \| "unknown"` | 已记录的状态（状态为 unknown 时严禁自动重试） |
| `cancellationRequested` | `boolean` | 是否已请求取消操作 |
| `count` | `integer` | 请求的来源项目数量（不代表实际成功插入的数量） |
| `playlistGuid` | `string` | 请求的目标播放列表 GUID（新建列表票据时固定为空字符串） |
| `backupAttempted` | `boolean` | 是否已进入原生撤销备份调用流程 |
| `backupReturned` | `boolean` | 备份调用是否正常返回（正常返回不保证撤销历史完全可逆） |
| `undoHistoryMayHaveChanged` | `boolean` | 撤销历史是否可能已发生改变（即使插入失败亦可能改变） |
| `selectionApplied` | `boolean` | 所请求的选择状态是否已确认应用（false 不保证无其他附带影响） |
| `focusApplied` | `boolean` | 所请求的焦点状态是否已确认应用（false 不保证无其他附带影响） |
| `actualPlaylistGuid` | `string` | 已确认的目标播放列表 GUID（目标未知时省略） |
| `insertedCount` | `integer` | 实际观察并确认插入的曲目数量（严禁按请求数量推断） |
| `position` | `integer` | 已确认的零基插入位置序号（来源为空时省略） |
| `failureCode` | `string` | 失败原因错误码 failureCode（已知时提供） |
| `newPlaylistName` | `string` | 请求的播放列表名称原文（仅新建列表票据提供） |
| `creationAttempted` | `boolean` | 是否已进入原生播放列表创建调用流程 |
| `creationReturned` | `boolean` | 创建调用是否正常返回（正常返回后后续核验仍可能失败） |
| `playlistCreated` | `boolean` | 是否已确认成功创建并取得 GUID（false 不排除残留未知的创建副作用） |
| `effect` | `"copy" \| "move"` | 请求执行的拖放效果 effect |
| `movedCount` | `integer` | 同列表 MOVE 操作观察确认移动的行数（此时不提供 insertedCount） |
| `sourceRemovalAttempted` | `boolean` | 是否已进入源列表的撤销备份调用（源列表撤销历史可能已发生变化） |
| `sourceRemovalReturned` | `boolean` | 源列表行删除调用是否已返回 |
| `sourceRemovedCount` | `integer` | 确认删除的源列表行数（确认未删除时为 0；若存在 sourceFailureCode 且缺省本字段，表示删除调用已进入但结果未确认，源行可能已被删除） |
| `sourceFailureCode` | `string` | 插入确认后源删除未完成的原因代码（此时操作状态为 partial；源行是否保留须以 sourceRemovedCount 为准） |
<!-- api-schema:end -->

### dnd.getPlaylistSnapshot

<!-- api-schema:begin dnd.getPlaylistSnapshot -->
实验性 API，后续版本可能发生变化。

分页读取已有播放列表的版本与连续曲目条目；内部队列列表不可用；若读取期间内容发生变化则返回 STALE_TARGET

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `playlistGuid` | `string` | 是 | 已有播放列表 GUID |
| `start` | `integer` | 否 | 零基分页起点。取值 `0` 到 `9007199254740991`（含端点）。默认 `0`。 |
| `count` | `integer` | 否 | 单页返回数量上限。取值 `1` 到 `256`（含端点）。默认 `100`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `playlistGuid` | `string` | 已确认的播放列表 GUID |
| `contentVersion` | `string` | 不透明内容版本号 contentVersion（更新选择或焦点不会推进版本） |
| `start` | `integer` | 原样回显请求的分页起点 start |
| `count` | `integer` | 实际返回的连续条目数量（受 64 KiB 响应预算限制） |
| `total` | `integer` | 播放列表内的总项目数 total |
| `items` | `DndPlaylistItem[]` | 连续分页条目列表（若 MediaRead 被拒绝则整页读取失败） |
| `items[].index` | `integer` | 播放列表内的零基位置序号 |
| `items[].handle` | `string` | 公开曲目句柄 handle（必要时包含 subsong 后缀） |
| `items[].path` | `string` | 规范化的媒体位置路径 |
| `items[].subsong` | `integer` | 解码器分配的子音轨标识 subsong |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### dnd.prepareCopy

<!-- api-schema:begin dnd.prepareCopy -->
实验性 API，后续版本可能发生变化。

基于处于 ready 状态的解析结果为当前文档准备 COPY 票据（此时不写入列表内容或撤销历史；精确插入须提供原快照版本）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `resolveOperationId` | `string` | 是 | 属于当前精确文档处于 ready 状态的解析操作标识 |
| `playlistGuid` | `string` | 是 | 已有目标播放列表 GUID |
| `placement` | `"append" \| "insert"` | 是 | 放置模式：追加到当前末尾（append）或依据原快照版本精确插入（insert） |
| `position` | `integer` | 否 | insert 模式必填，append 模式禁止传入。取值 `0` 到 `9007199254740991`（含端点）。 |
| `contentVersion` | `string` | 否 | 原快照版本号 contentVersion（insert 模式必填，append 模式禁止传入） |
| `effect` | `"copy" \| "move"` | 否 | 拖放效果：copy 仅复制插入曲目；move 仅接受 rows 结果（若目标为源列表则就地重排，否则在插入确认后删除源行；若移动正在播放或已入队的行，播放与队列照常继续，但脱离原列表索引）。默认 `"copy"`。 |
| `clearSelection` | `boolean` | 否 | 确认插入完成后清除列表先前选区。默认 `false`。 |
| `selectInserted` | `boolean` | 否 | 确认插入完成后选中新插入的行。默认 `false`。 |
| `focusInserted` | `boolean` | 否 | 聚焦首条插入行（不激活播放列表或触发播放）。默认 `false`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `copyId` | `string` | 不透明 COPY 票据 copyId |
| `status` | `"prepared"` | 票据已准备就绪（尚未实际写入播放列表） |
| `count` | `integer` | 请求的来源项目数量 count |
| `playlistGuid` | `string` | 目标播放列表 GUID |
| `expiresInMs` | `integer` | 票据剩余有效时间（单位毫秒；读取查询操作不会续期） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### dnd.prepareNewPlaylistCopy

<!-- api-schema:begin dnd.prepareNewPlaylistCopy -->
实验性 API，后续版本可能发生变化。

准备复制到新播放列表的票据（此时不创建列表；空来源始终不建列表；准备后须调用 commitCopy 提交；提交失败时不会自动删除已创建的列表）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `resolveOperationId` | `string` | 是 | 属于当前精确文档处于 ready 状态的解析操作标识 |
| `name` | `string` | 是 | 新建播放列表名称（允许显式空串；最多 1024 个 UTF-8 字节，不可含 NUL；可通过 suggestPlaylistName 查询建议名称） |
| `clearSelection` | `boolean` | 否 | 确认插入完成后清除列表原有选区。默认 `false`。 |
| `selectInserted` | `boolean` | 否 | 确认插入完成后选中新插入行。默认 `false`。 |
| `focusInserted` | `boolean` | 否 | 聚焦首条新插入行（不激活播放列表或触发播放）。默认 `false`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `copyId` | `string` | 供 commitCopy 及其他 COPY 相关方法使用的不透明票据 copyId |
| `status` | `"prepared"` | 票据已准备就绪（尚未实际创建播放列表） |
| `count` | `integer` | 请求的来源项目数量（数量为 0 时不创建列表） |
| `name` | `string` | 请求创建的播放列表原始名称 |
| `expiresInMs` | `integer` | 票据剩余有效时间（单位毫秒；读取查询操作不会续期） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

解析结果为空时，提交完成但不创建列表。名称按传入原文使用；需要建议时先调用
`dnd.suggestPlaylistName`。创建与插入是分开的原生动作，失败可能留下列表。请查看
`status`、`playlistCreated` 和 `actualPlaylistGuid`；宿主不会自动删除它。
`unknown` 保留已确认的创建事实，但不填写无法确认的插入数量。

### dnd.commitCopy

<!-- api-schema:begin dnd.commitCopy -->
实验性 API，后续版本可能发生变化。

一次性受理 COPY 操作；重复调用仅只读返回当前状态，实际执行结果须经 getCopyState 查询；已进入的原生调用无法撤回

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `copyId` | `string` | 是 | 当前精确文档持有的不透明票据 copyId |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `copyId` | `string` | 不透明 COPY 票据 copyId |
| `status` | `"prepared" \| "pending" \| "committing" \| "completed" \| "partial" \| "cancelled" \| "failed" \| "unknown"` | 操作当前状态（pending 表示请求已受理，不代表执行已完成） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### dnd.getCopyState

<!-- api-schema:begin dnd.getCopyState -->
实验性 API，后续版本可能发生变化。

查询已记录的 COPY 操作结果（来源或目标在此后失效不妨碍读取已保留的结果）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `copyId` | `string` | 是 | 当前精确文档持有的不透明票据 copyId |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `copyId` | `string` | 不透明 COPY 票据 copyId |
| `status` | `"prepared" \| "pending" \| "committing" \| "completed" \| "partial" \| "cancelled" \| "failed" \| "unknown"` | 已记录的状态（状态为 unknown 时严禁自动重试） |
| `cancellationRequested` | `boolean` | 是否已请求取消操作 |
| `count` | `integer` | 请求的来源项目数量（不代表实际成功插入的数量） |
| `playlistGuid` | `string` | 请求的目标播放列表 GUID（新建列表票据时固定为空字符串） |
| `backupAttempted` | `boolean` | 是否已进入原生撤销备份调用流程 |
| `backupReturned` | `boolean` | 备份调用是否正常返回（正常返回不保证撤销历史完全可逆） |
| `undoHistoryMayHaveChanged` | `boolean` | 撤销历史是否可能已发生改变（即使插入失败亦可能改变） |
| `selectionApplied` | `boolean` | 所请求的选择状态是否已确认应用（false 不保证无其他附带影响） |
| `focusApplied` | `boolean` | 所请求的焦点状态是否已确认应用（false 不保证无其他附带影响） |
| `actualPlaylistGuid` | `string` | 已确认的目标播放列表 GUID（目标未知时省略） |
| `insertedCount` | `integer` | 实际观察并确认插入的曲目数量（严禁按请求数量推断） |
| `position` | `integer` | 已确认的零基插入位置序号（来源为空时省略） |
| `failureCode` | `string` | 失败原因错误码 failureCode（已知时提供） |
| `newPlaylistName` | `string` | 请求的播放列表名称原文（仅新建列表票据提供） |
| `creationAttempted` | `boolean` | 是否已进入原生播放列表创建调用流程 |
| `creationReturned` | `boolean` | 创建调用是否正常返回（正常返回后后续核验仍可能失败） |
| `playlistCreated` | `boolean` | 是否已确认成功创建并取得 GUID（false 不排除残留未知的创建副作用） |
| `effect` | `"copy" \| "move"` | 请求执行的拖放效果 effect |
| `movedCount` | `integer` | 同列表 MOVE 操作观察确认移动的行数（此时不提供 insertedCount） |
| `sourceRemovalAttempted` | `boolean` | 是否已进入源列表的撤销备份调用（源列表撤销历史可能已发生变化） |
| `sourceRemovalReturned` | `boolean` | 源列表行删除调用是否已返回 |
| `sourceRemovedCount` | `integer` | 确认删除的源列表行数（确认未删除时为 0；若存在 sourceFailureCode 且缺省本字段，表示删除调用已进入但结果未确认，源行可能已被删除） |
| `sourceFailureCode` | `string` | 插入确认后源删除未完成的原因代码（此时操作状态为 partial；源行是否保留须以 sourceRemovedCount 为准） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### dnd.cancelCopy

<!-- api-schema:begin dnd.cancelCopy -->
实验性 API，后续版本可能发生变化。

停止尚未进入执行的步骤（进入创建或备份之后取消可能残留列表或撤销历史副作用，且无法撤回已进入的原生调用）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `copyId` | `string` | 是 | 当前精确文档持有的不透明票据 copyId |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `cancellationRequested` | `boolean` | 是否已记录取消请求（进入终态后的调用不会修改该标记） |
| `tooLate` | `boolean` | 已进入底层创建或备份阶段，取消操作无法保证无副作用 |
| `status` | `"prepared" \| "pending" \| "committing" \| "completed" \| "partial" \| "cancelled" \| "failed" \| "unknown"` | 操作实际当前状态 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### dnd.releaseCopy

<!-- api-schema:begin dnd.releaseCopy -->
实验性 API，后续版本可能发生变化。

释放准备阶段或终态票据（处于 pending 或 committing 状态时返回 OPERATION_PENDING）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `copyId` | `string` | 是 | 当前精确文档持有的不透明票据 copyId |

**返回值**

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->


## DnD API - 文件拖入与拖出 (4 个 API)

Windows 把拖入的文件列表交给原生窗口而非页面，且 HTML5 `File` 对象隐藏文件系统
路径，因此本命名空间作为**旁路通道**提供宿主视角的真实路径。它不替代 HTML5 拖放：
`dragenter` / `dragover` / `drop` 照原样触发。

事件：`dnd:enter`、`dnd:leave`、`dnd:drop`、`dnd:capabilitiesChanged`，以及拖出
方向的 `dnd:dragEnded` 与 `dnd:dragCompleted`（见 `dnd.prepareDrag`）。**没有** `dnd:over` 事件——一次拖放
会产生上百次 `DragOver`，逐次发射会淹没 bridge；需要跟踪光标的页面用 HTML5
`dragover`。

**页面按 HTML5 的方式接受放下**：在接收放下的元素上，`dragover` 里调
`preventDefault()`。没有处理函数这样做的地方，宿主替页面拒收：光标显示禁止，松手
拒绝放置操作，不派发 `dnd:drop` 事件，并阻止浏览器默认打开拖入的文件。文本输入框保留原生文本放下行为。拖拽进入窗口初期的 500 ms 内，在页面响应前光标默认显示为复制状态，避免出现禁止图标闪烁；在此期间释放的拖拽操作正常投递。

`dnd:enter`、`dnd:drop` 与 `dnd.getPathsAsync` 报告拖动的 `source`：从本窗口的页面
拖出为 `self`，从同一个 foobar2000 的另一个窗口拖出为 `other-window`，其余为
`external`。已经用 HTML5 事件处理了自己拖动的页面，可以据此忽略宿主送来的同一批
文件。宿主给它承载的窗口里开始的拖动加一个标记，据此判断；任何程序都能仿造这个
标记，所以它只是提示，不是安全检查。

反方向——把曲目作为真实文件**拖出**窗口——走 `dnd.prepareDrag`。

### dnd.getCapabilities

<!-- api-schema:begin dnd.getCapabilities -->
获取当前窗口拖放集成支持的功能特性（调用窗口未注册拖放支持时返回 NOT_FOUND）

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `html5` | `boolean` | 页面是否可正常接收标准 HTML5 拖放事件（false 表示窗口宿主未启用拖放支持） |
| `paths` | `boolean` | 是否支持通过 dnd.getPathsAsync 与 dnd:* 事件获取真实路径（该能力在窗口生命周期内可能因页面导航或放置目标重新注册而变化，变更时由 dnd:capabilitiesChanged 派发通知） |
| `hosting` | `"visual" \| "standard"` | 窗口承载 WebView 的工作模式（主窗口与独立弹出窗口为 visual，DUI / CUI 宿主面板为 standard） |
| `pathsUnavailableReason` | `"register-failed" \| "forward-unavailable" \| "inner-target-not-found" \| "chain-failed" \| "origin-untrusted"` | 无法获取真实路径 paths 的原因代码（字段出现即代表 paths 为 false） |
| `dragOut` | `boolean` | 是否支持通过 dnd.prepareDrag 向窗口外部拖出文件（独立于 paths 能力） |
| `dragOutUnavailableReason` | `"not-visual-hosting" \| "runtime-too-old" \| "register-failed"` | 不支持向外拖出文件 dragOut 的原因代码（字段出现即代表 dragOut 为 false） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

`html5`、`paths`、`dragOut` 三者相互独立：面板模式宿主会失去路径旁路通道，而 HTML5
拖放事件仍然工作（Chromium 自行处理）；`dragOut` 另外依赖 WebView2 运行时。`hosting`
为 `"visual"`（主窗口 / 弹出窗口）或 `"standard"`（DUI / CUI 面板，此时路径不可用）。
`pathsUnavailableReason` 仅当 `paths` 为 `false` 时出现，取值为 `origin-untrusted`、
`inner-target-not-found`、`forward-unavailable`、`chain-failed`、`register-failed` 之一。

`dragOut` 为 `true` 表示页面可用 `dnd.prepareDrag` 把文件拖出。
`dragOutUnavailableReason` 仅当它为 `false` 时出现：`not-visual-hosting`（面板模式，
拖动源由 Chromium 持有）、`runtime-too-old`（WebView2 运行时早于拖放开始事件，需要
Edge 144 或更新）、`register-failed`。

能力在窗口生命周期内并非恒定：导航到不同 origin 会收回路径访问权，并发射
`dnd:capabilitiesChanged`，载荷携带同样这些字段。

```javascript
const caps = await fb2k.invoke('dnd.getCapabilities');

fb2k.on('dnd:capabilitiesChanged', (data) => {
    dropZoneEl.hidden = !data.paths;
});
```

### dnd.getPathsAsync

<!-- api-schema:begin dnd.getPathsAsync -->
直接从宿主内存中读取一次拖放会话的真实路径（不依赖 dnd:* 消息的到达顺序，在 await 异步等待后依然有效；调用窗口未注册拖放支持时返回 NOT_FOUND）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `sessionId` | `string` | 否 | 待查询的拖放会话标识 sessionId（取自 dnd:* 事件载荷；省略或传入空字符串时查询当前窗口处于活动状态或最近结束的会话）。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `sessionId` | `string` | 路径列表所属的会话标识 sessionId（未检索到会话时返回空字符串，用于区分无活动会话与有会话但无文件） |
| `paths` | `string[]` | 真实文件绝对路径列表（顺序与 DataTransfer.files 一致；若会话已过期、未带文件或文档源 origin 不受信则返回空数组） |
| `resolvedPaths` | `(string \| null)[]` | 与 paths 对应下标的 .lnk 快捷方式目标路径（非快捷方式、指向 Shell 对象、路径超长或解析失败时返回 null；失效快捷方式仍返回其记录的目标路径；数组长度恒等于 paths） |
| `source` | `"self" \| "other-window" \| "external"` | 该会话拖拽手势来源分类（取值规则同 dnd:enter 中的 source 字段；未找到会话时省略） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

在 HTML5 `drop` 处理函数中取路径的可靠方式：读宿主会话状态而非推送到页面的快照，
不依赖消息投递顺序。路径顺序与 `DataTransfer.files` 一致，可按下标配对。

`resolvedPaths` 携带快捷方式（`.lnk`）的目标路径，**长度恒等于 `paths`**，因此对一个
数组有效的下标对另一个同样有效；非快捷方式的项为 `null`。它与 `paths` 同时被清空，
不会单独为空。

会话不存在、已过期、未携带文件列表，或 origin 不被信任时，`paths` 为空数组。会话
存储是 per-window 的，仅凭 id 无法读取其他窗口的路径。

```javascript
document.addEventListener('drop', async (event) => {
    event.preventDefault();
    const res = await fb2k.invoke('dnd.getPathsAsync');
    if (res.success === false) throw new Error(res.error);
    const { paths } = res;
    if (paths.length) {
        await fb2k.invoke('playlist.addPaths', { paths });
    }
});
```

### dnd.prepareDrag

<!-- api-schema:begin dnd.prepareDrag -->
传入一组文件路径以获取一枚一次性拖放凭据 token，供本窗口下一次向外拖拽时携带对应文件；参数校验失败最先报错；在解析或校验路径前先校验文档源 origin（未获授权返回 ORIGIN_DENIED），再检查窗口的 dragOut 能力（不支持返回 NOT_SUPPORTED），最后要求每条路径均可解析为本地文件（解析失败返回 INVALID_PATH）并通过路径安全检查（权限不足返回 PERMISSION_DENIED）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `paths` | `string[]` | 是 | 待拖出文件的目标位置标识（支持原生本地路径、file:// 与 file-relative:// 协议 URL、archive:// / unpack:// 压缩包内项目以及「路径\|subsong:N」格式；不校验底层文件物理是否存在）。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `token` | `string` | 不透明的一次性拖拽凭据 token（32 位小写十六进制字符，自签发后 30 秒内有效，严格绑定发起请求的窗口，新的成功调用将使旧 token 作废） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

宿主先校验参数形状，再判定文档 origin，然后把路径归一化为原生路径并按与 `queue.addPaths` 相同的方式
校验，通过后才铸 token。拖放真正开始时，宿主凭 token 换回这份已校验的列表——
**拖放时刻不从页面接受任何路径**。

**token 必须在 `dragstart` 之前取得。** 拖放数据存储只在 `dragstart` 处理函数同步
执行期间可写，在里面 `await` 本方法会让随后的 `setData` 静默失败，拖放空着出去。
请在 `pointerdown` 时请求并保存，在 `dragstart` 里同步使用。按下后立刻拖动仍可能
抢在回包之前触发 `dragstart`；此时没有 token，这次拖放就是普通的网页拖放。

token 存活 30 秒、由第一次使用它的拖放消费，并绑定请求它的窗口。同一窗口的下一次
调用成功后，旧 token 失效，即使尚未过期。

**`dragstart` 里必须同时写两样东西：**

1. `e.dataTransfer.setData('text/plain', 'fb2k-dnd-token/1:' + token)`——宿主凭
   这个前缀识别拖出。`text/plain` 槽位因此被占用；宿主在拖放离开前把它置空，文本类
   目标收到的是空串而不是 token。
2. `e.dataTransfer.effectAllowed = 'copy'`——**必设**。文件挂上之后，**移动**由放置
   目标执行（目的地与源同一分区时资源管理器默认就是移动），因此允许效果比 copy
   更宽的拖放，宿主一律不挂文件。不设等于 `copy | move | link`，同样挂不上文件。

**拖出的结果：**

- 宿主接受 token 后，自行带着文件执行拖拽。拖拽结束时，页面的 `dragend` 在
  `dataTransfer.dropEffect` 中报告结果：`'copy'` 表示目标接收了文件，`'none'` 表示拖拽
  被取消或没有目标接受。宿主同时发送 `dnd:dragCompleted`，`result` 与之相同。两者经不同
  通道送达，事件晚于 `dragend` 到达时，该次 `dragend` 报告 `'none'`，结果以事件为准。
- 宿主拒绝时，在拖拽开始时发送 `dnd:dragEnded`，载荷为
  `{ result: 'failed', code, error }`。`code` 为
  `PERMISSION_DENIED`（token 未知、过期、已消费、被顶掉或来自其他窗口）、
  `INVALID_PARAMS`（`effectAllowed` 不是 `'copy'`）或 `OPERATION_FAILED`（文件列表
  无法挂载）。拖拽不会被取消：宿主清除 token 文本，拖拽作为不带文件的网页拖拽继续，
  页面内的放置（例如把曲目拖进播放列表）依然有效。只有 token 文本无法清除时，宿主才
  取消本次拖拽。

拖拽进行期间，宿主窗口等待放置目标响应，与普通 HTML5 拖拽相同。不带 token 前缀的
拖拽照常进行，不发送这两个事件。

落到目标的永远是物理文件：cue / 多曲目容器里的一条曲目拖走整个容器，`archive://` /
`unpack://` 项拖走整个压缩包，传入的多项可能折叠为一个文件。

错误码：`NOT_FOUND`（调用窗口无 dnd 注册）、`ORIGIN_DENIED`（origin 不受信；在参数形状
错误之后、一切路径检查之前判定）、`NOT_SUPPORTED`（`dragOut` 为 `false`）、`INVALID_PARAMS`（`paths`
缺失、为空或元素非字符串）、`INVALID_PATH`（某项背后无本地文件；`paths[i]` 是传入
数组下标）、`PERMISSION_DENIED`（某项被路径安全策略拒绝；`paths[i]` 是归一化去重后
列表的下标）、`OPERATION_FAILED`（无法创建 token）。错误信息不含路径。
处理函数返回的错误信封使 Promise resolve；通信失败仍可能 reject。
有效 token 在检查允许效果或附加文件之前就已消费，因此拖放开始时失败后，
重试前也必须申请新 token。

```javascript
let token = null;
el.addEventListener('pointerdown', async () => {
    token = null;
    const r = await fb2k.invoke('dnd.prepareDrag', { paths: [trackPath] });
    if (r.success) token = r.token;
});
el.addEventListener('dragstart', (e) => {
    if (!token) return;
    e.dataTransfer.setData('text/plain', 'fb2k-dnd-token/1:' + token);
    e.dataTransfer.effectAllowed = 'copy';
});
fb2k.on('dnd:dragEnded', (p) => console.warn('drag-out refused:', p.code, p.error));
fb2k.on('dnd:dragCompleted', (p) => console.log('drag-out ended:', p.result));
```

### dnd.startDrag

<!-- api-schema:begin dnd.startDrag -->
未实现接口（固定返回 NOT_SUPPORTED 错误；请改用 dnd.prepareDrag）

无参数。

**返回值**

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

::: tip 注意
拖出功能由 `dnd.prepareDrag` 提供。本方法返回 `{ success: false, code: 'NOT_SUPPORTED' }`。

该 Promise 会 **resolve** 这个信封而不是 reject——宿主把 handler 返回的错误信封当作
正常结果投递，因此应判断 `success`；通信失败仍可能 reject。
:::

## 交互投递与限制

`dnd.getPathsAsync` 与 `dnd.getCapabilities` 都从消息自带的 HWND 解析调用窗口，
因此页面无法读取其他窗口的拖放会话。不受信任的 origin 拿不到路径，而 HTML5 拖放
事件仍然工作，因此应对 `paths` 与 `html5` 分别判断，而不是一并隐藏全部拖放提示。
`dnd.startDrag` 会报告拖出目前的 native 限制，而不是实现 OLE drag source。


## 独立解析

### dnd.resolveAsync

<!-- api-schema:begin dnd.resolveAsync -->
实验性 API，后续版本可能发生变化。

在不改动播放列表、播放队列或文件标签的前提下解析明确提供的文件路径、曲目 handle 或列表行；三种输入形式必须且只能提供一种（路径与 handle 允许传入空数组）；原生底层处理可能更新元信息缓存并弹出进度提示框；调用回执仅代表操作已被受理

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `paths` | `string[]` | 否 | 待解析的文件路径列表（经原生层执行文件过滤与目录展开；若需显式指定 subsong 请改用 handles）。最多 256 项。 |
| `handles` | `ResolveHandle[]` | 否 | 待加载元信息的曲目句柄 handle 列表（严格保留传入顺序、重复项目与 subsong 索引）。最多 256 项。 |
| `handles[].path` | `string` | 是 | 不包含 \|subsong:N 后缀的媒体文件物理位置路径。不能为空。 |
| `handles[].subsong` | `integer` | 否 | 解码器分配的子音轨标识 subsong（普通单曲文件固定为 0）。取值 `0` 到 `4294967295`（含端点）。默认 `0`。 |
| `rows` | `DndRowSource` | 否 | 指定快照版本的播放列表行。按原样取用，不过滤也不展开。后续 MOVE 操作会用这些行作为来源。 |
| `rows.playlistGuid` | `string` | 是 | 源播放列表 GUID |
| `rows.contentVersion` | `string` | 是 | 读取行数据时由 dnd.getPlaylistSnapshot 捕获的内容版本号 contentVersion |
| `rows.indices` | `integer[]` | 是 | 播放列表行序号（须严格单调递增且不重复）。不能为空。最多 2048 项。每一项不小于 `0`。 |
| `noFilter` | `boolean` | 否 | 是否禁用针对 paths 路径列表的原生预排序与去重机制（输入限制与全局排除偏好设置仍生效；默认 false；仅对 paths 输入分支生效） |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `operationId` | `string` | 不透明的解析操作标识 operationId |
| `status` | `"pending"` | 解析操作当前运行状态 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### dnd.getResolveState

<!-- api-schema:begin dnd.getResolveState -->
实验性 API，后续版本可能发生变化。

查询属于当前文档的解析操作状态（涵盖终态事件先于调用回执到达的情形；未知、已过期、已释放或属于其他文档的 ID 均返回 NOT_FOUND）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `operationId` | `string` | 是 | 受理该解析操作的精确窗口与文档上下文绑定标识。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `status` | `"pending" \| "ready" \| "cancelled" \| "failed"` | 解析操作当前运行状态 |
| `cancellationRequested` | `boolean` | 是否已请求放弃该解析操作的结果 |
| `nativePending` | `boolean` | 原生后台真实回调到达主线程前为 true（false 不代表工作槽位已完全释放，结果可能仍处于校验阶段） |
| `count` | `integer` | 解析成功的项目总数（仅在操作处于 ready 状态时提供） |
| `failureCode` | `string` | 解析失败原因描述（仅在操作处于 failed 状态时提供） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### dnd.getResolvedItems

<!-- api-schema:begin dnd.getResolvedItems -->
实验性 API，后续版本可能发生变化。

从处于 ready 状态的解析结果中分页读取连续条目（不重新解析或读取底层文件；受 64 KiB 响应预算限制，实际返回数量可能少于请求数量）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `operationId` | `string` | 是 | 当前文档通过 resolveAsync 调用获得的解析操作标识 operationId。不能为空。 |
| `start` | `integer` | 否 | 零基分页起点（若大于或等于结果总数则返回空页）。取值 `0` 到 `9007199254740991`（含端点）。默认 `0`。 |
| `count` | `integer` | 否 | 单页最多返回的项目数量。取值 `1` 到 `256`（含端点）。默认 `100`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `operationId` | `string` | 不透明的解析操作标识 operationId |
| `start` | `integer` | 原样回显请求的零基分页起点 start |
| `count` | `integer` | 实际返回的条目数量（下一页请求起点为 start + count） |
| `total` | `integer` | 处于 ready 状态的解析结果集项目总数 total |
| `items` | `ResolvedItem[]` | 满足请求分页大小与 64 KiB 响应预算限制的连续条目列表 |
| `items[].index` | `integer` | 解析结果集内稳定的零基项目序号 |
| `items[].handle` | `string` | 公开曲目句柄键 handle（必要时附带 subsong 后缀） |
| `items[].path` | `string` | 规范化的媒体物理文件位置路径 |
| `items[].subsong` | `integer` | 解码器分配的子音轨标识 subsong（不保证序号连续） |
| `items[].metadataAvailable` | `boolean` | 元信息缓存是否命中可用（true 仅表示缓存可用，不保证底层媒体可正常播放或解码） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### dnd.cancelResolve

<!-- api-schema:begin dnd.cancelResolve -->
实验性 API，后续版本可能发生变化。

放弃该操作的宿主端解析结果（不承诺中止原生工作，亦无法撤销已返回的普通 handle；原生工作直到真实底层回调到达时才释放槽位占用）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `operationId` | `string` | 是 | 受理该解析操作的精确窗口与文档上下文绑定标识。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `cancellationRequested` | `boolean` | 是否已请求放弃该解析操作的结果 |
| `nativePending` | `boolean` | 是否仍在等待底层原生真实回调返回 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### dnd.releaseResolved

<!-- api-schema:begin dnd.releaseResolved -->
实验性 API，后续版本可能发生变化。

释放终态解析操作（处于 pending 状态的操作将返回 OPERATION_PENDING；状态不明的原生工作在释放后仍会保留内部资源预留）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `operationId` | `string` | 是 | 受理该解析操作的精确窗口与文档上下文绑定标识。不能为空。 |

**返回值**

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### dnd.suggestPlaylistName

<!-- api-schema:begin dnd.suggestPlaylistName -->
实验性 API，后续版本可能发生变化。

使用同一份处于 ready 状态的句柄集合向 foobar2000 查询建议的播放列表名称（不创建列表；无建议名称时返回空字符串）。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `operationId` | `string` | 是 | 受理该解析操作的精确窗口与文档上下文绑定标识。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `available` | `boolean` | foobar2000 原生层是否生成了建议的播放列表名称 |
| `name` | `string` | 建议的播放列表名称（未产生建议时为空字符串） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### dnd:resolveCompleted

<!-- api-schema:begin event:dnd:resolveCompleted -->
解析操作首次进入终态时的通知（仅向依然存活的发起文档投递一次；可能早于方法调用回执到达，可通过 getResolveState 恢复状态；此后的取消、失效或释放不再重复触发事件；解析完成不代表所有文件均可成功读取）

发给它所涉及的窗口或面板里的页面。

**载荷**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `operationId` | `string` | 不透明的解析操作标识 operationId |
| `status` | `"ready" \| "cancelled" \| "failed"` | 解析操作当前运行状态 |
| `count` | `integer` | 解析成功的项目总数（仅在操作处于 ready 状态时提供） |
| `failureCode` | `string` | 解析失败原因描述（仅在操作处于 failed 状态时提供） |
<!-- api-schema:end -->

### dnd.setReceiveEnabled

<!-- api-schema:begin dnd.setReceiveEnabled -->
实验性 API，后续版本可能发生变化。

为 Visual 主窗口的后续拖拽手势启用原生 COPY 接收；本组件页面发起的拖动（无论本窗口还是跨窗口）以及 foobar2000 无法导入的数据仍由页面按标准 HTML5 处理；停用时立即撤销当前接收区域；已接管的手势不会回退至 HTML5

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `enabled` | `boolean` | 是 | 传 false 时同时立即撤销当前接收区域 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `enabled` | `boolean` | 后续 Enter 拖入是否使用原生接收机制 |
| `status` | `"idle" \| "hovering" \| "accepted" \| "rejected" \| "ended"` | accepted 状态表示自有输入已排队，不代表解析或 COPY 完成 |
| `supported` | `boolean` | 仅表示格式检查结果，不保证底层媒体可正常读取 |
| `nativeSource` | `boolean` | SDK 格式分类结果，不代表来源权限已获授权 |
| `retiredThrough` | `integer` | 已退休的最大布局版本号 |
| `sessionId` | `string` | 当前文档最近一次手势会话标识 |
| `requestId` | `string` | 待答复的查询标识 requestId；无待答复查询时省略 |
| `requestExpiresInMs` | `integer` | 查询剩余有效期（单位毫秒；读取操作不会延长有效期） |
| `layoutVersion` | `integer` | 最近授权的布局版本号（对应授权许可可能已过期） |
| `targetId` | `string` | 最近授权的页面目标标识 targetId |
| `operationId` | `string` | 使用现有解析方法查询此文档所属的操作标识 operationId |
| `failureCode` | `string` | 拒绝原因代码 failureCode（已知时提供） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### dnd.getReceiveState

<!-- api-schema:begin dnd.getReceiveState -->
实验性 API，后续版本可能发生变化。

恢复当前文档的最新接收状态及待答复区域查询

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `enabled` | `boolean` | 后续 Enter 拖入是否使用原生接收机制 |
| `status` | `"idle" \| "hovering" \| "accepted" \| "rejected" \| "ended"` | accepted 状态表示自有输入已排队，不代表解析或 COPY 完成 |
| `supported` | `boolean` | 仅表示格式检查结果，不保证底层媒体可正常读取 |
| `nativeSource` | `boolean` | SDK 格式分类结果，不代表来源权限已获授权 |
| `retiredThrough` | `integer` | 已退休的最大布局版本号 |
| `sessionId` | `string` | 当前文档最近一次手势会话标识 |
| `requestId` | `string` | 待答复的查询标识 requestId；无待答复查询时省略 |
| `requestExpiresInMs` | `integer` | 查询剩余有效期（单位毫秒；读取操作不会延长有效期） |
| `layoutVersion` | `integer` | 最近授权的布局版本号（对应授权许可可能已过期） |
| `targetId` | `string` | 最近授权的页面目标标识 targetId |
| `operationId` | `string` | 使用现有解析方法查询此文档所属的操作标识 operationId |
| `failureCode` | `string` | 拒绝原因代码 failureCode（已知时提供） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### dnd.setReceiveRegion

<!-- api-schema:begin dnd.setReceiveRegion -->
实验性 API，后续版本可能发生变化。

为当前宿主查询授权保持不变的矩形目标；若查询已过期或已退休则返回 STALE_TARGET；在收到撤销确认前回退前须保持区域几何结构不变

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `sessionId` | `string` | 是 | 当前文档接收状态中的不透明会话标识 sessionId |
| `requestId` | `string` | 是 | 宿主当前查询 requestId（自发起时起 250 毫秒内有效） |
| `layoutVersion` | `integer` | 是 | 改变区域前须先撤销旧布局。取值 `1` 到 `9007199254740991`（含端点）。 |
| `targetId` | `string` | 是 | 页面定义的目标标识 targetId（最多 128 个 UTF-8 字节） |
| `rect` | `DndReceiveRect` | 是 | 完整接收矩形区域（不得有空洞或遮挡） |
| `rect.left` | `number` | 是 | 包含边界的 CSS 像素左边缘 |
| `rect.top` | `number` | 是 | 包含边界的 CSS 像素上边缘 |
| `rect.right` | `number` | 是 | 不包含边界的 CSS 像素右边缘 |
| `rect.bottom` | `number` | 是 | 不包含边界的 CSS 像素下边缘 |
| `viewport` | `DndReceiveViewport` | 是 | 与矩形同时测量的视口信息 |
| `viewport.width` | `number` | 是 | window.innerWidth（单位为 CSS 像素） |
| `viewport.height` | `number` | 是 | window.innerHeight（单位为 CSS 像素） |
| `viewport.devicePixelRatio` | `number` | 是 | 测量时的 window.devicePixelRatio |
| `viewport.scale` | `number` | 是 | visualViewport.scale（取值须为 1） |
| `viewport.offsetX` | `number` | 是 | visualViewport.offsetLeft（取值须为 0） |
| `viewport.offsetY` | `number` | 是 | visualViewport.offsetTop（取值须为 0） |
| `viewport.scrollX` | `number` | 是 | window.scrollX（取值须为 0） |
| `viewport.scrollY` | `number` | 是 | window.scrollY（取值须为 0） |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `enabled` | `boolean` | 后续 Enter 拖入是否使用原生接收机制 |
| `status` | `"idle" \| "hovering" \| "accepted" \| "rejected" \| "ended"` | accepted 状态表示自有输入已排队，不代表解析或 COPY 完成 |
| `supported` | `boolean` | 仅表示格式检查结果，不保证底层媒体可正常读取 |
| `nativeSource` | `boolean` | SDK 格式分类结果，不代表来源权限已获授权 |
| `retiredThrough` | `integer` | 已退休的最大布局版本号 |
| `sessionId` | `string` | 当前文档最近一次手势会话标识 |
| `requestId` | `string` | 待答复的查询标识 requestId；无待答复查询时省略 |
| `requestExpiresInMs` | `integer` | 查询剩余有效期（单位毫秒；读取操作不会延长有效期） |
| `layoutVersion` | `integer` | 最近授权的布局版本号（对应授权许可可能已过期） |
| `targetId` | `string` | 最近授权的页面目标标识 targetId |
| `operationId` | `string` | 使用现有解析方法查询此文档所属的操作标识 operationId |
| `failureCode` | `string` | 拒绝原因代码 failureCode（已知时提供） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### dnd.revokeReceiveRegion

<!-- api-schema:begin dnd.revokeReceiveRegion -->
实验性 API，后续版本可能发生变化。

退休废弃指定布局并确认页面可以改变几何区域（相同的撤销操作可安全幂等重试）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `sessionId` | `string` | 是 | 待撤销退休布局所属的会话标识 |
| `layoutVersion` | `integer` | 是 | 退休撤销此布局及更早版本；改变 DOM 结构前须等待回包。取值 `1` 到 `9007199254740991`（含端点）。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `enabled` | `boolean` | 后续 Enter 拖入是否使用原生接收机制 |
| `status` | `"idle" \| "hovering" \| "accepted" \| "rejected" \| "ended"` | accepted 状态表示自有输入已排队，不代表解析或 COPY 完成 |
| `supported` | `boolean` | 仅表示格式检查结果，不保证底层媒体可正常读取 |
| `nativeSource` | `boolean` | SDK 格式分类结果，不代表来源权限已获授权 |
| `retiredThrough` | `integer` | 已退休的最大布局版本号 |
| `sessionId` | `string` | 当前文档最近一次手势会话标识 |
| `requestId` | `string` | 待答复的查询标识 requestId；无待答复查询时省略 |
| `requestExpiresInMs` | `integer` | 查询剩余有效期（单位毫秒；读取操作不会延长有效期） |
| `layoutVersion` | `integer` | 最近授权的布局版本号（对应授权许可可能已过期） |
| `targetId` | `string` | 最近授权的页面目标标识 targetId |
| `operationId` | `string` | 使用现有解析方法查询此文档所属的操作标识 operationId |
| `failureCode` | `string` | 拒绝原因代码 failureCode（已知时提供） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### dnd:receiveChanged

<!-- api-schema:begin event:dnd:receiveChanged -->
向所属文档报告原生接收状态变更或待答复区域查询（若偶发丢失事件可通过 getReceiveState 恢复状态）

发给它所涉及的窗口或面板里的页面。

**载荷**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `enabled` | `boolean` | 后续 Enter 拖入是否使用原生接收机制 |
| `status` | `"idle" \| "hovering" \| "accepted" \| "rejected" \| "ended"` | accepted 状态表示自有输入已排队，不代表解析或 COPY 完成 |
| `supported` | `boolean` | 仅表示格式检查结果，不保证底层媒体可正常读取 |
| `nativeSource` | `boolean` | SDK 格式分类结果，不代表来源权限已获授权 |
| `retiredThrough` | `integer` | 已退休的最大布局版本号 |
| `sessionId` | `string` | 当前文档最近一次手势会话标识 |
| `requestId` | `string` | 待答复的查询标识 requestId；无待答复查询时省略 |
| `requestExpiresInMs` | `integer` | 查询剩余有效期（单位毫秒；读取操作不会延长有效期） |
| `layoutVersion` | `integer` | 最近授权的布局版本号（对应授权许可可能已过期） |
| `targetId` | `string` | 最近授权的页面目标标识 targetId |
| `operationId` | `string` | 使用现有解析方法查询此文档所属的操作标识 operationId |
| `failureCode` | `string` | 拒绝原因代码 failureCode（已知时提供） |
<!-- api-schema:end -->

### dnd.getHoverSummary

<!-- api-schema:begin dnd.getHoverSummary -->
实验性 API，后续版本可能发生变化。

在不读取文件内容、不展开目录的前提下分类调用文档实际收到的拖入会话；首次查询启动有界属性查询；返回的计数仅作为类型提示，过滤设置与可添加性仍为未知

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `sessionId` | `string` | 是 | 显式提供 dnd:enter 或 receiveChanged 事件中的会话标识 sessionId（不接受任意路径） |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `sessionId` | `string` | 属于当前文档的真实 Enter 会话 |
| `state` | `"pending" \| "ready" \| "unavailable"` | 处于 pending 时可再次查询；unavailable 不代表载荷为空 |
| `basis` | `"enter-file-list"` | 计数仅描述 Enter 时捕获的 CF_HDROP 快照 |
| `addability` | `"unknown"` | 本查询不验证用户过滤设置，也不保证解码成功 |
| `total` | `integer` | 文件列表项数（非展开后的曲目数）；数量未知时省略 |
| `counts` | `DndHoverCounts` | 互斥类别计数，各类别合计等于 total；仅在 ready 时提供 |
| `counts.mediaCandidates` | `integer` | 由已装输入组件按路径识别的文件，不代表可成功解码 |
| `counts.playlists` | `integer` | 匹配已装播放列表加载器所声明扩展名的文件 |
| `counts.archives` | `integer` | 匹配已装压缩包读取器所声明扩展名的文件 |
| `counts.imageCandidates` | `integer` | 匹配 SDK 图片选择掩码的文件，不代表图片解码成功 |
| `counts.directories` | `integer` | 依据属性确认的目录，不展开目录内容 |
| `counts.unknown` | `integer` | 未经访问内容无法确认分类的条目 |
| `reason` | `"no-file-list" \| "input-limit" \| "classification-failed"` | 分类不可用的原因（不包含路径信息） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->
