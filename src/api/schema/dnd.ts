import type { Int } from './common.js';

interface DndHoverCounts {
  /** Files recognized by an installed input's path predicate, not successful decodes. @zh 由已装输入组件按路径识别的文件，不代表可成功解码 */
  mediaCandidates: Int;
  /** Files matching an installed playlist loader's declared extension. @zh 匹配已装播放列表加载器所声明扩展名的文件 */
  playlists: Int;
  /** Files matching extensions declared by installed archive readers. @zh 匹配已装压缩包读取器所声明扩展名的文件 */
  archives: Int;
  /** Files matching the SDK picture-picker mask, not successful image decodes. @zh 匹配 SDK 图片选择掩码的文件，不代表图片解码成功 */
  imageCandidates: Int;
  /** Directories identified from attributes without expansion. @zh 依据属性确认的目录，不展开目录内容 */
  directories: Int;
  /** Entries whose type could not be classified without content access. @zh 未经访问内容无法确认分类的条目 */
  unknown: Int;
}
interface DndHoverSummary {
  /** Actual Enter session belonging to this document. @zh 属于当前文档的真实 Enter 会话 */
  sessionId: string;
  /** Query again while pending; unavailable does not mean an empty payload. @zh 处于 pending 时可再次查询；unavailable 不代表载荷为空 */
  state: 'pending' | 'ready' | 'unavailable';
  /** Counts describe only the CF_HDROP snapshot captured at Enter. @zh 计数仅描述 Enter 时捕获的 CF_HDROP 快照 */
  basis: 'enter-file-list';
  /** User filtering and successful decoding are not established by this query. @zh 本查询不验证用户过滤设置，也不保证解码成功 */
  addability: 'unknown';
  /** File-list entries, not expanded track count; omitted when the count is unknown. @zh 文件列表项数（非展开后的曲目数）；数量未知时省略 */
  total?: Int;
  /** Mutually exclusive categories whose sum equals total; present only when ready. @zh 互斥类别计数，各类别合计等于 total；仅在 ready 时提供 */
  counts?: DndHoverCounts;
  /** Why classification was unavailable, without disclosing paths. @zh 分类不可用的原因（不包含路径信息） */
  reason?: 'no-file-list' | 'input-limit' | 'classification-failed';
}

interface DndReceiveRect {
  /** Inclusive CSS-pixel left edge. @zh 包含边界的 CSS 像素左边缘 */
  left: number;
  /** Inclusive CSS-pixel top edge. @zh 包含边界的 CSS 像素上边缘 */
  top: number;
  /** Exclusive CSS-pixel right edge. @zh 不包含边界的 CSS 像素右边缘 */
  right: number;
  /** Exclusive CSS-pixel bottom edge. @zh 不包含边界的 CSS 像素下边缘 */
  bottom: number;
}
interface DndReceiveViewport {
  /** Window innerWidth in CSS pixels. @zh window.innerWidth（单位为 CSS 像素） */
  width: number;
  /** Window innerHeight in CSS pixels. @zh window.innerHeight（单位为 CSS 像素） */
  height: number;
  /** Window devicePixelRatio at measurement. @zh 测量时的 window.devicePixelRatio */
  devicePixelRatio: number;
  /** visualViewport.scale; must equal 1. @zh visualViewport.scale（取值须为 1） */
  scale: number;
  /** visualViewport.offsetLeft; must equal 0. @zh visualViewport.offsetLeft（取值须为 0） */
  offsetX: number;
  /** visualViewport.offsetTop; must equal 0. @zh visualViewport.offsetTop（取值须为 0） */
  offsetY: number;
  /** Window scrollX; must equal 0. @zh window.scrollX（取值须为 0） */
  scrollX: number;
  /** Window scrollY; must equal 0. @zh window.scrollY（取值须为 0） */
  scrollY: number;
}
interface DndReceiveRegionParams {
  /** Opaque session from this document's receive state. @zh 当前文档接收状态中的不透明会话标识 sessionId */
  sessionId: string;
  /** Current host-issued query, valid for 250 ms from issue. @zh 宿主当前查询 requestId（自发起时起 250 毫秒内有效） */
  requestId: string;
  /** Retire the previous layout before changing the region.
   * @zh 改变区域前须先撤销旧布局
   * @minimum 1
   * @maximum 9007199254740991
   */
  layoutVersion: Int;
  /** Page-defined target identity, at most 128 UTF-8 bytes. @zh 页面定义的目标标识 targetId（最多 128 个 UTF-8 字节） */
  targetId: string;
  /** Entire receiving rectangle, without holes or occlusion. @zh 完整接收矩形区域（不得有空洞或遮挡） */
  rect: DndReceiveRect;
  /** Viewport measured with the rectangle. @zh 与矩形同时测量的视口信息 */
  viewport: DndReceiveViewport;
}
interface DndRevokeReceiveRegionParams {
  /** Session whose layout is being retired. @zh 待撤销退休布局所属的会话标识 */
  sessionId: string;
  /** Retire this layout and all earlier versions; await the reply before changing DOM.
   * @zh 退休撤销此布局及更早版本；改变 DOM 结构前须等待回包
   * @minimum 1
   * @maximum 9007199254740991
   */
  layoutVersion: Int;
}
interface DndReceiveState {
  /** Whether subsequent Enter callbacks use native reception. @zh 后续 Enter 拖入是否使用原生接收机制 */
  enabled: boolean;
  /** Accepted means owned input was queued, not that parsing or COPY completed. @zh accepted 状态表示自有输入已排队，不代表解析或 COPY 完成 */
  status: 'idle' | 'hovering' | 'accepted' | 'rejected' | 'ended';
  /** Format check only; does not guarantee readable media. @zh 仅表示格式检查结果，不保证底层媒体可正常读取 */
  supported: boolean;
  /** SDK format classification, not source authorization. @zh SDK 格式分类结果，不代表来源权限已获授权 */
  nativeSource: boolean;
  /** Highest retired layout version. @zh 已退休的最大布局版本号 */
  retiredThrough: Int;
  /** Latest gesture in this document. @zh 当前文档最近一次手势会话标识 */
  sessionId?: string;
  /** Query to answer; absent when no query is pending. @zh 待答复的查询标识 requestId；无待答复查询时省略 */
  requestId?: string;
  /** Remaining query lifetime; reads do not extend it. @zh 查询剩余有效期（单位毫秒；读取操作不会延长有效期） */
  requestExpiresInMs?: Int;
  /** Last authorized layout; its grant may have expired. @zh 最近授权的布局版本号（对应授权许可可能已过期） */
  layoutVersion?: Int;
  /** Last authorized page target. @zh 最近授权的页面目标标识 targetId */
  targetId?: string;
  /** Use existing resolve methods to query this document-owned operation. @zh 使用现有解析方法查询此文档所属的操作标识 operationId */
  operationId?: string;
  /** Reason for rejection when known. @zh 拒绝原因代码 failureCode（已知时提供） */
  failureCode?: string;
}

interface DndPlaylistSnapshotParams {
  /** Existing playlist GUID. @zh 已有播放列表 GUID */
  playlistGuid: string;
  /** Zero-based page start. @zh 零基分页起点
   * @minimum 0
   * @maximum 9007199254740991
   * @default 0
   */
  start?: Int;
  /** Maximum page size. @zh 单页返回数量上限
   * @minimum 1
   * @maximum 256
   * @default 100
   */
  count?: Int;
}
interface DndPlaylistItem {
  /** Zero-based playlist position. @zh 播放列表内的零基位置序号 */
  index: Int;
  /** Public handle including the subsong suffix when needed. @zh 公开曲目句柄 handle（必要时包含 subsong 后缀） */
  handle: string;
  /** Canonical media location. @zh 规范化的媒体位置路径 */
  path: string;
  /** Decoder-assigned subsong identifier. @zh 解码器分配的子音轨标识 subsong */
  subsong: Int;
}
interface DndPlaylistSnapshot {
  /** Confirmed playlist GUID. @zh 已确认的播放列表 GUID */
  playlistGuid: string;
  /** Opaque content version; selection and focus do not advance it. @zh 不透明内容版本号 contentVersion（更新选择或焦点不会推进版本） */
  contentVersion: string;
  /** Requested start, unchanged. @zh 原样回显请求的分页起点 start */
  start: Int;
  /** Actual continuous item count, limited by a 64 KiB response budget. @zh 实际返回的连续条目数量（受 64 KiB 响应预算限制） */
  count: Int;
  /** Total playlist item count. @zh 播放列表内的总项目数 total */
  total: Int;
  /** Continuous page; MediaRead rejection fails the whole page. @zh 连续分页条目列表（若 MediaRead 被拒绝则整页读取失败） */
  items: DndPlaylistItem[];
}
interface DndPrepareCopyParams {
  /** Ready operation belonging to this exact document. @zh 属于当前精确文档处于 ready 状态的解析操作标识 */
  resolveOperationId: string;
  /** Existing target playlist GUID. @zh 已有目标播放列表 GUID */
  playlistGuid: string;
  /** Append at the current end, or insert using the original snapshot. @zh 放置模式：追加到当前末尾（append）或依据原快照版本精确插入（insert） */
  placement: 'append' | 'insert';
  /** Required for insert, forbidden for append. @zh insert 模式必填，append 模式禁止传入
   * @minimum 0
   * @maximum 9007199254740991
   */
  position?: Int;
  /** Original snapshot version; required for insert, forbidden for append. @zh 原快照版本号 contentVersion（insert 模式必填，append 模式禁止传入） */
  contentVersion?: string;
  /**
   * copy inserts the tracks. move needs a rows result: within its source playlist it reorders
   * once; elsewhere it removes the source rows after the insertion is confirmed. Rows moved to
   * another playlist while playing or queued keep playing and stay queued, without a playlist position.
   * @zh 拖放效果：copy 仅复制插入曲目；move 仅接受 rows 结果（若目标为源列表则就地重排，否则在插入确认后删除源行；若移动正在播放或已入队的行，播放与队列照常继续，但脱离原列表索引）
   * @default "copy"
   */
  effect?: 'copy' | 'move';
  /** Clear previous selection after confirmed insertion. @zh 确认插入完成后清除列表先前选区
   * @default false
   */
  clearSelection?: boolean;
  /** Select the inserted rows after confirmed insertion. @zh 确认插入完成后选中新插入的行
   * @default false
   */
  selectInserted?: boolean;
  /** Focus the first inserted row without activating or playing it. @zh 聚焦首条插入行（不激活播放列表或触发播放）
   * @default false
   */
  focusInserted?: boolean;
}
interface DndPrepareNewPlaylistCopyParams {
  /** Ready operation belonging to this exact document. @zh 属于当前精确文档处于 ready 状态的解析操作标识 */
  resolveOperationId: string;
  /** Exact playlist name, including an explicit empty string; at most 1024 UTF-8 bytes, without NUL. Use suggestPlaylistName for a suggestion. @zh 新建播放列表名称（允许显式空串；最多 1024 个 UTF-8 字节，不可含 NUL；可通过 suggestPlaylistName 查询建议名称） */
  name: string;
  /** Clear selection after confirmed insertion. @zh 确认插入完成后清除列表原有选区
   * @default false
   */
  clearSelection?: boolean;
  /** Select the inserted rows after confirmed insertion. @zh 确认插入完成后选中新插入行
   * @default false
   */
  selectInserted?: boolean;
  /** Focus the first inserted row without activating or playing it. @zh 聚焦首条新插入行（不激活播放列表或触发播放）
   * @default false
   */
  focusInserted?: boolean;
}
interface DndPrepareNewPlaylistCopyResult {
  /** Opaque COPY ticket accepted by commitCopy and the other COPY methods. @zh 供 commitCopy 及其他 COPY 相关方法使用的不透明票据 copyId */
  copyId: string;
  /** Prepared without creating a playlist. @zh 票据已准备就绪（尚未实际创建播放列表） */
  status: 'prepared';
  /** Requested source count; zero will not create a playlist. @zh 请求的来源项目数量（数量为 0 时不创建列表） */
  count: Int;
  /** Exact requested playlist name. @zh 请求创建的播放列表原始名称 */
  name: string;
  /** Remaining lifetime in milliseconds; reads do not extend it. @zh 票据剩余有效时间（单位毫秒；读取查询操作不会续期） */
  expiresInMs: Int;
}
interface DndCopyIdParams {
  /** Opaque ticket owned by this exact document. @zh 当前精确文档持有的不透明票据 copyId */
  copyId: string;
}
type DndCopyStatus = 'prepared' | 'pending' | 'committing' | 'completed' | 'partial' | 'cancelled' | 'failed' | 'unknown';
interface DndPrepareCopyResult {
  /** Opaque COPY ticket. @zh 不透明 COPY 票据 copyId */
  copyId: string;
  /** Prepared without playlist writes. @zh 票据已准备就绪（尚未实际写入播放列表） */
  status: 'prepared';
  /** Requested source count. @zh 请求的来源项目数量 count */
  count: Int;
  /** Target playlist GUID. @zh 目标播放列表 GUID */
  playlistGuid: string;
  /** Remaining lifetime in milliseconds; reads do not extend it. @zh 票据剩余有效时间（单位毫秒；读取查询操作不会续期） */
  expiresInMs: Int;
}
interface DndCommitCopyResult {
  /** Opaque COPY ticket. @zh 不透明 COPY 票据 copyId */
  copyId: string;
  /** Current state; pending is acceptance, not completion. @zh 操作当前状态（pending 表示请求已受理，不代表执行已完成） */
  status: DndCopyStatus;
}
interface DndCancelCopyResult {
  /** Recorded cancellation request; terminal calls leave it unchanged. @zh 是否已记录取消请求（进入终态后的调用不会修改该标记） */
  cancellationRequested: boolean;
  /** Creation or backup was already entered; zero-side-effect cancellation is no longer guaranteed. @zh 已进入底层创建或备份阶段，取消操作无法保证无副作用 */
  tooLate: boolean;
  /** Actual current state. @zh 操作实际当前状态 */
  status: DndCopyStatus;
}
interface DndCopyState {
  /** Opaque COPY ticket. @zh 不透明 COPY 票据 copyId */
  copyId: string;
  /** Recorded state; unknown must never be automatically retried. @zh 已记录的状态（状态为 unknown 时严禁自动重试） */
  status: DndCopyStatus;
  /** Whether cancellation was requested. @zh 是否已请求取消操作 */
  cancellationRequested: boolean;
  /** Requested source count, not proof of inserted count. @zh 请求的来源项目数量（不代表实际成功插入的数量） */
  count: Int;
  /** Requested target GUID; empty for a new-playlist ticket. @zh 请求的目标播放列表 GUID（新建列表票据时固定为空字符串） */
  playlistGuid: string;
  /** Entered the native undo backup call. @zh 是否已进入原生撤销备份调用流程 */
  backupAttempted: boolean;
  /** Backup returned normally, without proving undo history is reversible. @zh 备份调用是否正常返回（正常返回不保证撤销历史完全可逆） */
  backupReturned: boolean;
  /** Undo history may have changed, even if insertion failed. @zh 撤销历史是否可能已发生改变（即使插入失败亦可能改变） */
  undoHistoryMayHaveChanged: boolean;
  /** Requested selection combination was confirmed; false is not proof of no effect. @zh 所请求的选择状态是否已确认应用（false 不保证无其他附带影响） */
  selectionApplied: boolean;
  /** Requested focus was confirmed; false is not proof of no effect. @zh 所请求的焦点状态是否已确认应用（false 不保证无其他附带影响） */
  focusApplied: boolean;
  /** Confirmed target, omitted when unknown. @zh 已确认的目标播放列表 GUID（目标未知时省略） */
  actualPlaylistGuid?: string;
  /** Observed inserted count, never inferred from the requested count. @zh 实际观察并确认插入的曲目数量（严禁按请求数量推断） */
  insertedCount?: Int;
  /** Confirmed zero-based insertion position; absent for empty sources. @zh 已确认的零基插入位置序号（来源为空时省略） */
  position?: Int;
  /** Failure code when known. @zh 失败原因错误码 failureCode（已知时提供） */
  failureCode?: string;
  /** Exact requested name, present only for a new-playlist ticket. @zh 请求的播放列表名称原文（仅新建列表票据提供） */
  newPlaylistName?: string;
  /** Entered the native playlist creation call. @zh 是否已进入原生播放列表创建调用流程 */
  creationAttempted: boolean;
  /** Creation returned normally; later verification can still fail. @zh 创建调用是否正常返回（正常返回后后续核验仍可能失败） */
  creationReturned: boolean;
  /** Creation and its GUID were confirmed; false does not rule out an unknown creation effect. @zh 是否已确认成功创建并取得 GUID（false 不排除残留未知的创建副作用） */
  playlistCreated: boolean;
  /** Requested effect. @zh 请求执行的拖放效果 effect */
  effect: 'copy' | 'move';
  /** Rows a same-playlist MOVE was observed to move; insertedCount stays absent. @zh 同列表 MOVE 操作观察确认移动的行数（此时不提供 insertedCount） */
  movedCount?: Int;
  /** Entered the source playlist's undo backup; its undo history may have changed. @zh 是否已进入源列表的撤销备份调用（源列表撤销历史可能已发生变化） */
  sourceRemovalAttempted: boolean;
  /** The source row removal call returned. @zh 源列表行删除调用是否已返回 */
  sourceRemovalReturned: boolean;
  /**
   * Source rows confirmed removed; 0 when none were. Absent with sourceFailureCode when the removal
   * call was entered but its effect could not be confirmed, so rows may have been removed.
   * @zh 确认删除的源列表行数（确认未删除时为 0；若存在 sourceFailureCode 且缺省本字段，表示删除调用已进入但结果未确认，源行可能已被删除）
   */
  sourceRemovedCount?: Int;
  /**
   * Why source removal did not complete after a confirmed insertion; the status is then partial.
   * sourceRemovedCount tells whether the rows were kept.
   * @zh 插入确认后源删除未完成的原因代码（此时操作状态为 partial；源行是否保留须以 sourceRemovedCount 为准）
   */
  sourceFailureCode?: string;
}

export interface Api {
  /**
   * Classify the calling document's actual drag session without reading file contents or expanding directories.
   * The first query starts bounded attribute work. Counts are type hints; filter settings and addability remain unknown.
   * @zh 在不读取文件内容、不展开目录的前提下分类调用文档实际收到的拖入会话；首次查询启动有界属性查询；返回的计数仅作为类型提示，过滤设置与可添加性仍为未知
   * @experimental
   */
  getHoverSummary(params: {
    /** Explicit session from dnd:enter or receiveChanged; arbitrary paths are not accepted. @zh 显式提供 dnd:enter 或 receiveChanged 事件中的会话标识 sessionId（不接受任意路径） */
    sessionId: string;
  }): DndHoverSummary;
  /**
   * Enable native COPY reception for subsequent gestures in the Visual main window.
   * Drags started in a page of this component, in this window or another, and data foobar2000
   * cannot import stay with the page's HTML5 handling.
   * Disabling immediately revokes the active region; a gesture taken over never falls back to HTML5.
   * @zh 为 Visual 主窗口的后续拖拽手势启用原生 COPY 接收；本组件页面发起的拖动（无论本窗口还是跨窗口）以及 foobar2000 无法导入的数据仍由页面按标准 HTML5 处理；停用时立即撤销当前接收区域；已接管的手势不会回退至 HTML5
   * @experimental
   */
  setReceiveEnabled(params: {
    /** False also revokes the current region immediately. @zh 传 false 时同时立即撤销当前接收区域 */
    enabled: boolean;
  }): DndReceiveState;
  /**
   * Recover the latest receive state and pending region query for this document.
   * @zh 恢复当前文档的最新接收状态及待答复区域查询
   * @experimental
   */
  getReceiveState(): DndReceiveState;
  /**
   * Authorize one immutable rectangular target for the current host query.
   * Late or retired queries fail with STALE_TARGET. Keep the region unchanged until revocation is acknowledged.
   * @zh 为当前宿主查询授权保持不变的矩形目标；若查询已过期或已退休则返回 STALE_TARGET；在收到撤销确认前回退前须保持区域几何结构不变
   * @experimental
   */
  setReceiveRegion(params: DndReceiveRegionParams): DndReceiveState;
  /**
   * Retire a layout and acknowledge that it can be changed. Repeating the same revocation is safe.
   * @zh 退休废弃指定布局并确认页面可以改变几何区域（相同的撤销操作可安全幂等重试）
   * @experimental
   */
  revokeReceiveRegion(params: DndRevokeReceiveRegionParams): DndReceiveState;
  /**
   * Read a versioned continuous page of an existing playlist. Internal queue playlists
   * are unavailable. Any content change during the read fails with STALE_TARGET.
   * @zh 分页读取已有播放列表的版本与连续曲目条目；内部队列列表不可用；若读取期间内容发生变化则返回 STALE_TARGET
   * @experimental
   */
  getPlaylistSnapshot(params: DndPlaylistSnapshotParams): DndPlaylistSnapshot;
  /**
   * Prepare a document-owned COPY ticket from a ready resolve result without writing
   * playlist content or undo history. Insert requires the original snapshot version.
   * @zh 基于处于 ready 状态的解析结果为当前文档准备 COPY 票据（此时不写入列表内容或撤销历史；精确插入须提供原快照版本）
   * @experimental
   */
  prepareCopy(params: DndPrepareCopyParams): DndPrepareCopyResult;
  /**
   * Prepare a COPY into a new playlist without creating it. Empty sources never create
   * a playlist. Use commitCopy once prepared; failed submissions never delete a created playlist.
   * @zh 准备复制到新播放列表的票据（此时不创建列表；空来源始终不建列表；准备后须调用 commitCopy 提交；提交失败时不会自动删除已创建的列表）
   * @experimental
   */
  prepareNewPlaylistCopy(params: DndPrepareNewPlaylistCopyParams): DndPrepareNewPlaylistCopyResult;
  /**
   * Accept a prepared COPY once. Repeated calls only return its current state; query
   * getCopyState for the actual result. Native calls already entered cannot be revoked.
   * @zh 一次性受理 COPY 操作；重复调用仅只读返回当前状态，实际执行结果须经 getCopyState 查询；已进入的原生调用无法撤回
   * @experimental
   */
  commitCopy(params: DndCopyIdParams): DndCommitCopyResult;
  /**
   * Query the recorded COPY result, even after its source or target became unavailable.
   * @zh 查询已记录的 COPY 操作结果（来源或目标在此后失效不妨碍读取已保留的结果）
   * @experimental
   */
  getCopyState(params: DndCopyIdParams): DndCopyState;
  /**
   * Stop steps not yet entered. Cancellation after creation or backup may leave a playlist
   * or undo-history effects. It cannot revoke a native call already entered.
   * @zh 停止尚未进入执行的步骤（进入创建或备份之后取消可能残留列表或撤销历史副作用，且无法撤回已进入的原生调用）
   * @experimental
   */
  cancelCopy(params: DndCopyIdParams): DndCancelCopyResult;
  /**
   * Release a prepared or terminal ticket. Pending and committing tickets fail with OPERATION_PENDING.
   * @zh 释放准备阶段或终态票据（处于 pending 或 committing 状态时返回 OPERATION_PENDING）
   * @experimental
   */
  releaseCopy(params: DndCopyIdParams): void;
  /**
   * Resolve explicit paths, handles or playlist rows without changing playlists, the queue, or file tags.
   * Exactly one input is required; empty path and handle arrays are allowed. Native processing can update
   * metadata caches and show progress UI. The receipt means accepted, not completed.
   * @zh 在不改动播放列表、播放队列或文件标签的前提下解析明确提供的文件路径、曲目 handle 或列表行；三种输入形式必须且只能提供一种（路径与 handle 允许传入空数组）；原生底层处理可能更新元信息缓存并弹出进度提示框；调用回执仅代表操作已被受理
   * @experimental
   */
  resolveAsync(params: ResolveAsyncParams): ResolveAsyncResult;
  /**
   * Query this document's operation, including when completion preceded its receipt.
   * Unknown, expired, released, and other documents' IDs all fail with NOT_FOUND.
   * @zh 查询属于当前文档的解析操作状态（涵盖终态事件先于调用回执到达的情形；未知、已过期、已释放或属于其他文档的 ID 均返回 NOT_FOUND）
   * @experimental
   */
  getResolveState(params: ResolveOperationParams): GetResolveStateResult;
  /**
   * Read a continuous page from a ready result without parsing or reading files again.
   * The actual count can be smaller than requested to fit the 64 KiB response budget.
   * @zh 从处于 ready 状态的解析结果中分页读取连续条目（不重新解析或读取底层文件；受 64 KiB 响应预算限制，实际返回数量可能少于请求数量）
   * @experimental
   */
  getResolvedItems(params: GetResolvedItemsParams): GetResolvedItemsResult;
  /**
   * Give up this operation's host result. This does not promise to stop native work or
   * revoke ordinary handles already returned. Native work keeps its slot until callback.
   * @zh 放弃该操作的宿主端解析结果（不承诺中止原生工作，亦无法撤销已返回的普通 handle；原生工作直到真实底层回调到达时才释放槽位占用）
   * @experimental
   */
  cancelResolve(params: ResolveOperationParams): CancelResolveResult;
  /**
   * Release a terminal operation. Pending operations fail with OPERATION_PENDING.
   * Unknown native work retains its internal reservation even after release.
   * @zh 释放终态解析操作（处于 pending 状态的操作将返回 OPERATION_PENDING；状态不明的原生工作在释放后仍会保留内部资源预留）
   * @experimental
   */
  releaseResolved(params: ResolveOperationParams): void;
  /**
   * Ask foobar2000 for a playlist name using the same ready handle collection.
   * No playlist is created; an unavailable suggestion has an empty name.
   * @zh 使用同一份处于 ready 状态的句柄集合向 foobar2000 查询建议的播放列表名称（不创建列表；无建议名称时返回空字符串）。
   * @experimental
   */
  suggestPlaylistName(params: ResolveOperationParams): SuggestPlaylistNameResult;
  /**
   * Read the real filesystem paths of a drag session from host memory, so the answer does not
   * depend on the delivery order of `dnd:*` messages and stays valid after an `await`. Fails
   * with `NOT_FOUND` when the calling window has no drag-drop registration.
   * @zh 直接从宿主内存中读取一次拖放会话的真实路径（不依赖 dnd:* 消息的到达顺序，在 await 异步等待后依然有效；调用窗口未注册拖放支持时返回 NOT_FOUND）
   */
  getPathsAsync(params: GetPathsAsyncParams): GetPathsAsyncResult;

  /**
   * Report what this window's drag-drop integration can currently deliver. Fails with
   * `NOT_FOUND` when the calling window has no drag-drop registration.
   * @zh 获取当前窗口拖放集成支持的功能特性（调用窗口未注册拖放支持时返回 NOT_FOUND）
   */
  getCapabilities(): GetCapabilitiesResult;

  /**
   * Exchange paths for a one-shot token that lets the next drag out of this window carry those
   * files. Parameter shape errors are reported first; then the document origin is checked
   * (`ORIGIN_DENIED`) before any path is resolved or validated, then the window's `dragOut`
   * capability (`NOT_SUPPORTED`), then each path must resolve to a local file (`INVALID_PATH`)
   * and pass path security (`PERMISSION_DENIED`).
   * @zh 传入一组文件路径以获取一枚一次性拖放凭据 token，供本窗口下一次向外拖拽时携带对应文件；参数校验失败最先报错；在解析或校验路径前先校验文档源 origin（未获授权返回 ORIGIN_DENIED），再检查窗口的 dragOut 能力（不支持返回 NOT_SUPPORTED），最后要求每条路径均可解析为本地文件（解析失败返回 INVALID_PATH）并通过路径安全检查（权限不足返回 PERMISSION_DENIED）
   */
  prepareDrag(params: PrepareDragParams): PrepareDragResult;

  /**
   * Not implemented: always fails with `NOT_SUPPORTED`. Use `dnd.prepareDrag` instead.
   * @zh 未实现接口（固定返回 NOT_SUPPORTED 错误；请改用 dnd.prepareDrag）
   */
  startDrag(): void;
}

export interface Events {
  /**
   * Native receive state or region query for the owning document. Query getReceiveState to recover a missed event.
   * @zh 向所属文档报告原生接收状态变更或待答复区域查询（若偶发丢失事件可通过 getReceiveState 恢复状态）
   * @delivery window
   */
  receiveChanged: DndReceiveState;
  /**
   * Recorded COPY terminal state, sent at most once to the live originating document.
   * A successful query or event delivery does not imply COPY succeeded.
   * @zh COPY 操作已记录的终态结果通知（至多向依然存活的原始发起文档投递一次；事件投递成功或查询成功不代表 COPY 操作最终成功）
   * @delivery window
   */
  copyCompleted: DndCopyState;
  /**
   * First terminal state, delivered once only to the live originating document. It may
   * precede the receipt; use getResolveState to recover. Later cancellation, invalidation,
   * and release do not emit it again. Completion does not prove every file was readable.
   * @zh 解析操作首次进入终态时的通知（仅向依然存活的发起文档投递一次；可能早于方法调用回执到达，可通过 getResolveState 恢复状态；此后的取消、失效或释放不再重复触发事件；解析完成不代表所有文件均可成功读取）
   * @delivery window
   */
  resolveCompleted: ResolveCompletedPayload;
  /**
   * A drag entered the window. Only the window under the cursor gets it, never another one,
   * because real filesystem paths are sensitive. `paths` is empty when the drag carries no
   * `CF_HDROP` file list (browser links, virtual shell objects, archive entries) or when the
   * document origin is not trusted with real paths.
   * @zh 外部拖拽光标进入窗口客户区事件（由于真实路径属于敏感信息，事件仅定向投递给光标所在的当前窗口；若拖动不包含 CF_HDROP 文件列表（如浏览器超链接、虚拟 Shell 对象、压缩包内部条目）或当前文档源 origin 不受信，paths 数组为空）
   * @delivery window
   */
  enter: EnterPayload;

  /**
   * The drag left the window without dropping.
   * @zh 外部拖拽光标离开窗口客户区事件（拖动未在窗口内释放放下）
   * @delivery window
   */
  leave: LeavePayload;

  /**
   * The drag was dropped on the window. A drop lands only where the page accepts it, by calling
   * `preventDefault()` in its HTML5 `dragover` handler, and elsewhere only when released within
   * half a second of entering, before the page has answered. `paths` is the final list, which the
   * drag source may have changed since `dnd:enter`. The event can arrive before or after the
   * page's own HTML5 `drop` handler runs; call `dnd.getPathsAsync` from that handler when the paths
   * are needed together with the drop.
   * @zh 外部拖拽在窗口客户区释放放下事件（仅当页面在 HTML5 dragover 事件处理中调用 preventDefault() 明确接受拖放时方可释放，或在光标进入后 500 毫秒内且页面尚未答复时松开鼠标才会触发放下；paths 为最终确定的文件路径列表（拖拽发起源可能在 dnd:enter 后修改过列表）；该事件可能早于或晚于页面内部的 HTML5 drop 处理回调到达；若需在 drop 回调触发瞬间同步获取路径，请在回调中调用 dnd.getPathsAsync）
   * @delivery window
   */
  drop: DropPayload;

  /**
   * What the window's drag-drop integration can deliver changed after the page loaded, for
   * instance when a navigation changes the document origin. The payload has the same fields as
   * `dnd.getCapabilities` returns.
   * @zh 窗口拖放集成能力变化通知（例如页面发生导航改变了文档源 origin；事件载荷结构与 dnd.getCapabilities 返回字段相同）
   * @delivery window
   */
  capabilitiesChanged: GetCapabilitiesResult;

  /**
   * The host attached no files to a drag out of the window, decided at the moment the drag
   * started. The drag itself goes on as an ordinary page drag without files, so a drop inside the
   * page still works; the token text is blanked first, and in the rare case that it cannot be the
   * drag is cancelled instead. When the host accepts the token, `dnd:dragCompleted` reports the
   * outcome and this event is not sent. Only a drag that carried a drag token can cause it; a page
   * dragging its own text, image or link never does.
   * @zh 宿主在拖出开始时拒绝为本次拖拽附带文件。拖拽照常进行，作为不带文件的页面拖拽，页面内的放置仍然有效。宿主会先清除 token 文本，极少数情况下无法清除时改为取消本次拖拽。宿主接受 token 时不发送本事件，结果由 `dnd:dragCompleted` 报告。只有携带 drag token 的拖拽才会触发，页面拖动自身的文字、图片或链接不会触发。
   * @delivery window
   */
  dragEnded: DragEndedPayload;

  /**
   * A drag out of the window whose token the host accepted has ended. The host runs such a drag
   * itself with the files attached, and sends this event before it ends the page's drag, so the
   * `dragend` that follows reports the same outcome in `dataTransfer.dropEffect`. The event and
   * `dragend` travel separately; if the event arrives after `dragend`, that `dragend` reports
   * `none` and this event is the authoritative result.
   * @zh 宿主已接受 token 的拖出结束。这类拖拽由宿主带着文件执行，宿主先发送本事件，再结束页面的拖拽，随后的 `dragend` 在 `dataTransfer.dropEffect` 中报告相同的结果。本事件与 `dragend` 经不同通道送达，本事件晚于 `dragend` 到达时，该次 `dragend` 报告 `none`，结果以本事件为准。
   * @delivery window
   */
  dragCompleted: DragCompletedPayload;
}

interface EnterPayload {
  /**
   * Ties the `dnd:enter`, `dnd:leave` and `dnd:drop` of one drag together. Unique across the host
   * process, so it also tells which window the drag belongs to.
   * @zh 关联同一次拖拽交互会话标识 sessionId（串联同一手势的 dnd:enter、dnd:leave 与 dnd:drop 事件；在宿主进程全局唯一）
   */
  sessionId: string;
  /**
   * Absolute filesystem paths, in `DataTransfer.files` order; empty when the drag carries no file
   * list or the document origin is not trusted with paths.
   * @zh 文件绝对路径列表（顺序与 DataTransfer.files 保持一致；若拖拽未携带文件列表或文档源 origin 不受信则为空数组）
   */
  paths: string[];
  /**
   * Target of the `.lnk` shortcut at the same index of `paths`, or `null`; always as long as
   * `paths`, including when both are withheld and empty. Only `.lnk` is resolved: a shortcut to a
   * shell object, a target too long to read back intact (Windows caps it at `MAX_PATH`), an
   * unavailable COM apartment and an entry skipped to keep the drop responsive all report
   * `null`, never an empty string. A broken shortcut reports the path it recorded, so a non-null
   * entry says where the shortcut points, not that a file is there.
   * @zh 与 paths 对应下标的 .lnk 快捷方式解析目标路径（若非快捷方式或解析失败则为 null；数组长度恒等于 paths；仅解析 .lnk 文件；对于指向 Shell 对象的快捷方式、路径超出 MAX_PATH 限制、COM 套间不可用或为维持响应超时跳过的条目均返回 null；失效的快捷方式返回其记录的原始目标路径，非 null 仅代表目标指向，不保证目标文件实际存在）
   */
  resolvedPaths: (string | null)[];
  /**
   * Whether the drag carries a `CF_HDROP` file list; reported truthfully even when `paths` is
   * withheld, since it reveals nothing by itself.
   * @zh 拖拽手势是否携带系统 CF_HDROP 文件列表（即使 paths 数组因安全限制被置空亦如实返回）
   */
  hasFiles: boolean;
  source: DragSource;
  /**
   * Cursor x in client-area physical pixels; divide by `devicePixelRatio` for CSS pixels.
   * @zh 光标在窗口客户区内的横坐标（单位为物理像素；除以 devicePixelRatio 可换算为 CSS 像素）
   */
  x: Int;
  /**
   * Cursor y in client-area physical pixels; divide by `devicePixelRatio` for CSS pixels.
   * @zh 光标在窗口客户区内的纵坐标（单位为物理像素；除以 devicePixelRatio 可换算为 CSS 像素）
   */
  y: Int;
}

/**
 * Where the drag came from: `self` when it started in this window's page, `other-window` when it
 * started in another window of the same foobar2000 (the main window or a popup), `external` for
 * everything else, such as Explorer, another application, another foobar2000 process or a drag
 * that started in a Default UI or Columns UI panel. The host reads it from a marker it adds to
 * every drag that starts in a window it hosts; any program can imitate that marker, so treat the
 * value as a hint about the drag's origin, not as a security check.
 * @zh 拖拽手势来源分类：从本窗口页面拖出为 self；从同进程另一窗口（主窗口或弹窗）拖出为 other-window；其余均为 external（如文件资源管理器、其他应用、其他 foobar2000 进程、Default UI 或 Columns UI 面板；来源依据宿主内部标记判定，仅作为来源提示，不可用作安全授权校验）
 */
type DragSource = 'self' | 'other-window' | 'external';

interface LeavePayload {
  /**
   * The drag's session, as in `dnd:enter`.
   * @zh 本次拖拽交互的会话标识 sessionId（与 dnd:enter 保持一致）
   */
  sessionId: string;
}

interface DropPayload {
  /**
   * The drag's session, as in `dnd:enter`.
   * @zh 本次拖拽交互的会话标识 sessionId（与 dnd:enter 保持一致）
   */
  sessionId: string;
  /**
   * Absolute filesystem paths, in `DataTransfer.files` order; empty when the drag carries no file
   * list or the document origin is not trusted with paths.
   * @zh 文件绝对路径列表（顺序与 DataTransfer.files 保持一致；拖拽未带文件列表或文档源 origin 不受信时为空数组）
   */
  paths: string[];
  /**
   * Target of the `.lnk` shortcut at the same index of `paths`, or `null`; same length and same
   * rules as the field of this name in `dnd:enter`.
   * @zh 与 paths 对应下标的 .lnk 快捷方式目标路径（规则与 dnd:enter 的 targets 字段完全一致）
   */
  resolvedPaths: (string | null)[];
  /**
   * Cursor x in client-area physical pixels.
   * @zh 释放放下时光标在窗口客户区内的横坐标（单位物理像素）
   */
  x: Int;
  /**
   * Cursor y in client-area physical pixels.
   * @zh 释放放下时光标在窗口客户区内的纵坐标（单位物理像素）
   */
  y: Int;
  /**
   * Win32 modifier and mouse-button mask at drop time (`MK_*` flags), for a page that wants
   * modifier-dependent behaviour. It does not change the drop effect reported to the drag source:
   * copy for a drag from another application, the page's answer for one started in a page of this
   * component.
   * @zh 释放放下时的 Win32 修饰键与鼠标按键状态掩码（MK_* 标志，供按修饰键分流操作逻辑使用；不影响向拖动源报告的放置效果）
   */
  keyState: Int;
  source: DragSource;
}

interface DragEndedPayload {
  /**
   * Always `failed`: the event reports only refusals.
   * @zh 恒为 `failed`，本事件只报告拒绝。
   */
  result: 'failed';
  /**
   * Why no files were attached: `PERMISSION_DENIED` when the token was unknown, expired, already
   * spent, superseded by a later `prepareDrag` or minted for another window; `INVALID_PARAMS`
   * when `dataTransfer.effectAllowed` was not exactly `copy`, which `dnd.applyDragToken` sets
   * correctly; `OPERATION_FAILED` when the file list could not be attached to the drag.
   * @zh 未能附带文件的原因。token 未知、已过期、已消费、被后续 `prepareDrag` 顶替或属于其他窗口时为 `PERMISSION_DENIED`；`dataTransfer.effectAllowed` 不是 `copy` 时为 `INVALID_PARAMS`；文件列表无法附加到拖拽时为 `OPERATION_FAILED`。
   */
  code: 'PERMISSION_DENIED' | 'INVALID_PARAMS' | 'OPERATION_FAILED';
  /**
   * Human-readable error description; physical paths are omitted.
   * @zh 可读的错误说明，不含文件系统路径。
   */
  error: string;
}

interface DragCompletedPayload {
  /**
   * `copy` when a drop target took the files; `none` when the drag was cancelled or no target
   * accepted it.
   * @zh 目标接受了文件时为 `copy`。拖拽被取消或没有目标接受时为 `none`。
   */
  result: 'copy' | 'none';
}

interface GetPathsAsyncParams {
  /**
   * Session to query, from a `dnd:*` payload. Omit it, or pass an empty string, for the session
   * that is active or most recently ended for this window.
   * @zh 待查询的拖放会话标识 sessionId（取自 dnd:* 事件载荷；省略或传入空字符串时查询当前窗口处于活动状态或最近结束的会话）。
   */
  sessionId?: string;
}

interface GetPathsAsyncResult {
  /**
   * Session the paths belong to; an empty string when no session was found, so a caller can
   * tell "nothing to report" from "a session with no files".
   * @zh 路径列表所属的会话标识 sessionId（未检索到会话时返回空字符串，用于区分无活动会话与有会话但无文件）
   */
  sessionId: string;
  /**
   * Real paths in `DataTransfer.files` order; empty when the session expired, carried no file
   * list, or the document origin is not trusted with paths.
   * @zh 真实文件绝对路径列表（顺序与 DataTransfer.files 一致；若会话已过期、未带文件或文档源 origin 不受信则返回空数组）
   */
  paths: string[];
  /**
   * Target of the `.lnk` shortcut at the same index of `paths`, or `null` when the entry is not
   * a shortcut, points at a shell object rather than a file, has a target too long to read
   * back intact, or could not be resolved; never an empty string. A broken shortcut still
   * reports the path it recorded. Always the same length as `paths`.
   * @zh 与 paths 对应下标的 .lnk 快捷方式目标路径（非快捷方式、指向 Shell 对象、路径超长或解析失败时返回 null；失效快捷方式仍返回其记录的目标路径；数组长度恒等于 paths）
   */
  resolvedPaths: (string | null)[];
  /**
   * Where the session's drag came from, as in `dnd:enter`; absent when no session was found.
   * Reported even when the paths are withheld, since it reveals no path.
   * @zh 该会话拖拽手势来源分类（取值规则同 dnd:enter 中的 source 字段；未找到会话时省略）
   */
  source?: DragSource;
}

interface GetCapabilitiesResult {
  /**
   * The page receives standard HTML5 drag events; `false` means the window has no drag-drop
   * support at all.
   * @zh 页面是否可正常接收标准 HTML5 拖放事件（false 表示窗口宿主未启用拖放支持）
   */
  html5: boolean;
  /**
   * Real filesystem paths are obtainable through `dnd.getPathsAsync` and the `dnd:*` events. Not
   * fixed for the window's lifetime: a navigation or Chromium re-registering its own drop
   * target can withdraw it, announced by `dnd:capabilitiesChanged`.
   * @zh 是否支持通过 dnd.getPathsAsync 与 dnd:* 事件获取真实路径（该能力在窗口生命周期内可能因页面导航或放置目标重新注册而变化，变更时由 dnd:capabilitiesChanged 派发通知）
   */
  paths: boolean;
  /**
   * How the window hosts its WebView: `visual` for the main and popup windows, `standard` for a
   * DUI or CUI panel.
   * @zh 窗口承载 WebView 的工作模式（主窗口与独立弹出窗口为 visual，DUI / CUI 宿主面板为 standard）
   */
  hosting: 'visual' | 'standard';
  /**
   * Why `paths` is `false`; its presence always means `paths` is `false`.
   * @zh 无法获取真实路径 paths 的原因代码（字段出现即代表 paths 为 false）
   */
  pathsUnavailableReason?:
    | 'register-failed'
    | 'forward-unavailable'
    | 'inner-target-not-found'
    | 'chain-failed'
    | 'origin-untrusted';
  /**
   * Files can be dragged out of the window through `dnd.prepareDrag`. Independent of `paths`.
   * @zh 是否支持通过 dnd.prepareDrag 向窗口外部拖出文件（独立于 paths 能力）
   */
  dragOut: boolean;
  /**
   * Why `dragOut` is `false`; its presence always means `dragOut` is `false`.
   * @zh 不支持向外拖出文件 dragOut 的原因代码（字段出现即代表 dragOut 为 false）
   */
  dragOutUnavailableReason?: 'not-visual-hosting' | 'runtime-too-old' | 'register-failed';
}

// `paths` deliberately carries no @security: the MediaRead check must run after the origin
// decision and on the normalised paths, which DndPrepareDrag does by calling ValidatePathParam
// itself. RegisterDndApi asserts that this declaration stays free of path parameters.
interface PrepareDragParams {
  /**
   * Locations to drag out: native paths, `file://` and `file-relative://` URLs, `archive://` /
   * `unpack://` entries, and `path|subsong:N`. File existence is not checked.
   * @zh 待拖出文件的目标位置标识（支持原生本地路径、file:// 与 file-relative:// 协议 URL、archive:// / unpack:// 压缩包内项目以及「路径|subsong:N」格式；不校验底层文件物理是否存在）
   * @minItems 1
   */
  paths: string[];
}

interface PrepareDragResult {
  /**
   * Opaque one-shot token of 32 lowercase hex characters, valid for 30 seconds, bound to the
   * requesting window and superseded by the next successful call.
   * @zh 不透明的一次性拖拽凭据 token（32 位小写十六进制字符，自签发后 30 秒内有效，严格绑定发起请求的窗口，新的成功调用将使旧 token 作废）
   */
  token: string;
}

// MediaRead runs manually after the document-origin gate and path normalization.
// Declarative path security would run too early, before the origin decision.
interface ResolveAsyncParams {
  /**
   * Paths to expand with native filtering; use handles for an explicit subsong.
   * @zh 待解析的文件路径列表（经原生层执行文件过滤与目录展开；若需显式指定 subsong 请改用 handles）
   * @maxItems 256
   */
  paths?: string[];
  /**
   * Handles to load metadata for, preserving order, duplicates, and subsongs.
   * @zh 待加载元信息的曲目句柄 handle 列表（严格保留传入顺序、重复项目与 subsong 索引）
   * @maxItems 256
   */
  handles?: ResolveHandle[];
  /**
   * Playlist rows at a snapshot version, taken without filtering or expansion. The result
   * remembers them as the source of a later MOVE.
   * @zh 指定快照版本的播放列表行。按原样取用，不过滤也不展开。后续 MOVE 操作会用这些行作为来源。
   */
  rows?: DndRowSource;
  /**
   * Disable native presorting and duplicate removal for paths. Input restriction and
   * exclusion preferences still apply. Allowed only with paths; defaults to false.
   * @zh 是否禁用针对 paths 路径列表的原生预排序与去重机制（输入限制与全局排除偏好设置仍生效；默认 false；仅对 paths 输入分支生效）
   */
  noFilter?: boolean;
}

interface DndRowSource {
  /**
   * Source playlist GUID.
   * @zh 源播放列表 GUID
   */
  playlistGuid: string;
  /**
   * contentVersion of the dnd.getPlaylistSnapshot pages the rows were read from.
   * @zh 读取行数据时由 dnd.getPlaylistSnapshot 捕获的内容版本号 contentVersion
   */
  contentVersion: string;
  /**
   * Rows in ascending order, without duplicates.
   * @zh 播放列表行序号（须严格单调递增且不重复）
   * @minItems 1
   * @maxItems 2048
   * @minimum 0
   */
  indices: Int[];
}

interface ResolveHandle {
  /**
   * Media location without a |subsong:N suffix.
   * @zh 不包含 |subsong:N 后缀的媒体文件物理位置路径
   * @minLength 1
   */
  path: string;
  /**
   * Decoder-assigned subsong identifier; zero for an ordinary single-track file.
   * @zh 解码器分配的子音轨标识 subsong（普通单曲文件固定为 0）
   * @minimum 0
   * @maximum 4294967295
   * @default 0
   */
  subsong?: Int;
}

interface ResolveAsyncResult {
  /**
   * Opaque operation identifier.
   * @zh 不透明的解析操作标识 operationId
   */
  operationId: string;
  /**
   * Current operation state.
   * @zh 解析操作当前运行状态
   */
  status: 'pending';
}

interface ResolveOperationParams {
  /**
   * Opaque ID bound to the exact window and document that accepted the operation.
   * @zh 受理该解析操作的精确窗口与文档上下文绑定标识
   * @minLength 1
   */
  operationId: string;
}

interface GetResolveStateResult {
  /**
   * Current operation state.
   * @zh 解析操作当前运行状态
   */
  status: 'pending' | 'ready' | 'cancelled' | 'failed';
  /**
   * Whether result cancellation has been requested.
   * @zh 是否已请求放弃该解析操作的结果
   */
  cancellationRequested: boolean;
  /**
   * True until an actual native callback reaches the main thread. False does not
   * imply the work slot is free: result validation can still be pending.
   * @zh 原生后台真实回调到达主线程前为 true（false 不代表工作槽位已完全释放，结果可能仍处于校验阶段）
   */
  nativePending: boolean;
  /**
   * Item count, present only for ready results.
   * @zh 解析成功的项目总数（仅在操作处于 ready 状态时提供）
   */
  count?: Int;
  /**
   * Failure reason, present only for failed results.
   * @zh 解析失败原因描述（仅在操作处于 failed 状态时提供）
   */
  failureCode?: string;
}

interface GetResolvedItemsParams {
  /**
   * ID returned by resolveAsync in this document.
   * @zh 当前文档通过 resolveAsync 调用获得的解析操作标识 operationId
   * @minLength 1
   */
  operationId: string;
  /**
   * Zero-based start; values at or past the end return an empty page.
   * @zh 零基分页起点（若大于或等于结果总数则返回空页）
   * @minimum 0
   * @maximum 9007199254740991
   * @default 0
   */
  start?: Int;
  /**
   * Maximum number of items to return.
   * @zh 单页最多返回的项目数量
   * @minimum 1
   * @maximum 256
   * @default 100
   */
  count?: Int;
}

interface ResolvedItem {
  /**
   * Stable zero-based position in the result.
   * @zh 解析结果集内稳定的零基项目序号
   */
  index: Int;
  /**
   * Public handle key, including the subsong suffix when needed.
   * @zh 公开曲目句柄键 handle（必要时附带 subsong 后缀）
   */
  handle: string;
  /**
   * Canonical media location.
   * @zh 规范化的媒体物理文件位置路径
   */
  path: string;
  /**
   * Decoder-assigned subsong identifier; not necessarily a consecutive index.
   * @zh 解码器分配的子音轨标识 subsong（不保证序号连续）
   */
  subsong: Int;
  /**
   * Metadata cache availability, not a playback or decoding guarantee.
   * @zh 元信息缓存是否命中可用（true 仅表示缓存可用，不保证底层媒体可正常播放或解码）
   */
  metadataAvailable: boolean;
}

interface GetResolvedItemsResult {
  /**
   * Opaque operation identifier.
   * @zh 不透明的解析操作标识 operationId
   */
  operationId: string;
  /**
   * Requested zero-based start, echoed unchanged.
   * @zh 原样回显请求的零基分页起点 start
   */
  start: Int;
  /**
   * Actual item count; advance by start + count to read the next page.
   * @zh 实际返回的条目数量（下一页请求起点为 start + count）
   */
  count: Int;
  /**
   * Total number of items in the ready collection.
   * @zh 处于 ready 状态的解析结果集项目总数 total
   */
  total: Int;
  /**
   * Continuous prefix fitting the requested count and response budget.
   * @zh 满足请求分页大小与 64 KiB 响应预算限制的连续条目列表
   */
  items: ResolvedItem[];
}

interface CancelResolveResult {
  /**
   * Whether result cancellation has been requested.
   * @zh 是否已请求放弃该解析操作的结果
   */
  cancellationRequested: boolean;
  /**
   * Whether an actual native callback is still outstanding.
   * @zh 是否仍在等待底层原生真实回调返回
   */
  nativePending: boolean;
}

interface SuggestPlaylistNameResult {
  /**
   * Whether foobar2000 suggested a name.
   * @zh foobar2000 原生层是否生成了建议的播放列表名称
   */
  available: boolean;
  /**
   * Suggested name, or an empty string when unavailable.
   * @zh 建议的播放列表名称（未产生建议时为空字符串）
   */
  name: string;
}

interface ResolveCompletedPayload {
  /**
   * Opaque operation identifier.
   * @zh 不透明的解析操作标识 operationId
   */
  operationId: string;
  /**
   * Current operation state.
   * @zh 解析操作当前运行状态
   */
  status: 'ready' | 'cancelled' | 'failed';
  /**
   * Item count, present only for ready results.
   * @zh 解析成功的项目总数（仅在操作处于 ready 状态时提供）
   */
  count?: Int;
  /**
   * Failure reason, present only for failed results.
   * @zh 解析失败原因描述（仅在操作处于 failed 状态时提供）
   */
  failureCode?: string;
}
