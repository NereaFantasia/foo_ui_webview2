# fb.dnd 拖放

`fb.dnd` 暴露宿主视角的外部文件拖放会话，让页面能取到 HTML5 `File` 对象刻意
隐藏的真实文件系统路径；也让页面能把曲目作为真实文件**拖出**窗口，见
[拖出文件](#拖出文件)。

::: warning 实验性
[悬停分类](#悬停分类)、[原生接收](#原生接收)、[将解析结果复制到已有列表](#将解析结果复制到已有列表)、
[在窗口之间拖动行](#在窗口之间拖动行)与[解析路径或 handle](#解析路径或-handle) 各节的方法与事件，
在后续 2.x 版本中可能变化，组件和 SDK 都需要 2.4.0 或更高版本。见
[实验性接口](../reference/versioning.md#实验性接口)。
:::

## 悬停分类

### getHoverSummary(sessionId)

签名：`fb.dnd.getHoverSummary(sessionId: string): Promise<DndGetHoverSummaryResponse>`

传入 `dnd:enter` 或 `onReceiveChanged` 中实际收到的会话 ID，查询候选类型计数。
首次调用启动属性查询，`state` 为 `pending` 时可再次查询。`BUSY` 表示其他会话占用
唯一分类工作槽。不读取文件内容，不展开目录。可调用桥接接口的页面即使没有路径权限也能取得汇总计数。接口不接受任意路径，也不返回文件名。

ready 时，`counts` 区分 `mediaCandidates`、`playlists`、`archives`、`imageCandidates`、
`directories`、`unknown`。类别互斥，合计等于 Enter 时 CF_HDROP 的条目数 `total`。
混合原生对象只统计文件列表部分。没有可用文件列表时返回 `unavailable`；数量未知时
省略 total，不报成零。

媒体候选由已装输入组件的纯路径判断提供，列表和压缩包按组件声明的扩展名识别。
图片候选沿用 SDK 图片选择掩码。通过固定磁盘路径的属性区分文件与目录；显式 UNC、
非固定磁盘、重解析点、离线项及属性查询失败均归未知。父目录仍可能把固定盘路径
重定向到其他存储，属性调用没有可保证的时限。上限为 256 项、单路径 4096 UTF-8 字节、
总路径 64 KiB。不可用原因由 `reason` 报告：`no-file-list`、`input-limit` 或
`classification-failed`。

`addability` 始终为 `unknown`：公开 SDK 没有当前传入限制/排除掩码的读取接口，路径
识别也不证明能解码。本查询不承诺最终导入条数，不改变放下许可。快照属于原文档，
离开/放下后保留 60 秒，缺失终态最多保留 5 分钟；下次 Enter 覆盖它。
Drop 时载荷变化不会改写 Enter 快照。

## 原生接收

Visual 主窗口可以直接接收原生曲目对象，无须先转成文件列表。接收只解析输入；结果
ready 后，再用已有 COPY 方法添加到列表。其他宿主模式目前返回 `NOT_SUPPORTED`。

先订阅，再启用接收。查询带有 `sessionId` 和 `requestId`，页面用保持稳定、无遮挡的
完整矩形及实测视口答复。查询间隔至少 100 ms，自发起起有效 250 ms，通信时间计入。
查询或已受理的 `operationId` 丢失时，可用 `getReceiveState` 恢复。

移动、遮挡或禁用目标前，调用 `revokeReceiveRegion` 并等待成功回包，再改 DOM、提高
`layoutVersion`。授权过期不能代替撤销确认；确认会话已结束则可解除约束。授权期间
禁用根滚动、自动布局变化和视口平移。窗口几何、DPI 或缩放变化会结束该手势。

放下被接受后，宿主返回 COPY 并提供 `operationId`，但这不代表解析或插入成功。
查询解析状态或等待终态事件，再准备并提交 COPY。已接管的手势不会再交给 HTML5 或旧的
`dnd:drop` 监听器，拒绝时也一样。本组件页面发起的拖动（比如本窗口重排行，或从 popup 拖来的行）
和 foobar2000 无法导入的数据不会被接管，即使带着拖出用的文件，也照常收到未启用接收时的 HTML5
事件与 `dnd:*` 事件。

### setReceiveEnabled(enabled)

签名：`fb.dnd.setReceiveEnabled(enabled: boolean): Promise<DndSetReceiveEnabledResponse>`

启用对下次手势生效。停用立即撤销当前区域。导航和宿主重建会清除配置，不持久化。

### getReceiveState()

签名：`fb.dnd.getReceiveState(): Promise<DndGetReceiveStateResponse>`

读取当前文档最近一次手势；下次手势覆盖此状态。已受理的解析操作仍按原有期限查询。

### setReceiveRegion(options)

签名：`fb.dnd.setReceiveRegion(options: DndSetReceiveRegionParams): Promise<DndSetReceiveRegionResponse>`

提供 `sessionId`、`requestId`、`layoutVersion`、`targetId`、`rect` 和 `viewport`。
矩形使用 CSS 像素，不包含右侧和底部边界。视口包含 `width`、`height`、
`devicePixelRatio`、`scale`、`offsetX`、`offsetY`、`scrollX`、`scrollY`。
`scale` 须为 1，偏移和根滚动位置须为零。撤销前续期须保持同一矩形和目标；过期答复
返回 `STALE_TARGET`。

### revokeReceiveRegion(sessionId, layoutVersion)

签名：`fb.dnd.revokeReceiveRegion(sessionId: string, layoutVersion: number): Promise<DndRevokeReceiveRegionResponse>`

退休布局和在途答复。相同撤销可安全重试。回包丢失或失败时不能改变 DOM；应重试，
或查询并确认会话已经结束。

### onReceiveChanged(handler)

签名：`fb.dnd.onReceiveChanged(handler: (payload: DndReceiveChangedPayload) => void): () => void`

接收当前文档的区域查询与状态变化。调用返回函数取消订阅。

## 将解析结果复制到已有列表

ready 解析结果可以直接复制到指定的已有播放列表。宿主持有原始原生集合，页面不必用
handle 字符串重新构造。当前支持追加与精确插入，新建列表用 `prepareNewPlaylistCopy`。
由列表行解析的结果还可以移动，目标可以是原列表或其他列表。不支持链接。

### getPlaylistSnapshot(playlistGuid, start?, count?)

签名：`fb.dnd.getPlaylistSnapshot(playlistGuid: string, start?: number, count?: number): Promise<DndGetPlaylistSnapshotResponse>`

返回 GUID、不透明内容版本与连续曲目身份分页。每页最多 256 项，响应不超过 64 KiB，
按返回的 count 推进。增删、替换及相同曲目的重排都会使版本失效；选择、焦点、改名与
列表集合重排不推进内容版本。

### prepareCopy(options)

签名：`fb.dnd.prepareCopy(options: DndPrepareCopyParams): Promise<DndPrepareCopyResponse>`

传入 resolveOperationId、playlistGuid 和 `placement: 'append' | 'insert'`。
insert 必须带 position 与原快照 contentVersion；append 禁止二者。
clearSelection、selectInserted、focusInserted 相互独立，默认 false。聚焦不激活列表、
不播放。空来源跳过备份、插入、选择与焦点。

effect 默认 `'copy'`。`'move'` 只接受由 rows 解析的结果：

- 目标是这些行所在的列表时，一次调用完成重排。position 与 contentVersion 使用读取这些行
  时的坐标与版本。位置不变时直接 completed，不建撤销点。
- 目标是其他列表时，确认插入后才删除源行。删除没有完成时状态为 partial，已插入的行保留，
  sourceFailureCode 说明原因。sourceRemovedCount 为 0 表示源行保留；没有这个字段表示删除
  已经开始但无法确认，源行可能已删。两张列表各有一个撤销点，两步不构成一个事务。

正在播放或已入队的行移到其他列表后，播放与队列照常，但失去列表位置。

准备不写列表内容或撤销历史。票据绑定精确文档，每文档最多两张、进程最多四张，同时只
执行一个 COPY。准备期限取 120 秒与来源原始到期时刻的较早者。内部队列列表不可作为目标。

### prepareNewPlaylistCopy(options)

签名：`fb.dnd.prepareNewPlaylistCopy(options: DndPrepareNewPlaylistCopyParams): Promise<DndPrepareNewPlaylistCopyResponse>`

传入 resolveOperationId 和名称原文 name，准备复制到新列表。名称允许为空串，不含 NUL，
最多 1024 个 UTF-8 字节；需要建议名时先调用 `fb.dnd.suggestPlaylistName(resolveOperationId)`。
选择和焦点选项与 prepareCopy 相同。

```typescript
import { fb } from 'foo-webview-sdk/bridge';

async function prepareNewList(resolveOperationId: string, name: string) {
    const ticket = await fb.dnd.prepareNewPlaylistCopy({
        resolveOperationId, name, selectInserted: true, focusInserted: true,
    });
    if (ticket.success === false) throw new Error(ticket.error);
    return ticket.copyId;
}
```

用返回的 ID 调用 commitCopy，之后共用状态查询、取消和释放方法。准备不创建列表，
提交空来源也不创建。此类票据由 newPlaylistName 表明新建意图，playlistGuid 为空串。
确认创建后 playlistCreated 为 true，actualPlaylistGuid 标明实际列表。创建或插入失败
都不会触发自动删除。一次 undo 可以撤销复制的曲目，不会删除列表本身。

### commitCopy(copyId)

签名：`fb.dnd.commitCopy(copyId: string): Promise<DndCommitCopyResponse>`

首次回执 pending 表示受理；重复调用只读当前状态，不重复写入。宿主在备份前、插入前
分别完整检查来源权限，这些检查不能让原生 SDK 调用变成原子操作。

### getCopyState(copyId)

签名：`fb.dnd.getCopyState(copyId: string): Promise<DndGetCopyStateResponse>`

来源已释放或目标后来消失，仍可查询已保留的结果。completed 表示全部请求动作已确认；
partial 表示已确认创建或插入，但请求动作未全部完成；unknown 表示无法确认创建或插入
结果，禁止自动重试。插入未知时仍会保留已确认的 playlistCreated 和 actualPlaylistGuid。

insertedCount 只在观察确认时提供。selectionApplied、focusApplied 为 true 表示请求动作
已确认完成；false 表示未请求或未确认，不保证绝无副作用。进入备份后，
undoHistoryMayHaveChanged 始终保留为 true，即使之后失败。宿主不自动 undo。
同列表移动报告 movedCount 与移动后首行的 position，不提供 insertedCount。移到其他列表时
另报告源列表一侧：sourceRemovalAttempted 表示已进入源列表的撤销备份，
sourceRemovalReturned 表示删除调用已返回，sourceRemovedCount 只在观察确认时提供：为 0 表示
没有删除任何行；有 sourceFailureCode 而没有 sourceRemovedCount 时，源行可能已删。
终态保留 120 秒，读取不续期。

### cancelCopy(copyId)

签名：`fb.dnd.cancelCopy(copyId: string): Promise<DndCancelCopyResponse>`

创建或备份之前取消保证本票据没有列表和撤销副作用。tooLate=true 后只能停止后续步骤，
不能撤回已进入的原生调用。备份后、插入前取消保留备份事实：已有目标记为 failed；
本票据已创建列表时记为 partial。

### releaseCopy(copyId)

签名：`fb.dnd.releaseCopy(copyId: string): Promise<DndReleaseCopyResponse>`

使用完后释放 prepared 或终态票据；pending、committing 返回 OPERATION_PENDING。
导航会隐藏旧文档票据，并停止向它投递事件。

### onCopyCompleted(handler)

签名：`fb.dnd.onCopyCompleted(handler: (payload: DndCopyCompletedPayload) => void): () => void`

提交前订阅。终态事件至多向原文档投递一次，可能早于回执；错过时用 getCopyState 恢复。
调用返回的函数取消订阅。查询成功只表示读到了结果，不代表 COPY 成功。

## 在窗口之间拖动行

列表行可以在主窗口与 popup 之间拖动，由接住放下的窗口复制或移动。宿主不在页面之间传递行：源页面
在拖动数据里用自己定义的数据类型放入行描述，目标页面在 `drop` 时读出，按处理自己的行那样提交。解析
结果与 COPY 票据归目标文档所有。DUI、CUI 面板不在此列，它们的拖动按 `'external'` 到达，只能 COPY。

```typescript
import { fb } from 'foo-webview-sdk/bridge';

const ROWS = 'application/x-my-theme-rows+json';

// 源页面。contentVersion 取 getPlaylistSnapshot 读这些行时返回的版本。
function startRowDrag(e: DragEvent, playlistGuid: string, contentVersion: string, indices: number[]) {
    e.dataTransfer?.setData(ROWS, JSON.stringify({ playlistGuid, contentVersion, indices }));
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copyMove';
}

// 目标页面。
function onRowDragOver(e: DragEvent) {
    if (!e.dataTransfer?.types.includes(ROWS)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = e.ctrlKey ? 'copy' : 'move';
}

async function onRowDrop(e: DragEvent, playlistGuid: string, contentVersion: string, position: number) {
    const raw = e.dataTransfer?.getData(ROWS);
    if (!raw) return;
    e.preventDefault();
    const effect = e.dataTransfer?.dropEffect;
    if (effect !== 'copy' && effect !== 'move') return;
    const accepted = await fb.dnd.resolveAsync({ rows: JSON.parse(raw) });
    if (accepted.success === false) return; // STALE_TARGET：源行已经变了
    let state = await fb.dnd.getResolveState(accepted.operationId);
    while (state.success && state.status === 'pending') {
        await new Promise(resolve => setTimeout(resolve, 30));
        state = await fb.dnd.getResolveState(accepted.operationId);
    }
    if (state.success === false || state.status !== 'ready') return;
    const ticket = await fb.dnd.prepareCopy({
        resolveOperationId: accepted.operationId, playlistGuid,
        placement: 'insert', position, contentVersion, effect,
    });
    if (ticket.success === false) return;
    await fb.dnd.commitCopy(ticket.copyId);
    // getCopyState 报告终态后，调用 releaseCopy 与 releaseResolved。
}
```

浏览器默认 `dropEffect` 不自动检测修饰键状态（无论是否按下 Ctrl 或 Shift 均显示 `copy`），因此需按上述代码读取按键修饰符并显式设置拖放效果。若页面响应 `link`，宿主虽向源页面回传 `link` 状态，但不执行任何原生操作；`prepareCopy` 仅接受 `copy` 与 `move`。

启用原生接收后，来自其他窗口的列表行拖放操作仍交由页面处理；同时携带拖出文件的行拖放同样保持此逻辑。

源页面在 `dragend` 事件中接收到 `'move'` 仅表示目标窗口接受了移动手势。目标窗口在放下后才提交变更，提交操作仍可能因 `STALE_TARGET` 或 `LOCKED` 失败，或以 `partial` 状态完成。请勿在源页面中主动移除曲目行。同列表移动时监听 `playlist:itemsReordered`，跨列表移动时监听 `playlist:itemsAdded` 和 `playlist:itemsRemoved`。

任何页面或外部进程均可构造行描述。`contentVersion` 用于核对列表内容版本，不能验证发送者身份。版本不匹配时，解析以 `STALE_TARGET` 失败。`source: 'other-window'` 仅标识拖放来源窗口类型，不作为安全授权凭据。

## 工作原理

Windows 把拖入的文件列表交给原生窗口而非页面，浏览器的 `File` 对象不提供真实文件路径。除原生接收接管的手势外，`fb.dnd` 与 HTML5 拖放事件并行，提供这些路径。

宿主把每次拖放记为一个带 id 的**会话**，并在任何 `dnd:*` 监听器运行之前将其
发布到顶层文档的 `window.__fbDndSession`。

## 接受放下

页面按 HTML5 的方式接受放下：在接收放下的元素上，`dragover` 里调
`preventDefault()`。没有处理函数这样做的地方，宿主替页面拒收：光标显示禁止，松手时不派发 `dnd:drop` 事件，浏览器也不会打开拖入的文件。文件选择框仍可接收文件，可编辑区域仍可接收文本。

拖动进入窗口的前 500 毫秒内，在页面响应前光标默认显示复制样式以避免瞬间闪烁为禁止图标；此时间窗内触发的放置操作仍会正常派发。随后光标样式将根据页面的事件响应实时更新。

```javascript
document.getElementById('playlist')?.addEventListener('dragover', (event) => {
    if (fb.dnd.hasFiles()) {
        event.preventDefault(); // 这里接受；其他地方都拒收
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    }
});
```

## 读取路径

三种方式，可靠性递减。

### getPathsAsync(sessionId?)

签名：`fb.dnd.getPathsAsync(sessionId?: string): Promise<DndGetPathsAsyncResponse>`

直接查询宿主。这是可靠选择，也是在 HTML5 `drop` 处理函数中应当使用的方式：它
读取宿主状态而非推送到页面的快照，因此不依赖消息投递顺序。在 `await` 之后调用
也安全，因为它从不访问 `event.dataTransfer`。

路径顺序与 `DataTransfer.files` 一致，页面可按下标配对。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `sessionId` | `string` | 否 | 要查询的会话，取自 `dnd:*` 载荷。省略则查询本窗口当前活动或最近结束的会话 |

返回 `{ sessionId, paths, resolvedPaths, source? }`。下次拖入会覆盖会话。会话结束后保留 60 秒，未收到离开或放下时最多保留 5 分钟。找不到会话时 `sessionId` 为空串，省略 `source`。`paths` 与 `resolvedPaths` 长度恒
相等；会话已过期、未携带文件列表，或 origin 不被信任时两者同为空数组。
`resolvedPaths` 见下文「快捷方式目标」一节。

只读宿主内存。快捷方式目标在拖放抵达时已解析一次，因此反复调用不产生任何
文件系统访问。

```javascript
document.addEventListener('drop', async (event) => {
    event.preventDefault();
    const res = await fb.dnd.getPathsAsync();
    if (res.success === false) throw new Error(res.error);
    const { paths } = res;
    if (paths.length) {
        await fb2k.invoke('playlist.addPaths', { paths });
    }
});
```

### `dnd:drop` 事件

具权威性，因为 drop 载荷携带最终列表——拖动源可能在 `dnd:enter` 之后修改它。
该事件的到达时机相对页面自身的 `drop` 处理函数是独立的，因此应视为通知，而非
处理函数的替代品。

```javascript
fb.on('dnd:drop', (data) => {
    console.log(data.sessionId, data.paths, data.x, data.y);
});
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `sessionId` | `string` | 关联同一次拖放手势的 `dnd:enter`、`dnd:leave` 与 `dnd:drop` |
| `paths` | `string[]` | 绝对文件系统路径，顺序与 `DataTransfer.files` 一致；被扣留时为空数组 |
| `resolvedPaths` | `(string \| null)[]` | 对应下标的快捷方式目标，或 `null`。长度与 `paths` 恒相等，详见「快捷方式目标」一节 |
| `x`、`y` | `number` | 光标位置，客户区物理像素——除以 `devicePixelRatio` 得 CSS 像素 |
| `keyState` | `number` | drop 时刻的 Win32 `MK_*` 修饰键 / 鼠标键掩码 |
| `source` | `'self' \| 'other-window' \| 'external'` | 拖动从哪里来，见「拖动的来源」一节 |

`dnd:enter` 携带 `sessionId`、`paths`、`resolvedPaths`、`hasFiles`、`source` 与同样
的光标字段；`dnd:leave` 仅携带 `sessionId`。

### 拖动的来源

`dnd:enter`、`dnd:drop` 及 `getPathsAsync` 返回的 `source` 区分当前窗口拖出项与外部拖入文件。若页面已通过 HTML5 原生事件处理了内部拖放，可据此忽略宿主派发的重复文件路径：

| 值 | 拖动从哪里开始 |
| --- | --- |
| `'self'` | 本窗口的页面，带不带 drag token 都算 |
| `'other-window'` | 同一个 foobar2000 的另一个窗口：主窗口或 popup |
| `'external'` | 其余地方：资源管理器、别的程序、另一个 foobar2000 进程，或 Default UI / Columns UI 面板 |

宿主为所承载窗口发起的拖放操作附加内部标记，并在进入目标窗口时读取校验。由于外部程序可构造类似标记，`source` 仅用于辅助判定放置逻辑，不可作为安全鉴权边界。

```javascript
fb.on('dnd:drop', ({ source, paths }) => {
    if (source === 'self') return; // 页面自己的 drop 处理函数已经处理了
    void fb.queue.addPaths(paths);
});
```

### getPaths()

签名：`fb.dnd.getPaths(): string[]`

离开或放下后，快照保留 1.5 秒，新会话会覆盖它。以下情况返回空数组：没有快照、拖放未携带
文件列表、origin 不被信任、宿主尚未发布会话——快速拖放可能在发布完成前就抵达
页面的 `drop` 处理函数。该方法建议仅用于乐观 UI 预显，实际业务数据请使用 `getPathsAsync`。

```javascript
const optimistic = fb.dnd.getPaths();
```

### hasFiles()

签名：`fb.dnd.hasFiles(): boolean`

适用于 `dragover`。此时 `dataTransfer.files` 为空，也可用 `dataTransfer.types.includes('Files')` 判断是否拖入文件。它与 `getPaths` 有同样的时序
注意事项；权威值是 `dnd:enter` 载荷中的 `hasFiles` 字段。

```javascript
element.addEventListener('dragover', (event) => {
    if (fb.dnd.hasFiles()) {
        event.preventDefault();
    }
});
```

## 快捷方式目标

拖入快捷方式时，列表里给出的是 `.lnk` 文件本身，foobar2000 无法直接播放该文件。因此上述
每个路径来源均提供对应的解析目标数组：`dnd:enter` / `dnd:drop` 载荷与
`getPathsAsync` 上的 `resolvedPaths`，以及读取快照的 `getResolvedPaths()`。

`paths` **不做任何改写**。其与 `DataTransfer.files` 的下标保持严格一一对应，解析目标与原路径并行提供而非就地替换，由前端业务逻辑按需选用。

### getResolvedPaths()

签名：`fb.dnd.getResolvedPaths(): (string | null)[]`

长度与 `getPaths()` 恒相等。以下任一情况该项为 `null`：

- 该路径不是 `.lnk` 快捷方式
- 快捷方式指向 shell 命名空间对象（如「回收站」）而非文件
- 记录的目标路径过长、无法完整读回。Windows 交出的快捷方式目标以 `MAX_PATH`
  为上限，而被截断的路径会指向**另一个**文件，因此宁可拒绝也不上报
- 宿主读取快捷方式的那个线程上 COM 不可用
- 为保证拖放响应速度，该项的解析被跳过

以上每一种情况都用 `null`，**绝不会是空字符串**，因此判断真值即可区分「已解析」
与「未解析」。

::: warning 解析目标仅表示快捷方式指向的路径，不保证目标文件依然存在
目标失效（断链）的快捷方式不会返回 `null`。无论目标文件是否存在，Windows API 均直接返回 `.lnk` 中记录的静态路径，因此非 `null` 仅表示该项记录了目标路径。

宿主未在此处进行文件存在性校验，以避免在拖放源线程阻塞等待期间进行高延迟的文件系统探测。页面应在消费路径时处理文件不存在的情况，例如调用 `playlist.addPaths` 时根据返回的 `addedCount` 与 `invalidCount` 确认实际导入数量。
:::

```javascript
const paths = fb.dnd.getPaths();
const targets = fb.dnd.getResolvedPaths();

// 快捷方式播放其目标，其他条目播放自身
const playable = paths.map((path, i) => targets[i] ?? path);
await fb2k.invoke('playlist.addPaths', { paths: playable });
```

同步读取快照，因此与 `getPaths()` 有同样的时序注意事项。可靠等价物是
`getPathsAsync()` 的 `resolvedPaths` 字段。

只解析 `.lnk`。`.url` 网络快捷方式、`.library-ms` 库定义、虚拟搜索结果一律报
`null`。

::: tip 为什么解析会被跳过
宿主在自己的 UI 线程上读取快捷方式目标，而此时拖动源应用正在等待拖放被接受——
在那里阻塞会冻结整个系统的拖放。指向不可达网络共享的快捷方式可能在 Windows
内部阻塞数秒，且无法中断。因此宿主对整次拖放设定时间预算，超出后剩余项直接报
`null`，而不是让用户干等。普通文件不消耗这份预算。
:::

## 能力查询

### getCapabilities()

签名：`fb.dnd.getCapabilities(): Promise<DndGetCapabilitiesResponse>`

本窗口的拖放集成当前能提供什么。它在窗口生命周期内并非恒定：导航到不同 origin
会收回路径访问权，同时保留 HTML5 拖放事件。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `html5` | `boolean` | 页面仍能收到标准 HTML5 拖放事件 |
| `paths` | `boolean` | 可取到真实文件系统路径 |
| `hosting` | `'visual' \| 'standard'` | 窗口承载 WebView 的方式 |
| `pathsUnavailableReason` | `string` | 仅当 `paths` 为 `false` 时出现 |
| `dragOut` | `boolean` | 可通过 [`prepareDrag`](#preparedrag-paths) 把文件拖出 |
| `dragOutUnavailableReason` | `string` | 仅当 `dragOut` 为 `false` 时出现 |

```javascript
const caps = await fb.dnd.getCapabilities();
if (caps.success === false) throw new Error(caps.error);
if (!caps.paths) {
    console.warn('paths unavailable:', caps.pathsUnavailableReason);
}
```

`pathsUnavailableReason` 取值为 `origin-untrusted`、`inner-target-not-found`、
`forward-unavailable`、`chain-failed`、`register-failed` 之一。

`dragOutUnavailableReason` 取值为 `not-visual-hosting`（DUI / CUI 面板，拖动源由
Chromium 持有）、`runtime-too-old`（WebView2 运行时早于本功能依赖的拖放开始事件，
需要 Edge 144 或更新）、`register-failed` 之一。`paths` 与 `dragOut` 相互独立，
用哪个就查哪个。

订阅 `dnd:capabilitiesChanged` 以响应变化。其载荷携带同样的 `html5`、`paths`、
`hosting`、`pathsUnavailableReason`、`dragOut` 与 `dragOutUnavailableReason` 字段。

```javascript
fb.on('dnd:capabilitiesChanged', (caps) => {
    dropZoneEl.hidden = !caps.paths;
});
```

## 路径在哪些宿主可用

| 宿主 | HTML5 拖放事件 | 真实路径 |
| --- | --- | --- |
| 主窗口、弹出窗口（`hosting: 'visual'`） | 可用 | 可用 |
| DUI / CUI 面板（`hosting: 'standard'`） | 可用 | 不可用——报 `inner-target-not-found` |

面板的 WebView 在独立进程中持有自己的 drop target，宿主无法接管。请在展示依赖
路径的 UI 之前调用 `getCapabilities()`，不要根据窗口类型推断结果。

只有内置虚拟来源和当前开发服务器来源有资格读取真实路径。其他可调用桥接接口的页面会收到空路径数组。不受信任的页面调用桥接接口时，Promise 以 `ORIGIN_DENIED` 拒绝。此时 HTML5 拖放事件仍然工作，因此在
`paths` 为 `false` 时隐藏全部拖放提示的页面会损失可用功能——应对两个标志分别
判断。

### iframe

路径只发布给顶层文档。在 `<iframe>` 内，`window.__fbDndSession` 恒为 `null`，
`getPaths()` / `getResolvedPaths()` 返回空数组而**不抛错**。被嵌入的页面若需要
路径，须由主 frame 经 `postMessage` 转交——这把「是否共享路径」的决定权放在了
它该在的地方。

## 拖出文件

反向拖放：允许用户将页面内的可拖拽元素直接拖出至资源管理器或其他外部应用程序，并在放置时提供真实物理文件。页面在拖放过程中不直接暴露或传递文件系统路径，而是预先申请一次性安全凭证（token）；拖放开始时将 token 写入拖放数据，宿主据此关联并注入已通过校验的文件列表，然后自行执行拖拽。拖拽结束时，结果由 [`dnd:dragCompleted`](#ondragcompleted-handler) 与元素 `dragend` 的 `dropEffect` 报告。

提供这个手势之前，先查 [`getCapabilities()`](#getcapabilities) 的 `dragOut`。

### prepareDrag(paths)

签名：`fb.dnd.prepareDrag(paths: string[]): Promise<DndPrepareDragResponse>`

校验路径，返回供本窗口下一次拖出使用的 token。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `paths` | `string[]` | 是 | 要拖出的位置，至少一条。接受原生路径、`file://` URL、`file-relative://` URL（便携模式下同卷相对路径，由 foobar2000 解析）、`archive://` 与 `unpack://` 虚拟路径，以及 `路径\|subsong:N` 形式（后缀将被剥除并拖出容器文件）；支持传入曲目对象的 `path` 或 `absolutePath` 属性 |

返回 `{ success: true, token }`。token 是不透明的，唯一用途是交给
[`applyDragToken`](#applydragtoken-datatransfer-token)。

::: warning 在拖放开始之前调用，不要在 `dragstart` 里调用
拖放数据载荷仅在 `dragstart` 事件处理函数的同步执行阶段允许写入。在 `dragstart` 中执行 `await` 会导致后续 `setData` 无法写入数据，导致拖放操作丢失文件附件。建议在 `pointerdown`（或 `mousedown`）阶段提前请求并缓存 token，并在 `dragstart` 中同步注入。若在 token 响应返回前即触发拖拽，未持有 token 的操作将回退为普通网页拖放。
:::

token 规则：

- 存活 **30 秒**
- 被第一次使用它的拖放**消费**
- 绑定请求它的**窗口**
- 同一窗口下一次 `prepareDrag` 成功后，旧 token **失效**，即使尚未过期；只有最近一枚有效

违反任一规则的 token 在拖放开始时被拒绝，`dnd:dragEnded` 报 `PERMISSION_DENIED`，
拖放本身作为不带文件的普通网页拖放继续进行。

::: tip 落到目标的永远是物理文件
CUE 表或多曲目音频容器中的单首曲目将导出其宿主容器文件；`archive://` 与 `unpack://` 虚拟路径导出对应的压缩包物理文件。因此多个虚拟子项可能合并为同一物理文件，且容器内的分轨定位信息不会随外部文件传递。
:::

路径先归一化为原生路径，再按与 `queue.addPaths` 相同的方式校验。处理函数返回的
错误信封会使 Promise resolve 而非 reject，应判断 `success`；通信失败仍可能 reject。

::: warning 不检查文件是否存在
路径校验不保证文件存在。已删除或改名的文件仍可能换到 token，但目标接受放置并
不证明文件已复制。列表可能过期时，请在调用前检查文件，或在 `dragend` 之外核对
实际复制结果。
:::

| `code` | 含义 |
| --- | --- |
| `NOT_FOUND` | 调用窗口没有拖放注册 |
| `ORIGIN_DENIED` | 文档 origin 不受信任，不允许拖出文件。此判定先于任何路径检查 |
| `NOT_SUPPORTED` | 本窗口 `dragOut` 为 `false` |
| `INVALID_PARAMS` | `paths` 缺失、为空，或元素不全是字符串 |
| `INVALID_PATH` | 指定项未对应本地物理文件（如网络流媒体或 `cdda://` 音轨）；`paths[i]` 对应输入数组中的索引 |
| `PERMISSION_DENIED` | 指定项未通过路径安全策略校验；`paths[i]` 对应规范化与去重后路径列表中的索引 |
| `OPERATION_FAILED` | 无法创建 token |

错误信息不含路径本体。

### applyDragToken(dataTransfer, token)

签名：`fb.dnd.applyDragToken(dataTransfer: DataTransfer, token: string): void`

把 token 写进 `dragstart` 事件，让宿主挂上文件。必须在 `dragstart` 处理函数内
**同步**调用。它做两件事，两件都不可少：

1. 将 `text/plain` 设置为 token 载荷（`fb2k-dnd-token/1:` 后接 token），覆盖页面此前设置的内容，宿主据此标识当前拖放操作关联外部文件
2. 把 `effectAllowed` 设为 `'copy'`

::: danger `effectAllowed` 必须恰为 `'copy'`
附加文件列表后，放置操作由目标程序直接执行。当源文件与目标目录位于同一磁盘分区时，Windows 资源管理器默认执行移动操作。为避免源文件被外部程序直接移除，宿主强制要求拖放操作仅允许复制：若 `effectAllowed` 包含比 copy 更宽的权限，宿主将拒绝附加文件列表（触发 `dnd:dragEnded` 并报告 `INVALID_PARAMS`），拖放操作回退为常规网页拖放。未显式设置 `effectAllowed` 相当于声明 `copy | move | link`，同样会导致文件附加失败。在调用 `applyDragToken` 后请勿修改 `effectAllowed`。
:::

拖出期间 `text/plain` 槽位不能再放页面文本。宿主在拖放离开之前把它置空，因此以
文本编辑器为放置目标时收到的是空串，而不是 token。

宿主接受 token 后，带着页面的拖影与数据自行执行拖拽。随后的 `dragend` 在
`dropEffect` 中报告结果：目标接收了文件为 `'copy'`，否则为 `'none'`。
[`onDragCompleted`](#ondragcompleted-handler) 收到同样的结果。该事件晚于 `dragend`
到达时，该次 `dragend` 报告 `'none'`，结果以事件为准。

```javascript
let token = null;

trackEl.addEventListener('pointerdown', async () => {
    token = null;
    const r = await fb.dnd.prepareDrag([trackPath]);
    if (r.success) token = r.token;
});

trackEl.addEventListener('dragstart', (e) => {
    if (token) fb.dnd.applyDragToken(e.dataTransfer, token);
    // 还没有 token：按页面自己设置的内容普通拖放
});

trackEl.addEventListener('dragend', (e) => {
    // 'copy'——目标接收了文件；'none'——取消或被拒
    console.log(e.dataTransfer.dropEffect);
});
```

### onDragEnded(handler)

签名：`fb.dnd.onDragEnded(handler: (payload: DndDragEndedPayload) => void): () => void`

订阅 `dnd:dragEnded`。宿主在拖放开始时拒绝挂上文件，就会发送该事件。返回取消订阅函数。

拖放本身不会因此取消，而是作为不带文件的普通网页拖放继续进行，页面内的放下照常有效。
只有 token 文本无法清除的极少数情况才会取消。宿主接受的拖出不触发该事件，结束时由
[`onDragCompleted`](#ondragcompleted-handler) 报告结果。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `result` | `'failed'` | 恒为 `'failed'` |
| `code` | `string` | `PERMISSION_DENIED`（token 未知、过期、已消费、被顶掉或来自其他窗口）、`INVALID_PARAMS`（`effectAllowed` 不是 `'copy'`）、`OPERATION_FAILED`（文件列表挂不上去） |
| `error` | `string` | 可读原因，不含路径 |

有效 token 在检查 `effectAllowed` 和附加文件列表之前就已消费。因此收到 `INVALID_PARAMS` 或 `OPERATION_FAILED` 后，重试前也必须申请新 token。

```javascript
const off = fb.dnd.onDragEnded(({ code, error }) => {
    token = null; // 下次重新申请
    console.warn('drag-out refused:', code, error);
});
```

### onDragCompleted(handler)

签名：`fb.dnd.onDragCompleted(handler: (payload: DndDragCompletedPayload) => void): () => void`

订阅 `dnd:dragCompleted`。宿主接受 token 的拖出结束时发送该事件。返回取消订阅函数。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `result` | `'copy' \| 'none'` | 目标接收了文件为 `'copy'`；拖拽被取消或没有目标接受为 `'none'` |

2.4.0 之前的宿主不发送该事件，结果从元素的 `dragend` 读取。元素的 `dragend` 在拖拽结束时触发，清理逻辑可以继续放在那里。

### 拖出期间会发生什么

- 携带有效 token 的拖放若被宿主接管则附加物理文件；若未成功附加，则降级为不含外部文件的常规网页拖放，页面内部放置逻辑仍可正常响应。拖出到资源管理器既不会生成文件，也不会泄露 token 原始文本。若 token 无法清除，该次拖放将被取消。
- 未携带 token 的常规拖放（文本、图片、超链接）不受此机制影响，不会触发 `dnd:dragEnded` 与 `dnd:dragCompleted`。
- 拖放过程中，宿主窗口同步等待放置目标响应，与普通网页拖拽相同。目标程序响应延迟会导致交互等待，页面无法缩短该系统调用耗时。
- 在 `<iframe>` 中调用 `prepareDrag()` 时，Promise 以 `NOT_SUPPORTED` 拒绝。请在顶层页面申请 token。触摸发起的拖动会在页面的 `dragstart` 处理函数运行前被宿主取消。

## 不支持的能力

### startDrag(type?)

签名：`fb.dnd.startDrag(type?: string): Promise<DndStartDragResponse>`

本方法不启动拖放，传入参数会被忽略。宿主处理函数返回
`{ success: false, code: 'NOT_SUPPORTED' }`，使 Promise **resolve** 而非 reject。
应判断 `success`；通信失败仍可能 reject。请改用
[`prepareDrag`](#preparedrag-paths) 与
[`applyDragToken`](#applydragtoken-datatransfer-token)。

```javascript
const r = await fb.dnd.startDrag('files');
if (r.success === false) console.log(r.code); // 'NOT_SUPPORTED'
```

## 解析路径或 handle

使用 `resolveAsync({ paths })` 展开明确提供的路径，用
`resolveAsync({ handles })` 加载元信息并保留 handle 的顺序、重复项和 subsong，或用
`resolveAsync({ rows })` 原样取用列表行，供之后的 MOVE 使用。三种输入必须且只能提供一种，
路径与 handle 允许空数组。`noFilter` 只适用于 paths。rows 需要 playlistGuid、
`getPlaylistSnapshot` 返回的 contentVersion 和 1 到 2048 个递增的 indices；版本已变时
返回 `STALE_TARGET`。
字符串 handle 只拆末尾的 `|subsong:N`，`#` 始终属于路径。
对象 handle 使用 `{ path, subsong }`，path 不再带后缀。

这些方法不改动播放列表、队列或文件标签。原生处理可能读盘、更新元信息缓存并显示进度框，
也可能保留无法读取或缺失的文件，返回 `metadataAvailable: false` 的 handle。
这个字段描述缓存是否可用，不保证文件可播放。

先订阅，再调用。终态事件可能先于受理回执到达，拿到 ID 后查询即可恢复当前状态。
下面用事件提示进度，用状态查询控制流程：

```typescript
import { fb } from 'foo-webview-sdk/bridge';

const off = fb.dnd.onResolveCompleted(event => {
    console.log(event.operationId, event.status);
});
let operationId: string | undefined;
try {
    const accepted = await fb.dnd.resolveAsync({ handles: [] });
    if (accepted.success === false) throw new Error(accepted.error);
    operationId = accepted.operationId;

    let state = await fb.dnd.getResolveState(operationId);
    while (state.success && state.status === 'pending') {
        await new Promise(resolve => setTimeout(resolve, 250));
        state = await fb.dnd.getResolveState(operationId);
    }
    if (state.success === false) throw new Error(state.error);
    if (state.status === 'ready') {
        const page = await fb.dnd.getResolvedItems(operationId, 0, 100);
        if (page.success === false) throw new Error(page.error);
        console.log(page.items);
        // 下一页从 page.start + page.count 开始，直到到达 page.total
        const suggestion = await fb.dnd.suggestPlaylistName(operationId);
        if (suggestion.success && suggestion.available) console.log(suggestion.name);
    }
} finally {
    off();
    if (operationId) {
        await fb.dnd.cancelResolve(operationId);
        await fb.dnd.releaseResolved(operationId);
    }
}
```

取消会放弃该 operationId 对应的结果，不撤销已经读出的 handle，也不承诺停止原生工作。
pending 操作不能释放；原生回调及结果校验结束前，`releaseResolved` 返回
`OPERATION_PENDING`。清理时若仍在处理，须在终态后重试释放。
ready 结果的取消或释放不再触发完成事件。

ID 绑定发起请求时的精确窗口与文档。导航、host 重建或关闭页面后，旧 ID 失效。
未知、过期、已释放及其他文档的 ID 均返回 `NOT_FOUND`。
不受信任的来源在路径解析前返回 `ORIGIN_DENIED`。
公开结果都要通过当前 MediaRead 检查；该检查不能约束原生目录、列表文件、CUE 和压缩包
展开过程中的每一次嵌套读取，不能将它当作文件沙箱。

| 限制 | 数值 |
| --- | --- |
| `paths` 或 `handles` 输入 | 最多 256 项，每条路径规范化前后各不超过 4096 UTF-8 字节，合计 64 KiB。`rows` 最多接受 2048 个行号 |
| 原生工作与结果校验 | 整个进程一次一项；取消后仍须等实际完成才释放占用 |
| ready 结果 | 2048 个 handle，身份字段的紧凑 JSON 不超过 1 MiB |
| 公开登记 | 每文档 2 个，进程 4 个，包括 pending 与终态 |
| 保留结果及 pending 预留 | 4096 个 handle、2 MiB；受理时预留一份最大结果 |
| 分页 | 请求 1–256 项，成功响应紧凑 JSON 不超过 64 KiB |
| 终态保留 | 首次进入终态起 120 秒；读取和取消不续期 |

分页只返回连续前缀，`count` 是实际返回数量，下一页从 `start + count` 开始。
起点等于或超过 `total` 时返回空页。单项无法装入一页时，整份结果以
`RESOURCE_LIMIT` 失效。SDK 在回调前可能已展开更多项目，这些保留限额不代表
原生展开期间的峰值内存上限。

`getResolveState` 分别提供逻辑状态和 `nativePending`。
派工抛异常时仍返回受理 ID，并记录 `OPERATION_FAILED`。
不能确认派工是否开始时，即使释放 failed 的公开登记，内部占用仍保留到真实回调到达。
回调始终不到时，本能力会持续返回 `BUSY`，直到宿主重启。

方法为 `resolveAsync`、`getResolveState`、`getResolvedItems`、
`cancelResolve`、`releaseResolved`、`suggestPlaylistName`；
通过 `onResolveCompleted` 订阅 `dnd:resolveCompleted`。
参数和返回字段见 [Bridge 契约](../api/dnd.md#独立解析)。
