import type {
  ContentVersion,
  ExpectedContentVersion,
  Int,
  Json,
  PlaylistGuid,
  ReportedPlaylistGuid,
  Track,
} from './common.js';

export interface Api {
  /**
   * Report how many playlists there are.
   * @zh 报告有多少个播放列表。
   */
  getCount(): GetCountResult;

  /**
   * List every playlist in playlist order.
   * @zh 按顺序列出全部播放列表。
   * @effect read
   */
  getAll(): GetAllResult;

  /**
   * Describe the active playlist, the one the user is looking at. `found` is `false` when there is
   * none, and the other fields are then absent.
   * @zh 描述活动播放列表，即用户正在看的那个。没有时 `found` 为 `false`，其余字段不出现。
   * @effect read
   */
  getActive(): GetActiveResult;

  /**
   * Make a playlist the active one. An index past the last playlist fails with `INVALID_INDEX`.
   * @zh 把一个播放列表设为活动列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败。
   * @effect write
   * @idempotent
   */
  setActive(params: SetActiveParams): void;

  /**
   * Describe the playing playlist, the one playback takes its next track from. `found` is `false`
   * when there is none, and the other fields are then absent.
   * @zh 描述正在播放的播放列表，即播放从中取下一首的那个。没有时 `found` 为 `false`，其余字段不出现。
   * @effect read
   */
  getPlaying(): GetPlayingResult;

  /**
   * Create an empty playlist. Fails with `OPERATION_FAILED` when foobar2000 refuses to create one.
   * @zh 新建一个空播放列表。foobar2000 拒绝创建时以 `OPERATION_FAILED` 失败。
   * @effect write
   */
  create(params: CreateParams): CreateResult;

  /**
   * Delete a playlist. Fails with `LOCKED` when a lock on the playlist refuses the removal, and
   * with `OPERATION_FAILED` when foobar2000 refuses it otherwise.
   * @zh 删除一个播放列表。列表上的锁拒绝删除时以 `LOCKED` 失败，foobar2000 因其他原因拒绝时以 `OPERATION_FAILED` 失败。
   * @effect destructive
   */
  remove(params: RemoveParams): void;

  /**
   * Rename a playlist. Fails with `LOCKED` when a lock on the playlist refuses the new name, and
   * with `OPERATION_FAILED` when foobar2000 refuses it otherwise.
   * @zh 重命名一个播放列表。列表上的锁拒绝新名字时以 `LOCKED` 失败，foobar2000 因其他原因拒绝时以 `OPERATION_FAILED` 失败。
   * @effect destructive
   * @idempotent
   */
  rename(params: RenameParams): void;

  /**
   * Remove every track from a playlist, saving an undo point first. Fails with `LOCKED` when the
   * playlist blocks removing tracks, as `playlist.getLockInfo` reports, or its lock refuses the
   * change; tracks left behind for another reason fail with `OPERATION_FAILED`, the failure
   * carrying the same fields as a success.
   * @zh 移除播放列表里的全部曲目，事先保存撤销点。列表拦下删除曲目（见 `playlist.getLockInfo`）或锁拒绝这次改动时以 `LOCKED` 失败；因其他原因清除后仍有曲目时以 `OPERATION_FAILED` 失败，失败里带与成功时相同的字段。
   * @effect destructive
   * @idempotent
   */
  clear(params: ClearParams): ClearResult;

  /**
   * Copy a playlist, tracks included, into a new playlist placed right after it.
   * @zh 把一个播放列表连同曲目复制成新列表，放在原列表紧后面。
   * @effect write
   */
  duplicate(params: DuplicateParams): DuplicateResult;

  /**
   * Reorder the playlist list, giving for each new position either the current index of the
   * playlist that goes there (`newOrder`) or its GUID (`newOrderGuids`); give exactly one of the
   * two, or the call fails with `INVALID_PARAMS`. Indices are read as the call arrives, so indices
   * taken from `playlist.getAll` before another change reorder the wrong playlists without an
   * error as long as the count still matches; GUIDs keep naming the playlists they were read
   * from. A list whose length is not the playlist count fails with `INVALID_PARAMS`, and so does
   * one naming a playlist twice or a malformed GUID; an index past the last playlist fails with
   * `INVALID_INDEX`, a GUID no playlist has with `NOT_FOUND`.
   * @zh 重排播放列表的顺序，为每个新位置给出放到那里的播放列表的当前索引（`newOrder`）或它的 GUID（`newOrderGuids`）；两者恰好给一个，否则以 `INVALID_PARAMS` 失败。索引按调用到达时的清单解读，所以在别的改动之前从 `playlist.getAll` 取来的索引，只要个数还对得上，就会不报错地排错列表；GUID 始终指向读取时的那些列表。长度与播放列表个数不同时以 `INVALID_PARAMS` 失败，同一个列表出现两次或 GUID 格式不对也是；某一项索引超出最后一个播放列表时以 `INVALID_INDEX` 失败，没有列表持有某个 GUID 时以 `NOT_FOUND` 失败。
   * @effect destructive
   */
  reorderPlaylists(params: ReorderPlaylistsParams): ReorderPlaylistsResult;

  /**
   * Revert a playlist to its last undo point. Fails with `NOT_FOUND` when there is none, and with
   * `LOCKED` when a lock on the playlist refuses the change.
   * @zh 把播放列表恢复到上一个撤销点。没有撤销点时以 `NOT_FOUND` 失败，列表上的锁拒绝改动时以 `LOCKED` 失败。
   * @effect destructive
   */
  undo(params: UndoParams): void;

  /**
   * Reapply the change the last `playlist.undo` reverted. Fails with `NOT_FOUND` when there is
   * nothing to redo, and with `LOCKED` when a lock on the playlist refuses the change.
   * @zh 重新应用上一次 `playlist.undo` 撤销的改动。没有可重做的改动时以 `NOT_FOUND` 失败，列表上的锁拒绝改动时以 `LOCKED` 失败。
   * @effect destructive
   */
  redo(params: RedoParams): void;

  /**
   * Report whether a playlist has a change to undo and a change to redo. A lock on the playlist can
   * still refuse `playlist.undo` or `playlist.redo` while `canUndo` or `canRedo` is `true`.
   * `playlist:undoStateChanged` reports later changes.
   * @zh 报告播放列表是否有可撤销的改动与可重做的改动。`canUndo` 或 `canRedo` 为 `true` 时，列表上的锁仍可能拒绝 `playlist.undo` 或 `playlist.redo`。之后的变化由 `playlist:undoStateChanged` 通知。
   */
  getUndoState(params: GetUndoStateParams): GetUndoStateResult;

  /**
   * Report whether a playlist has an autoplaylist-manager client, including third-party clients,
   * or is recognized by the compatible lock-name rule containing `Auto`.
   * @zh 报告播放列表是否有 autoplaylist manager client（包括第三方 client），或符合名字含 `Auto` 的兼容锁识别规则。
   */
  isAutoplaylist(params: IsAutoplaylistParams): IsAutoplaylistResult;

  /**
   * Create a playlist that foobar2000 fills from a library query and keeps up to date. An
   * autoplaylist foobar2000 refuses to set up fails with `OPERATION_FAILED`, and the new playlist
   * is removed again. A query that foobar2000 cannot parse gives an empty playlist, and the call
   * still succeeds.
   * @zh 新建一个由 foobar2000 按媒体库查询填充并保持更新的播放列表。foobar2000 拒绝建立自动播放列表时以 `OPERATION_FAILED` 失败，新建的列表随之删除。foobar2000 无法解析的查询会得到空列表，调用仍然成功。
   * @effect write
   */
  createAutoplaylist(params: CreateAutoplaylistParams): CreateAutoplaylistResult;

  /**
   * Create an autoplaylist whose query and sorting are managed by this component. Requires
   * foo_ui_webview2 to remain installed. Invalid configuration is rejected before creating the
   * playlist. Success reports the configuration snapshot, not completed track rebuilding or disk persistence.
   * @zh 创建由本组件托管查询与排序配置的自动播放列表（依赖本组件持续安装）。配置非法时在建表前即拒绝。成功返回配置快照，不代表曲目重建或写盘已完成。
   * @effect write
   */
  createManagedAutoplaylist(params: CreateManagedAutoplaylistParams): AutoplaylistConfigResult;

  /**
   * Read the configuration of an autoplaylist managed by this component. Specify exactly one
   * target. Ordinary playlists and playlists from other providers fail with `NOT_SUPPORTED`
   * (with `details.reason`).
   * @zh 读取由本组件托管的自动播放列表配置。必须且仅能指定一个目标。普通列表或其他提供者管理的列表以 `NOT_SUPPORTED` 失败（附带 `details.reason`）。
   * @effect read
   */
  getAutoplaylistConfig(params: GetAutoplaylistConfigParams): AutoplaylistConfigResult;

  /**
   * Edit configuration of a managed autoplaylist against its expected revision. Omitted fields
   * keep existing values; provide at least one modification. Unchanged values do not advance
   * revision or trigger rebuilds. Stale revisions fail with `OPERATION_FAILED`
   * (`details.reason: 'revisionConflict'`). Configuration is validated before write. Host
   * failures may leave changes partially applied: `details.state` (`unchanged`, `changed`, or
   * `unknown`) covers the configuration only, and `details.current` is included only when the
   * current state is known. Neither success nor failure indicates disk persistence or finished
   * track rebuilds.
   * @zh 基于预期版本号修改托管自动播放列表的配置。省略字段保持原值，须提供至少一个修改项。新值相同时不推进版本号亦不重建曲目。版本过期时以 `OPERATION_FAILED` 失败（`details.reason: 'revisionConflict'`）。配置先编译校验再写入。宿主失败可能留下部分修改：`details.state`（`unchanged`、`changed` 或 `unknown`）仅针对配置，能确认当前状态时才附带 `details.current`。调用成功或失败均不代表曲目重建或写盘已完成。
   * @effect destructive
   */
  setAutoplaylistConfig(params: SetAutoplaylistConfigParams): AutoplaylistConfigResult;

  /**
   * Turn an existing playlist into an autoplaylist; its tracks are replaced by the query results.
   * Fails with `OPERATION_FAILED` when foobar2000 refuses, for instance because the playlist is
   * already an autoplaylist. A query that foobar2000 cannot parse empties the playlist, and the
   * call still succeeds.
   * @zh 把已有的播放列表变成自动播放列表，曲目换成查询结果。foobar2000 拒绝时（例如它已是自动播放列表）以 `OPERATION_FAILED` 失败。foobar2000 无法解析的查询会清空列表，调用仍然成功。
   * @effect destructive
   */
  convertToAutoplaylist(params: ConvertToAutoplaylistParams): ConvertToAutoplaylistResult;

  /**
   * Release an autoplaylist-manager client, including a third-party client, keeping the current
   * tracks. A compatible automatic-playlist lock without a manager client cannot be released
   * this way: the call succeeds with `source` `dui` and changes nothing; `playlist.remove`
   * deletes that playlist. A playlist that is not an autoplaylist fails with `NOT_FOUND`.
   * @zh 解除 autoplaylist manager client（包括第三方 client），保留当前曲目。没有 manager client、仅按兼容规则识别的自动列表锁不能这样解除：调用成功、`source` 为 `dui`，但什么也不改；删除列表用 `playlist.remove`。不是自动播放列表时以 `NOT_FOUND` 失败。
   * @effect destructive
   */
  removeAutoplaylist(params: RemoveAutoplaylistParams): RemoveAutoplaylistResult;

  /**
   * Describe a playlist's autoplaylist status and native editor availability without opening UI.
   * If the editor probe fails, the call returns `OPERATION_FAILED`. An unknown capability is a valid result.
   * @zh 读取自动播放列表状态和原生编辑器的可用性，不打开界面。探测编辑器时发生异常会返回 `OPERATION_FAILED`。可用性未知时仍可成功返回。
   * @effect read
   */
  getAutoplaylistInfo(params: GetAutoplaylistInfoParams): GetAutoplaylistInfoResult;

  /**
   * Describe a playlist's autoplaylist status without editor capability fields, and read the
   * query and sort of a list driven by foobar2000's built-in query/sort client. The read does
   * not open UI or change the list; it reflects the client's current state on every call.
   * Lists of any other provider (third-party, managed by this component, lock-only) and lists
   * whose configuration cannot be decoded return `null` for both, with `note` saying which;
   * `getAutoplaylistConfig` reads the managed ones.
   * @zh 描述播放列表的自动列表状态（不含编辑器能力字段），并读出由 foobar2000 内置 query/sort 客户端驱动的列表的查询与排序。读取不打开界面、不改动列表，每次调用都反映客户端的当前状态。其他提供者（第三方、本组件托管、仅有锁）的列表，以及配置无法解码的列表，`query` 与 `sort` 都是 `null`，`note` 说明原因；托管列表用 `getAutoplaylistConfig` 读取。
   * @effect read
   */
  getAutoplaylistQuery(params: GetAutoplaylistQueryParams): GetAutoplaylistQueryResult;

  /**
   * Update a built-in autoplaylist. Specify one target and at least one of `query`, `sort` and
   * `keepSorted`. Omitted fields retain their values. Other providers and ordinary playlists
   * fail with `NOT_SUPPORTED`. If the query or sort text differs from the expected text,
   * `STALE_TARGET` returns the current rules in `details.current`. A change reverted to the
   * original text goes undetected. Rules that foobar2000 rejects fail with `INVALID_PARAMS` before
   * any change. An accepted query can still match no tracks.
   * On `OPERATION_FAILED`, `details.state` is `unchanged` if the call left the rules as they were
   * and `unknown` if that could not be confirmed.
   * Success confirms the rules. Tracks rebuild asynchronously, so listen for `playlist:items*`
   * events or read `playlist.getTracks` again.
   * @zh 修改内置自动播放列表。须指定一个目标，并至少传入 `query`、`sort`、`keepSorted` 中的一项。省略的字段保留原值。普通列表和其他提供者的列表以 `NOT_SUPPORTED` 失败。查询或排序原文与预期不符时，返回 `STALE_TARGET`，`details.current` 包含当前规则。文本改动后又恢复原文的情况无法识别。foobar2000 拒绝规则时，在写入前返回 `INVALID_PARAMS`。通过校验的查询也可能没有匹配曲目。以 `OPERATION_FAILED` 失败时，`details.state` 为 `unchanged` 表示本次调用没有改变规则，为 `unknown` 表示无法确认当前规则。调用成功表示规则已生效。曲目异步重建，请监听 `playlist:items*` 事件或重新调用 `playlist.getTracks`。
   * @effect destructive
   */
  setAutoplaylistQuery(params: SetAutoplaylistQueryParams): SetAutoplaylistQueryResult;

  /**
   * Accept a request to open the native editor of an explicitly named autoplaylist. Give exactly
   * one of `playlist` and `playlistGuid`. Acceptance precedes the queued native call; its normal
   * return or failure is reported by `playlist:autoplaylistUIResult` to the same calling document.
   * Subscribe before calling because the event can arrive before the acceptance promise resolves.
   * The request does not activate the playlist or start playback. A normal native return does not
   * report whether a window appeared, the user saved changes, cancelled, or closed the editor.
   * @zh 受理打开指定自动列表原生编辑器的请求，`playlist` 与 `playlistGuid` 必须恰好给一个。先回受理，再排队调用原生入口；调用正常返回或失败经 `playlist:autoplaylistUIResult` 仅发给原调用文档。事件可能早于受理 Promise 的处理，须先订阅再调用。请求不切换活动列表、不启动播放；原生调用正常返回不表示窗口已出现，也不表示用户保存、取消或关闭了编辑器。
   * @effect write
   */
  showAutoplaylistUI(params: ShowAutoplaylistUIParams): ShowAutoplaylistUIResult;

  /**
   * Report whether a playlist carries a lock, such as an autoplaylist's, and which operations the
   * lock blocks.
   * @zh 报告一个播放列表是否带锁，以及锁拦截哪些操作。自动播放列表就带有锁。
   * @effect read
   */
  getLockInfo(params: GetLockInfoParams): GetLockInfoResult;

  /**
   * Report whether a playlist carries a lock. An index past the last playlist fails with
   * `INVALID_INDEX`, a `playlistGuid` no playlist has with `NOT_FOUND`. Every failure to find the
   * playlist, and giving both keys or a malformed GUID, carries `isLocked` `false`.
   * @zh 报告一个播放列表是否带锁。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败，没有列表持有的 `playlistGuid` 以 `NOT_FOUND` 失败。找不到列表的各种失败，以及两个键都给或 GUID 格式不对，失败里都带 `isLocked` 为 `false`。
   */
  isLocked(params: IsLockedParams): IsLockedResult;

  /**
   * Lock a playlist: foobar2000 refuses the given operations on it, whoever requests them, until
   * `playlist.unlock` removes the lock or the user picks the playlist under View > WebView2 UI >
   * Unlock Playlist. The lock is kept across restarts. On a playlist that already carries this
   * lock, the new operations replace the old ones; a lock placed by another component fails with
   * `LOCKED`.
   * @zh 给播放列表加锁：在 `playlist.unlock` 解除，或用户在 视图 > WebView2 UI > 解锁播放列表 中选中它之前，无论由谁请求，foobar2000 都拒绝对它执行给出的操作。锁在重启后保留。列表已带这种锁时，新给的操作取代原来的；列表带其他组件的锁时以 `LOCKED` 失败。
   * @effect write
   * @idempotent
   */
  lock(params: LockParams): void;

  /**
   * Remove the lock that `playlist.lock` placed on a playlist. A playlist without a lock is left
   * as it is; a lock placed by another component fails with `LOCKED`.
   * @zh 解除 `playlist.lock` 给播放列表加的锁。列表没有锁时保持不变；锁由其他组件所加时以 `LOCKED` 失败。
   * @effect write
   * @idempotent
   */
  unlock(params: UnlockParams): void;

  /**
   * List the playlist columns that foobar2000 and the installed components define for the
   * Default UI playlist view.
   * @zh 列出 foobar2000 与已装组件为默认界面播放列表视图定义的列。
   * @effect read
   */
  getAvailableColumns(): GetAvailableColumnsResult;

  /**
   * Sort a playlist by a Title Formatting pattern, saving an undo point first. Fails with `LOCKED`
   * when the playlist blocks reordering, as `playlist.getLockInfo` reports, or its lock refuses
   * the change.
   * @zh 按 Title Formatting 模式给播放列表排序，事先保存撤销点。列表拦下重排（见 `playlist.getLockInfo`）或锁拒绝这次改动时以 `LOCKED` 失败。
   * @effect destructive
   * @idempotent
   */
  sort(params: SortParams): void;

  /**
   * Put a playlist's tracks in random order, saving an undo point first. Fails with `LOCKED` when
   * the playlist blocks reordering, as `playlist.getLockInfo` reports, or its lock refuses the
   * change.
   * @zh 把播放列表的曲目打乱成随机顺序，事先保存撤销点。列表拦下重排（见 `playlist.getLockInfo`）或锁拒绝这次改动时以 `LOCKED` 失败。
   * @effect destructive
   */
  shuffle(params: ShuffleParams): void;

  /**
   * Reverse the order of a playlist's tracks, saving an undo point first. Fails with `LOCKED` when
   * the playlist blocks reordering, as `playlist.getLockInfo` reports, or its lock refuses the
   * change.
   * @zh 反转播放列表中的曲目顺序，事先保存撤销点。列表拦下重排（见 `playlist.getLockInfo`）或锁拒绝这次改动时以 `LOCKED` 失败。
   * @effect destructive
   */
  reverse(params: ReverseParams): void;

  /**
   * Reorder a playlist's tracks, saving an undo point first: `newOrder[i]` is the current row of
   * the track that moves to row `i`. Fails with `LOCKED` when the playlist blocks reordering, as
   * `playlist.getLockInfo` reports, or its lock refuses the change, with `INVALID_PARAMS` for a
   * list whose length is not the track count or that names a row twice, and with `INVALID_INDEX`
   * for an entry past the last row.
   * @zh 重排播放列表的曲目，事先保存撤销点：`newOrder[i]` 是移到第 `i` 行的那首曲目的当前行号。列表拦下重排（见 `playlist.getLockInfo`）或锁拒绝这次改动时以 `LOCKED` 失败，长度与曲目数不同或同一行出现两次时以 `INVALID_PARAMS` 失败，某一项超出最后一行时以 `INVALID_INDEX` 失败。
   * @effect destructive
   */
  reorder(params: ReorderParams): ReorderResult;


  /**
   * Report how many tracks a playlist holds. An index past the last playlist, a `playlistGuid`
   * no playlist has, or no active playlist when both are omitted, reports `0` rather than
   * failing.
   * @zh 报告一个播放列表有多少首曲目。超出最后一个播放列表的索引、没有列表持有的 `playlistGuid`，或两者都省略且没有活动播放列表时，报告 `0` 而不是失败。
   */
  getTrackCount(params: GetTrackCountParams): GetTrackCountResult;

  /**
   * List the selected rows of a playlist.
   * @zh 列出播放列表中被选中的行。
   * @effect read
   */
  getSelection(params: GetSelectionParams): GetSelectionResult;

  /**
   * Select rows of a playlist. Rows past the last one are ignored; a negative row fails with
   * `INVALID_PARAMS`.
   * @zh 选中播放列表中的行。超出最后一行的行号忽略，负数行号以 `INVALID_PARAMS` 失败。
   * @effect write
   * @idempotent
   */
  setSelection(params: SetSelectionParams): SetSelectionResult;

  /**
   * Select every row of a playlist.
   * @zh 选中播放列表中的全部行。
   * @effect write
   * @idempotent
   */
  selectAll(params: SelectAllParams): void;

  /**
   * Clear the selection of a playlist.
   * @zh 清除播放列表中的选中。
   * @effect write
   * @idempotent
   */
  deselectAll(params: DeselectAllParams): void;

  /**
   * Remove rows from a playlist, saving an undo point first. Rows past the last one are ignored; a
   * negative row fails with `INVALID_PARAMS`. Fails with `LOCKED` when the playlist blocks removing
   * tracks, as `playlist.getLockInfo` reports, or its lock refuses the change.
   * @zh 从播放列表移除行，事先保存撤销点。超出最后一行的行号忽略，负数行号以 `INVALID_PARAMS` 失败。列表拦下删除曲目（见 `playlist.getLockInfo`）或锁拒绝这次改动时以 `LOCKED` 失败。
   * @effect destructive
   */
  removeTracks(params: RemoveTracksParams): RemoveTracksResult;

  /**
   * Remove the selected rows from a playlist, saving an undo point first. Fails with `LOCKED` when
   * the playlist blocks removing tracks, as `playlist.getLockInfo` reports, or its lock refuses the
   * change.
   * @zh 从播放列表移除选中的行，事先保存撤销点。列表拦下删除曲目（见 `playlist.getLockInfo`）或锁拒绝这次改动时以 `LOCKED` 失败。
   * @effect destructive
   */
  removeSelectedTracks(params: RemoveSelectedTracksParams): void;

  /**
   * Move the selected rows of a playlist by `delta` positions, saving an undo point first. When
   * `items` is specified, it replaces the current selection before moving, and the caller's own
   * selection is lost. Fails with `LOCKED` when the playlist blocks reordering, as
   * `playlist.getLockInfo` reports, or its lock refuses the change.
   * @zh 将播放列表中选中的曲目平移 `delta` 个位置，事先保存撤销点。若指定 `items`，移动前先用这些行替换现有选区，调用方原有的选区随之丢失。列表拦下重排（见 `playlist.getLockInfo`）或锁拒绝这次改动时以 `LOCKED` 失败。
   * @effect destructive
   */
  moveTracks(params: MoveTracksParams): MoveTracksResult;

  /**
   * Play a row of a playlist, as double-clicking it does. A row past the last one fails with
   * `INVALID_INDEX`. With `deferred`, `expectedVersion` is verified again before starting playback;
   * if rows changed in between, playback is skipped.
   * @zh 播放指定索引的播放列表曲目，效果与双击该行相同。索引超出范围以 `INVALID_INDEX` 失败。若传入 `deferred: true`，实际起播前将校验列表 `contentVersion` 与 `expectedVersion` 是否一致；若列表内容已变更则取消起播。
   * @effect write
   */
  playTrack(params: PlayTrackParams): void;

  /**
   * Move the focus of a playlist; the same operation as `playlist.setFocusedTrack` under its older
   * name.
   * @zh 移动播放列表的焦点；与 `playlist.setFocusedTrack` 是同一个操作，这是它的旧名字。
   */
  focusTrack(params: FocusTrackParams): void;

  /**
   * Report the focused row of a playlist; the same as `playlist.getFocusedTrack` under its older
   * name, except that a missing playlist fails instead of answering `index` `-1`: an index past
   * the last playlist with `INVALID_INDEX`, a `playlistGuid` no playlist has with `NOT_FOUND`,
   * and no active playlist when both are omitted with `NO_ACTIVE_ITEM`. On success `playlist` and
   * `playlistGuid` are always present.
   * @zh 报告播放列表的焦点行；与 `playlist.getFocusedTrack` 相同，这是它的旧名字，区别是列表不存在时失败而不是回答 `index` 为 `-1`：超出最后一个播放列表的索引以 `INVALID_INDEX` 失败，没有列表持有的 `playlistGuid` 以 `NOT_FOUND` 失败，两者都省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。成功时恒带 `playlist` 与 `playlistGuid`。
   */
  getFocusTrack(params: GetFocusTrackParams): GetFocusTrackResult;

  /**
   * Report the focused row of a playlist. An index past the last playlist, a `playlistGuid` no
   * playlist has, or no active playlist when both are omitted, reports `index` `-1` without
   * `playlist` and `playlistGuid` rather than failing.
   * @zh 报告播放列表的焦点行。超出最后一个播放列表的索引、没有列表持有的 `playlistGuid`，或两者都省略且没有活动播放列表时，报告 `index` 为 `-1` 且不带 `playlist` 与 `playlistGuid`，而不是失败。
   * @effect read
   */
  getFocusedTrack(params: GetFocusedTrackParams): GetFocusedTrackResult;

  /**
   * Move the focus of a playlist to a row, or remove it. A row past the last one fails with
   * `INVALID_INDEX`.
   * @zh 把播放列表的焦点移到一行，或去掉焦点。超出最后一行的行号以 `INVALID_INDEX` 失败。
   * @effect write
   * @idempotent
   */
  setFocusedTrack(params: SetFocusedTrackParams): void;

  /**
   * Insert tracks at a position of a playlist, saving an undo point first. Each entry of `handles`
   * is a path with an optional `|subsong:N` suffix, or `{ path, subsong }`; entries that are
   * neither, or that name nothing, are counted in `invalidCount`. When none is usable the call
   * fails with `NOT_FOUND`. Fails with `LOCKED` when the playlist blocks adding tracks, as
   * `playlist.getLockInfo` reports, or its lock refuses the change.
   * @zh 在播放列表的某个位置插入曲目，事先保存撤销点。`handles` 的每一项是路径（可带 `|subsong:N` 后缀）或 `{ path, subsong }`；两者都不是或指不到任何东西的项计入 `invalidCount`。一项都不可用时以 `NOT_FOUND` 失败。列表拦下添加曲目（见 `playlist.getLockInfo`）或锁拒绝这次改动时以 `LOCKED` 失败。
   * @effect write
   */
  insertTracks(params: InsertTracksParams): InsertTracksResult;

  /**
   * Append files, folders or URLs to a playlist, saving an undo point first. foobar2000 resolves
   * the batch as its own Add Files does: folders and playlist files are expanded, duplicates are
   * dropped and the rows are sorted by the user's incoming-item order, so they do not keep the
   * given order (`playlist.addPathsSequential` does). Entries longer than 2048 characters, and
   * entries that resolve to nothing, are counted in `invalidCount`. When nothing is added the call
   * fails with `NOT_FOUND`. Fails with `LOCKED` when the playlist blocks adding tracks, as
   * `playlist.getLockInfo` reports, or its lock refuses the change. foobar2000 can show a progress
   * dialog while it resolves the paths, and the playlist is looked up again afterwards: moved
   * meanwhile, the tracks still go into it and `playlist` in the result is its new index; removed
   * meanwhile, the call fails with `OPERATION_FAILED`.
   * @zh 把文件、文件夹或 URL 追加到播放列表，事先保存撤销点。foobar2000 按它自己的「添加文件」处理这批路径：展开文件夹与播放列表文件、去掉重复项，并按用户设置的新增项顺序排序，所以不保持传入顺序（要保序用 `playlist.addPathsSequential`）。超过 2048 个字符的项与解析不出任何曲目的项计入 `invalidCount`。一首都没加上时以 `NOT_FOUND` 失败。列表拦下添加曲目（见 `playlist.getLockInfo`）或锁拒绝这次改动时以 `LOCKED` 失败。foobar2000 解析路径时可能显示进度框，解析完会重新查找这张列表：期间被挪动，曲目照样加进它，结果里的 `playlist` 是它的新索引；期间被删掉，以 `OPERATION_FAILED` 失败。
   * @effect write
   */
  addPaths(params: AddPathsParams): AddPathsResult;

  /**
   * Append tracks to a playlist, saving an undo point first. `handles` takes the same entries as
   * `playlist.insertTracks`; when none is usable the call fails with `NOT_FOUND`. Fails with
   * `LOCKED` when the playlist blocks adding tracks, as `playlist.getLockInfo` reports, or its lock
   * refuses the change.
   * @zh 把曲目追加到播放列表，事先保存撤销点。`handles` 的项与 `playlist.insertTracks` 相同；一项都不可用时以 `NOT_FOUND` 失败。列表拦下添加曲目（见 `playlist.getLockInfo`）或锁拒绝这次改动时以 `LOCKED` 失败。
   * @effect write
   */
  addHandles(params: AddHandlesParams): AddHandlesResult;

  /**
   * Append paths to a playlist in the given order, saving an undo point first; a path that expands
   * to several tracks (a folder, a cue sheet) keeps its place. Entries longer than 2048 characters,
   * and entries that resolve to nothing, are skipped. Fails with `LOCKED` when the playlist blocks
   * adding tracks, as `playlist.getLockInfo` reports, or its lock refuses the change. A playlist
   * moved or removed while the paths are resolved is handled as in `playlist.addPaths`.
   * @zh 按传入顺序把路径追加到播放列表，事先保存撤销点；展开成多首曲目的路径（文件夹、cue）占住它自己的位置。超过 2048 个字符的项与解析不出任何曲目的项跳过。列表拦下添加曲目（见 `playlist.getLockInfo`）或锁拒绝这次改动时以 `LOCKED` 失败。解析路径期间列表被挪动或删掉时，处理同 `playlist.addPaths`。
   * @effect write
   */
  addPathsSequential(params: AddPathsSequentialParams): AddPathsSequentialResult;

  /**
   * Append stream URLs and `|subsong:N` tracks first, then files and folder contents in input
   * order, including duplicates. foobar2000 reads chapters and subsongs as in Add Files and
   * honors “Present chapters/subsongs as separate playlist items” (foobar2000 2.26+).
   * The call returns a receipt after insertion. Playlist files (`.pls`, `.m3u`, `.cue`, etc.)
   * expand in the background. Match `playlist:addComplete` by `operationId`.
   * Fails with `LOCKED` if the playlist blocks additions or `INVALID_PARAMS` if no path qualifies.
   * @zh 先加入流媒体直链和 `|subsong:N` 指定的曲目，再按传入顺序加入文件与文件夹中的曲目，保留重复项。章节和子曲目的处理与 foobar2000「添加文件」一致，遵循“Present chapters/subsongs as separate playlist items”设置（foobar2000 2.26 起）。加入后返回回执，再在后台展开播放列表文件（`.pls`、`.m3u`、`.cue` 等）。按 `operationId` 匹配 `playlist:addComplete`。列表禁止添加时返回 `LOCKED`，没有可受理的路径时返回 `INVALID_PARAMS`。
   */
  addPathsAsync(params: AddPathsAsyncParams): AddPathsAsyncResult;

  /**
   * Replace the playlist in the order of `paths`, activate it and play or focus `playIndex`.
   * Duplicates are kept, as in `playlist.addPathsSequential`. By default the host stops playback
   * first. Set `stopFirst` to `false` to skip that step.
   * If the lock blocks removal or insertion, the call fails with `LOCKED` before any change.
   * If clearing fails with `LOCKED`, the tracks remain but playback may have stopped.
   * The host saves an undo point and clears the playlist before resolving paths. It skips entries
   * over 2048 characters and paths that yield no tracks. If no tracks resolve, the call fails
   * with `NOT_FOUND` and the playlist stays empty. If the playlist moves during resolution, it
   * remains the target. Removing it causes `OPERATION_FAILED`. If a lock refuses insertion after
   * the clear, the call fails with `LOCKED` and the playlist stays empty.
   * @zh 按 `paths` 的顺序替换播放列表内容，激活列表并播放或聚焦 `playIndex` 指定的行。与 `playlist.addPathsSequential` 一样保留重复项。默认先停止播放，设为 `stopFirst: false` 可跳过这一步。若锁禁止删除或添加曲目，调用在任何改动前以 `LOCKED` 失败。若锁在清空时拒绝操作，调用以 `LOCKED` 失败，原曲目保留，但播放可能已经停止。宿主先保存撤销点并清空列表，再解析路径。超过 2048 个字符或无法解析出曲目的路径会被跳过。若未解析出任何曲目，调用以 `NOT_FOUND` 失败，列表保持为空。解析期间列表移动后仍是操作目标。若列表已删除，调用以 `OPERATION_FAILED` 失败。若清空后锁拒绝添加曲目，调用以 `LOCKED` 失败，列表保持为空
   * @effect destructive
   */
  replaceAllAndPlay(params: ReplaceAllAndPlayParams): ReplaceAllAndPlayResult;

  /**
   * A page of a playlist's rows. Without `fields` each row is a whole playlist row with the play
   * statistics foo_playcount provides; `fields` narrows every row to the named keys, from the list
   * `library.query` takes, and always keeps `index`. A playlist index past the last one, a
   * `playlistGuid` no playlist has, and no active playlist when both are omitted, answer an
   * empty page.
   * @zh 播放列表的一页行。不带 `fields` 时每行是完整的播放列表行，并带上 foo_playcount 提供的播放统计；`fields` 把每行收窄到点名的键（可用的名字与 `library.query` 相同），`index` 总会保留。播放列表索引超出最后一个、没有列表持有的 `playlistGuid`，以及两者都省略且没有活动播放列表时，回答一个空页。
   * @effect read
   */
  getTracks(params: GetTracksParams): GetTracksResult;

  /**
   * The selected rows of a playlist in playlist order, without the play statistics. An index past
   * the last playlist fails with `INVALID_INDEX`, a `playlistGuid` no playlist has with
   * `NOT_FOUND`; with both omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`.
   * Each of these failures, and giving both keys or a malformed GUID, carries an empty `tracks`.
   * @zh 播放列表里选中的行，按列表顺序，不带播放统计。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败，没有列表持有的 `playlistGuid` 以 `NOT_FOUND` 失败；两者都省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。这些失败，以及两个键都给或 GUID 格式不对，都带空的 `tracks`。
   * @effect read
   */
  getSelectedTracks(params: GetSelectedTracksParams): GetSelectedTracksResult;

  /**
   * Split a whole playlist into runs of adjacent rows whose group key is equal, with ASCII letters
   * compared case-insensitively; a second pattern sub-groups each run. Rows are never reordered and
   * only the run boundaries come back, so the answer grows with the number of runs, not of rows.
   * Keys are evaluated off the main thread. More than two patterns, an empty pattern or one that
   * fails to compile fails with `INVALID_PARAMS`, the last two with `details.pattern` giving its
   * position. An index past the last playlist fails with `INVALID_INDEX` and `details.playlist`
   * giving the index asked for, a `playlistGuid` no playlist has with `NOT_FOUND` and
   * `details.playlistGuid`; with both omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`. An error while the keys are evaluated fails with `OPERATION_FAILED`, the
   * failure carrying an empty `runs` and `total` `0`.
   * @zh 把整个播放列表切成相邻且分组键相等的若干游程，ASCII 字母不区分大小写；第二个模式在每个游程内再分组。不会重排行，只回游程边界，所以回答随游程数而不是行数增长。分组键在主线程之外求值。多于两个模式、空模式或编译失败的模式以 `INVALID_PARAMS` 失败，后两者带 `details.pattern` 指出位置。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败并以 `details.playlist` 带回请求的索引，没有列表持有的 `playlistGuid` 以 `NOT_FOUND` 失败并带 `details.playlistGuid`；两者都省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。求分组键时出错以 `OPERATION_FAILED` 失败，失败里带空的 `runs` 与为 `0` 的 `total`。
   */
  getGroupRuns(params: GetGroupRunsParams): GetGroupRunsResult;

  /**
   * The rows of a playlist whose tracks match a foobar2000 query, in playlist order, in one call
   * however long the playlist is; read the rows themselves with `playlist.getTracksAt`. The query
   * takes the Media Library search syntax without `SORT BY`. A query the parser rejects fails with
   * `INVALID_PARAMS` and `details.param` `query`, and so does one carrying `SORT BY`; many
   * malformed queries are not rejected but simply match nothing. An index past the last playlist
   * fails with `INVALID_INDEX`, a `playlistGuid` no playlist has with `NOT_FOUND`, and with both
   * omitted and no active playlist the call fails with `NO_ACTIVE_ITEM`. The answer is a snapshot
   * taken on the main thread: editing the playlist or a track's tags can change it, and so can the
   * passing of time for a query such as `%added% DURING LAST 2 WEEKS`, which no event announces.
   * @zh 播放列表里曲目符合 foobar2000 查询的行，按列表顺序；不管列表多长都只要一次调用，各行本身用 `playlist.getTracksAt` 读取。查询用媒体库搜索的语法，不收 `SORT BY`。解析器拒绝的查询以 `INVALID_PARAMS` 失败并带 `details.param` 为 `query`，带 `SORT BY` 的同样如此；很多畸形查询并不会被拒绝，只是什么也匹配不到。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败，没有列表持有的 `playlistGuid` 以 `NOT_FOUND` 失败，两者都省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。回答是在主线程上取的快照：改动这张列表或曲目的标签都可能改变它，`%added% DURING LAST 2 WEEKS` 这类查询还会随时间变化，这一种没有事件通知。
   * @effect read
   */
  getMatchingRows(params: GetMatchingRowsParams): GetMatchingRowsResult;

  /**
   * Rows of a playlist picked by row number, in the order given, such as the rows
   * `playlist.getMatchingRows` answers, which need not be adjacent. Each row is shaped as in
   * `playlist.getTracks` and carries its `index`; a row past the last one is skipped, and duplicate
   * indices are returned multiple times. A playlist index past the last one, a `playlistGuid` that matches no playlist,
   * or an omitted playlist with no active playlist returns an empty result set.
   * @zh 按行号数组获取播放列表曲目，保持传入顺序，例如 `playlist.getMatchingRows` 返回的、不一定相邻的行。每行格式与 `playlist.getTracks` 相同并包含 `index` 字段；超出有效范围的行号将被忽略，重复指定的行号重复返回。若播放列表索引超出范围、指定的 `playlistGuid` 不存在，或未指定列表且当前无活动列表，均返回空结果。
   * @effect read
   */
  getTracksAt(params: GetTracksAtParams): GetTracksAtResult;
}

export interface Events {
  /**
   * Tracks were inserted into a playlist. The JIT queue's hidden playlist sends nothing.
   * @zh 曲目插入了某个播放列表。JIT 队列的隐藏播放列表不发。
   * @delivery broadcast
   */
  itemsAdded: ItemsAddedPayload;

  /**
   * Tracks were removed from a playlist. The JIT queue's hidden playlist sends nothing.
   * @zh 曲目从某个播放列表里移除了。JIT 队列的隐藏播放列表不发。
   * @delivery broadcast
   */
  itemsRemoved: ItemsRemovedPayload;

  /**
   * A playlist's tracks were reordered. The JIT queue's hidden playlist sends nothing.
   * @zh 某个播放列表的曲目顺序变了。JIT 队列的隐藏播放列表不发。
   * @delivery broadcast
   */
  itemsReordered: ItemsReorderedPayload;

  /**
   * The selection in a playlist changed; read it with `playlist.getSelection`. The JIT queue's
   * hidden playlist sends nothing.
   * @zh 某个播放列表的选择变了，用 `playlist.getSelection` 读取。JIT 队列的隐藏播放列表不发。
   * @delivery broadcast
   */
  selectionChanged: SelectionChangedPayload;

  /**
   * The focused row of a playlist moved. The JIT queue's hidden playlist sends nothing.
   * @zh 某个播放列表的焦点行移动了。JIT 队列的隐藏播放列表不发。
   * @delivery broadcast
   */
  focusChanged: FocusChangedPayload;

  /**
   * Tracks of a playlist were replaced in place by other tracks. The JIT queue's hidden playlist
   * sends nothing.
   * @zh 某个播放列表的曲目被原位换成了别的曲目。JIT 队列的隐藏播放列表不发。
   * @delivery broadcast
   */
  itemsReplaced: ItemsReplacedPayload;

  /**
   * A playlist was created.
   * @zh 新建了一个播放列表。
   * @delivery broadcast
   */
  created: CreatedPayload;

  /**
   * One or more playlists were removed.
   * @zh 移除了一个或多个播放列表。
   * @delivery broadcast
   */
  removed: RemovedPayload;

  /**
   * The playlists were reordered.
   * @zh 播放列表的顺序变了。
   * @delivery broadcast
   */
  reordered: ReorderedPayload;

  /**
   * The active playlist changed.
   * @zh 活动播放列表变了。
   * @delivery broadcast
   */
  activated: ActivatedPayload;

  /**
   * A playlist was renamed.
   * @zh 某个播放列表改了名。
   * @delivery broadcast
   */
  renamed: RenamedPayload;

  /**
   * A lock was put on a playlist or taken off it.
   * @zh 某个播放列表加上或去掉了锁。
   * @delivery broadcast
   */
  lockChanged: LockChangedPayload;

  /**
   * A playlist's `canUndo` or `canRedo` changed. The host checks after each change to the
   * playlist's tracks, including changes made by foobar2000 or other components, and sends this
   * event after the events for those changes.
   * @zh 播放列表的 `canUndo` 或 `canRedo` 发生了变化。宿主在列表曲目每次变动后检查，包括 foobar2000 或其他组件造成的变动。本事件在这些变动的事件之后发出。
   * @delivery broadcast
   */
  undoStateChanged: UndoStateChangedPayload;

  /**
   * An accepted native autoplaylist editor call returned or failed. Sent at most once per
   * operation, only to its original document; navigation or destruction discards delivery.
   * `success` reports the native call, not saved changes, cancellation, or the editor's lifetime.
   * @zh 已受理的自动列表原生编辑器调用已返回或失败。每个操作至多发一次，只投递给原调用文档；导航或销毁后丢弃。`success` 只描述原生调用，不表示保存、取消或编辑器生命周期。
   * @delivery caller
   */
  autoplaylistUIResult: AutoplaylistUIResultPayload;

  /**
   * A managed autoplaylist's configuration changed, including observed changes to its keep-sorted
   * flag. Read the new snapshot with getAutoplaylistConfig. This is not a track-content revision
   * or a persistence notification, and is not emitted for external providers.
   * @zh 本组件管理的智能列表配置已变化，包括观察到的保持排序标志变化。用 getAutoplaylistConfig 重读快照。这不是曲目内容版本或写盘通知，不为外部提供者发送。
   * @delivery broadcast
   */
  autoplaylistConfigChanged: AutoplaylistConfigChangedPayload;

  /**
   * foobar2000 reported that its default playlist format changed.
   * @zh foobar2000 报告它的默认播放列表格式变了。
   * @delivery broadcast
   */
  defaultFormatChanged: void;

  /**
   * Reports the outcome of `playlist.addPathsAsync` after the receipt and any playlist file
   * expansion. Calls that return an error emit no event.
   * @zh `playlist.addPathsAsync` 返回回执后报告添加结果。如有播放列表文件，等展开结束后再发送。调用返回错误时不发送。
   * @delivery broadcast
   */
  addComplete: AddCompletePayload;
}

/**
 * One playlist row: the shared track fields plus the row number and two more tags.
 * @zh 播放列表的一行：共用的曲目字段，加上行号与另外两个标签。
 */
interface PlaylistTrack extends Track {
  /**
   * Row in the playlist, from `0`.
   * @zh 在播放列表中的行号，从 `0` 起。
   */
  index: Int;
  /**
   * Every COMPOSER value joined with `", "`; empty when untagged.
   * @zh 全部 COMPOSER 值用 `", "` 连接；没有标签时为空。
   */
  composer: string;
  /**
   * First COMMENT value; empty when untagged.
   * @zh 第一个 COMMENT 值；没有标签时为空。
   */
  comment: string;
  /**
   * `%play_count%` from foo_playcount; absent when it gives no number, and on rows of
   * `playlist.getSelectedTracks` or of a `fields` request.
   * @zh foo_playcount 的 `%play_count%`；它给不出数字时不出现，`playlist.getSelectedTracks` 的行与带 `fields` 的请求的行里也不出现。
   */
  playCount?: Int;
  /**
   * `%first_played%` as foo_playcount formats it; absent when empty, on rows of
   * `playlist.getSelectedTracks` and on rows of a `fields` request.
   * @zh foo_playcount 格式化的 `%first_played%`；为空时不出现，`playlist.getSelectedTracks` 的行与带 `fields` 的请求的行里也不出现。
   */
  firstPlayed?: string;
  /**
   * `%last_played%` as foo_playcount formats it; absent when empty, on rows of
   * `playlist.getSelectedTracks` and on rows of a `fields` request.
   * @zh foo_playcount 格式化的 `%last_played%`；为空时不出现，`playlist.getSelectedTracks` 的行与带 `fields` 的请求的行里也不出现。
   */
  lastPlayed?: string;
  /**
   * `%added%` as foo_playcount formats it; absent when empty, on rows of
   * `playlist.getSelectedTracks` and on rows of a `fields` request.
   * @zh foo_playcount 格式化的 `%added%`；为空时不出现，`playlist.getSelectedTracks` 的行与带 `fields` 的请求的行里也不出现。
   */
  added?: string;
  /**
   * Named Title Formatting columns; present only when `formats` was requested.
   * @zh 命名 Title Formatting 求值结果字典；仅在调用显式指定 `formats` 参数时返回。
   */
  formats?: Record<string, string>;
}

/**
 * One run of adjacent rows sharing a group key.
 * @zh 分组键相同的一段相邻行。
 */
interface PlaylistGroupRun {
  /**
   * First row of the run.
   * @zh 游程的第一行。
   */
  start: Int;
  /**
   * Rows in the run.
   * @zh 游程的行数。
   */
  count: Int;
  /**
   * The group key as the first row of the run spells it.
   * @zh 分组键，取游程第一行的写法。
   */
  key: string;
  /**
   * Second-level runs inside this one; present only when two patterns were provided.
   * @zh 当前游程内的二级子分组游程；仅在指定两个分组模式时返回。
   */
  sub?: PlaylistGroupSubRun[];
}

/**
 * One second-level run. `start` is a row of the playlist, not an offset within the parent run.
 * @zh 一个第二级游程。`start` 是播放列表的行号，不是在上级游程内的偏移。
 */
interface PlaylistGroupSubRun {
  /**
   * First row of the run.
   * @zh 游程的第一行。
   */
  start: Int;
  /**
   * Rows in the run.
   * @zh 游程的行数。
   */
  count: Int;
  /**
   * The second-level key as the first row of the run spells it.
   * @zh 第二级分组键，取游程第一行的写法。
   */
  key: string;
}

/**
 * One entry of the playlist list.
 * @zh 播放列表清单中的一项。
 */
interface PlaylistInfo {
  /**
   * Position in the playlist list, from `0`.
   * @zh 在播放列表清单中的位置，从 `0` 起。
   */
  index: Int;
  guid: ReportedPlaylistGuid;
  /**
   * Playlist name.
   * @zh 播放列表名称。
   */
  name: string;
  /**
   * Number of tracks.
   * @zh 曲目数。
   */
  trackCount: Int;
  /**
   * Whether this is the active playlist.
   * @zh 是否为活动播放列表。
   */
  isActive: boolean;
  /**
   * Whether this is the playing playlist.
   * @zh 是否为正在播放的播放列表。
   */
  isPlaying: boolean;
  /**
   * Whether the playlist carries a lock.
   * @zh 播放列表是否带锁。
   */
  isLocked: boolean;
  /**
   * Whether the playlist allows reordering its tracks: `reorder` is absent from its
   * `blockedOperations` in `playlist.getLockInfo`. `true` when it carries no lock.
   * @zh 播放列表是否允许重排曲目，即 `playlist.getLockInfo` 的 `blockedOperations` 里没有 `reorder`。不带锁时为 `true`。
   */
  canReorder: boolean;
  /**
   * Whether the playlist is an autoplaylist, as `playlist.isAutoplaylist` reports it.
   * @zh 是否为自动播放列表，口径同 `playlist.isAutoplaylist`。
   */
  isAutoplaylist: boolean;
}

/**
 * A playlist column the Default UI playlist view offers.
 * @zh 默认界面播放列表视图提供的一列。
 */
interface PlaylistColumnDefinition {
  /**
   * Column GUID, written as `XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX` in upper case without braces,
   * unlike a playlist GUID.
   * @zh 列的 GUID，写成大写、不带花括号的 `XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX`，与播放列表 GUID 的写法不同。
   */
  id: string;
  /**
   * Display name.
   * @zh 显示名称。
   */
  name: string;
  /**
   * Title Formatting pattern of the cell text.
   * @zh 单元格文字的 Title Formatting 模式。
   */
  pattern: string;
  /**
   * Alignment of the cell text.
   * @zh 单元格文字的对齐方式。
   */
  alignment: 'left' | 'right' | 'center';
  /**
   * Whether the column holds numbers.
   * @zh 该列是否为数字。
   */
  numeric: boolean;
  /**
   * Title Formatting pattern used to sort by this column; absent when sorting uses `pattern`.
   * @zh 按该列排序时使用的 Title Formatting 模式；排序使用 `pattern` 时不出现。
   */
  sortPattern?: string;
}

interface GetCountResult {
  /**
   * Number of playlists.
   * @zh 播放列表个数。
   */
  count: Int;
}

interface GetAllResult {
  /**
   * Every playlist, in playlist order.
   * @zh 全部播放列表，按顺序。
   */
  playlists: PlaylistInfo[];
  /**
   * Number of entries in `playlists`.
   * @zh `playlists` 的条目数。
   */
  count: Int;
}

interface GetActiveResult {
  /**
   * Whether there is an active playlist.
   * @zh 是否有活动播放列表。
   */
  found: boolean;
  /**
   * Index of the active playlist.
   * @zh 活动播放列表的索引。
   */
  index?: Int;
  guid?: ReportedPlaylistGuid;
  /**
   * Its name.
   * @zh 它的名称。
   */
  name?: string;
  /**
   * Number of tracks.
   * @zh 曲目数。
   */
  trackCount?: Int;
  /**
   * Always `true` here.
   * @zh 这里总是 `true`。
   */
  isActive?: boolean;
  /**
   * Whether it is also the playing playlist.
   * @zh 它是否同时是正在播放的播放列表。
   */
  isPlaying?: boolean;
  /**
   * Whether it carries a lock.
   * @zh 它是否带锁。
   */
  isLocked?: boolean;
  /**
   * Whether it allows reordering its tracks: `reorder` is absent from its `blockedOperations` in
   * `playlist.getLockInfo`. `true` when it carries no lock.
   * @zh 它是否允许重排曲目，即 `playlist.getLockInfo` 的 `blockedOperations` 里没有 `reorder`。不带锁时为 `true`。
   */
  canReorder?: boolean;
  /**
   * Total length of its tracks in seconds; tracks of unknown length count as `0`.
   * @zh 曲目总时长，单位秒；时长未知的曲目按 `0` 计。
   */
  duration?: number;
}

interface SetActiveParams {
  /**
   * Index of the playlist to activate. Give this or `playlistGuid`; with neither the call fails
   * with `INVALID_PARAMS`.
   * @zh 要设为活动的播放列表的索引。给它或 `playlistGuid` 之一；两个都没给时以 `INVALID_PARAMS` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface GetPlayingResult {
  /**
   * Whether there is a playing playlist.
   * @zh 是否有正在播放的播放列表。
   */
  found: boolean;
  /**
   * Index of the playing playlist.
   * @zh 正在播放的播放列表的索引。
   */
  index?: Int;
  guid?: ReportedPlaylistGuid;
  /**
   * Its name.
   * @zh 它的名称。
   */
  name?: string;
  /**
   * Number of tracks.
   * @zh 曲目数。
   */
  trackCount?: Int;
  /**
   * Whether it is also the active playlist.
   * @zh 它是否同时是活动播放列表。
   */
  isActive?: boolean;
  /**
   * Always `true` here.
   * @zh 这里总是 `true`。
   */
  isPlaying?: boolean;
  /**
   * Whether it carries a lock.
   * @zh 它是否带锁。
   */
  isLocked?: boolean;
  /**
   * Whether it allows reordering its tracks: `reorder` is absent from its `blockedOperations` in
   * `playlist.getLockInfo`. `true` when it carries no lock.
   * @zh 它是否允许重排曲目，即 `playlist.getLockInfo` 的 `blockedOperations` 里没有 `reorder`。不带锁时为 `true`。
   */
  canReorder?: boolean;
  /**
   * Total length of its tracks in seconds; tracks of unknown length count as `0`.
   * @zh 曲目总时长，单位秒；时长未知的曲目按 `0` 计。
   */
  duration?: number;
}

interface CreateParams {
  /**
   * If omitted, the host tries `New Playlist`, `New Playlist (2)`, `New Playlist (3)` and so on
   * until it finds an unused name, ignoring case. You can pass an empty string or reuse a name.
   * @zh 省略时，宿主依次尝试 `New Playlist`、`New Playlist (2)`、`New Playlist (3)` 等，取第一个未使用的名称，比较时不区分大小写。可显式传入空字符串或已有名称。
   */
  name?: string;
  /**
   * Where to insert it in the playlist list; omitted, at the end.
   * @zh 插入到播放列表清单中的位置；省略时放在末尾。
   * @minimum 0
   */
  position?: Int;
}

interface CreateResult {
  /**
   * Index of the new playlist.
   * @zh 新播放列表的索引。
   */
  index: Int;
  guid: ReportedPlaylistGuid;
}

interface RemoveParams {
  /**
   * Index of the playlist to delete; omitted, the active playlist. An index past the last
   * playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails
   * with `NO_ACTIVE_ITEM`.
   * @zh 要删除的播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface RenameParams {
  /**
   * Index of the playlist to rename. An index past the last playlist fails with `INVALID_INDEX`.
   * Give this or `playlistGuid`; with neither the call fails with `INVALID_PARAMS`.
   * @zh 要重命名的播放列表的索引。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败。给它或 `playlistGuid` 之一；两个都没给时以 `INVALID_PARAMS` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * New name.
   * @zh 新名称。
   */
  name: string;
}

interface ClearParams {
  /**
   * Index of the playlist to empty; omitted, the active playlist. An index past the last playlist
   * fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 要清空的播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface ClearResult {
  /**
   * Index of the playlist.
   * @zh 播放列表的索引。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Number of tracks it held before.
   * @zh 清空前的曲目数。
   */
  clearedCount: Int;
  /**
   * Number of tracks left; `0` on success.
   * @zh 剩下的曲目数；成功时为 `0`。
   */
  remainingCount: Int;
}

interface DuplicateParams {
  /**
   * Index of the playlist to copy; omitted, the active playlist. An index past the last playlist
   * fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 要复制的播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * Name of the copy; omitted or empty, the original name followed by ` (Copy)`.
   * @zh 副本的名称；省略或为空时为原名称后加 ` (Copy)`。
   */
  name?: string;
}

interface DuplicateResult {
  /**
   * Index of the copy.
   * @zh 副本的索引。
   */
  index: Int;
  /**
   * Index of the playlist that was copied.
   * @zh 被复制的播放列表的索引。
   */
  sourcePlaylist: Int;
  /**
   * GUID of the playlist that was copied, as `playlistGuid` takes it.
   * @zh 被复制的播放列表的 GUID，写法与 `playlistGuid` 接受的一致。
   */
  sourcePlaylistGuid: ReportedPlaylistGuid;
  /**
   * Index of the copy; the same as `index`.
   * @zh 副本的索引；与 `index` 相同。
   */
  newPlaylist: Int;
  /**
   * GUID of the copy, as `playlistGuid` takes it.
   * @zh 副本的 GUID，写法与 `playlistGuid` 接受的一致。
   */
  guid: ReportedPlaylistGuid;
  /**
   * Name of the copy.
   * @zh 副本的名称。
   */
  name: string;
  /**
   * Number of tracks copied.
   * @zh 复制的曲目数。
   */
  trackCount: Int;
}

interface ReorderPlaylistsParams {
  /**
   * For each new position, the current index of the playlist that goes there; every playlist
   * exactly once.
   * @zh 每个新位置上放的那个播放列表的当前索引；每个播放列表恰好出现一次。
   * @minimum 0
   */
  newOrder?: Int[];
  /**
   * For each new position, the `guid` of the playlist that goes there, as `playlist.getAll`
   * reports it; every playlist exactly once.
   * @zh 每个新位置上放的那个播放列表的 `guid`（取 `playlist.getAll` 报告的值）；每个播放列表恰好出现一次。
   */
  newOrderGuids?: PlaylistGuid[];
}

interface ReorderPlaylistsResult {
  /**
   * Number of playlists.
   * @zh 播放列表个数。
   */
  count: Int;
}

interface UndoParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface RedoParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface GetUndoStateParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface GetUndoStateResult {
  /**
   * Index of the playlist.
   * @zh 播放列表的索引。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Whether the playlist has a change to undo.
   * @zh 播放列表是否有可撤销的改动。
   */
  canUndo: boolean;
  /**
   * Whether the playlist has a change to redo.
   * @zh 播放列表是否有可重做的改动。
   */
  canRedo: boolean;
}

interface IsAutoplaylistParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface IsAutoplaylistResult {
  /**
   * Index of the playlist.
   * @zh 播放列表的索引。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Whether it is an autoplaylist.
   * @zh 它是否为自动播放列表。
   */
  isAutoplaylist: boolean;
  /**
   * Name of the playlist's lock, present when it carries a named lock without an
   * autoplaylist-manager client, whether or not the lock makes it count as an autoplaylist.
   * @zh 播放列表没有 autoplaylist manager client 且带有具名锁时返回锁名，不论这把锁是否使它符合自动列表识别规则。
   */
  lockName?: string;
}

interface CreateManagedAutoplaylistParams {
  /**
   * If omitted, the host tries `New Autoplaylist`, `New Autoplaylist (2)`, `New Autoplaylist (3)`
   * and so on until it finds an unused name, ignoring case. You can pass an empty string or reuse
   * a name. Names are limited to 65536 UTF-8 bytes and cannot contain NUL.
   * @zh 省略时，宿主依次尝试 `New Autoplaylist`、`New Autoplaylist (2)`、`New Autoplaylist (3)` 等，取第一个未使用的名称，比较时不区分大小写。可显式传入空字符串或已有名称。名称最多 65536 个 UTF-8 字节，不含 NUL。
   */
  name?: string;
  /**
   * foobar2000 library query, at most 65536 UTF-8 bytes. Blank text and NUL are rejected.
   * @zh foobar2000 媒体库查询，最多 65536 个 UTF-8 字节；拒绝空白文本和 NUL。
   */
  query: string;
  /**
   * Independent Title Formatting sort. Empty uses the query's sorting or the host default.
   * A nonempty value conflicts with explicit SORT BY in the query. At most 65536 UTF-8 bytes, without NUL.
   * @zh 独立的 Title Formatting 排序。空值使用查询内排序或宿主默认顺序。非空值不能与查询内显式 SORT BY 并用。最多 65536 个 UTF-8 字节，不含 NUL。
   * @default ""
   */
  sort?: string;
  /**
   * Keep tracks sorted and prevent manual reordering.
   * @zh 持续保持排序，并禁止手动调整曲目顺序。
   * @default false
   */
  keepSorted?: boolean;
}

interface GetAutoplaylistConfigParams {
  /**
   * Playlist index; required unless playlistGuid is given. No active-playlist default.
   * @zh 播放列表序号；未传 playlistGuid 时必填，不默认使用活动列表。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface SetAutoplaylistConfigParams {
  /**
   * Playlist index; required unless playlistGuid is given. No active-playlist default.
   * @zh 播放列表序号；未传 playlistGuid 时必填，不默认使用活动列表。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * Opaque revision from the most recent configuration snapshot. Invalid after restart or provider replacement.
   * @zh 最近配置快照中的不透明版本，重启或替换提供者后失效。
   */
  expectedRevision: string;
  /**
   * New query, at most 65536 UTF-8 bytes. Blank text and NUL are rejected; omitted keeps the query.
   * @zh 新查询，最多 65536 个 UTF-8 字节；拒绝空白文本和 NUL，省略时保留查询。
   */
  query?: string;
  /**
   * New independent sort; empty clears it, omitted keeps it. Conflicts with query SORT BY when nonempty.
   * At most 65536 UTF-8 bytes, without NUL.
   * @zh 新独立排序；空值清除，省略时保留。非空时不能与查询内 SORT BY 并用。最多 65536 个 UTF-8 字节，不含 NUL。
   */
  sort?: string;
  /**
   * New keep-sorted setting; omitted keeps the current manager flag.
   * @zh 新的保持排序设置，省略时保留 manager 当前标志。
   */
  keepSorted?: boolean;
}

interface AutoplaylistConfigResult {
  playlistGuid: ReportedPlaylistGuid;
  /**
   * The provider's query text, unchanged.
   * @zh 提供者持有的查询原文。
   */
  query: string;
  /**
   * Independent sort text, unchanged; query-embedded sorting remains in query.
   * @zh 独立排序原文；查询内的排序仍保留在 query 中。
   */
  sort: string;
  /**
   * Current keep-sorted flag read from the autoplaylist manager.
   * @zh 从 autoplaylist manager 读取的当前保持排序标志。
   */
  keepSorted: boolean;
  /**
   * Opaque configuration revision, scoped to this provider instance. Not a track-content version.
   * @zh 当前提供者实例内的不透明配置版本，不是曲目内容版本。
   */
  revision: string;
}

interface AutoplaylistConfigChangedPayload {
  playlistGuid: ReportedPlaylistGuid;
  /**
   * The observed configuration revision. Re-read the configuration before editing.
   * @zh 观察到的配置版本，编辑前应重新读取配置。
   */
  revision: string;
}

interface CreateAutoplaylistParams {
  /**
   * If omitted, the host tries `New Autoplaylist`, `New Autoplaylist (2)`, `New Autoplaylist (3)`
   * and so on until it finds an unused name, ignoring case. You can pass an empty string or reuse a name.
   * @zh 省略时，宿主依次尝试 `New Autoplaylist`、`New Autoplaylist (2)`、`New Autoplaylist (3)` 等，取第一个未使用的名称，比较时不区分大小写。可显式传入空字符串或已有名称。
   */
  name?: string;
  /**
   * Library query that selects the tracks, in foobar2000's query syntax.
   * @zh 选出曲目的媒体库查询，使用 foobar2000 的查询语法。
   * @minLength 1
   */
  query: string;
  /**
   * Title Formatting pattern to sort the results by. When set, it overrides a `SORT BY` clause in
   * `query`. When empty, the results follow that clause, or library order if there is none. For
   * descending order, write `SORT DESCENDING BY <pattern>` in `query` and leave this empty.
   * @zh 结果的排序依据，Title Formatting 模式。非空时取代 `query` 里的 `SORT BY` 子句。为空时按该子句排序，没有子句时按媒体库顺序。要降序，在 `query` 里写 `SORT DESCENDING BY <模式>`，本字段留空。
   * @default ""
   */
  sort?: string;
  /**
   * Keep the playlist sorted by `sort`: when set, the user cannot reorder its tracks.
   * @zh 让播放列表始终按 `sort` 排序：设置后用户不能手动调整曲目顺序。
   * @default false
   */
  keepSorted?: boolean;
}

interface CreateAutoplaylistResult {
  /**
   * Index of the new playlist.
   * @zh 新播放列表的索引。
   */
  index: Int;
  /**
   * Index of the new playlist; the same as `index`.
   * @zh 新播放列表的索引；与 `index` 相同。
   */
  playlist: Int;
  guid: ReportedPlaylistGuid;
  /**
   * Name of the new playlist.
   * @zh 新播放列表的名称。
   */
  name: string;
  /**
   * The query, as given.
   * @zh 查询语句，原样返回。
   */
  query: string;
}

interface ConvertToAutoplaylistParams {
  /**
   * Index of the playlist to convert; omitted, the active playlist. An index past the last
   * playlist fails with `INVALID_INDEX`; with this omitted and no active playlist the call fails
   * with `NO_ACTIVE_ITEM`.
   * @zh 要转换的播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * Library query that selects the tracks, in foobar2000's query syntax.
   * @zh 选出曲目的媒体库查询，使用 foobar2000 的查询语法。
   * @minLength 1
   */
  query: string;
  /**
   * Title Formatting pattern to sort the results by. When set, it overrides a `SORT BY` clause in
   * `query`. When empty, the results follow that clause, or library order if there is none. For
   * descending order, write `SORT DESCENDING BY <pattern>` in `query` and leave this empty.
   * @zh 结果的排序依据，Title Formatting 模式。非空时取代 `query` 里的 `SORT BY` 子句。为空时按该子句排序，没有子句时按媒体库顺序。要降序，在 `query` 里写 `SORT DESCENDING BY <模式>`，本字段留空。
   * @default ""
   */
  sort?: string;
  /**
   * Keep the playlist sorted by `sort`: when set, the user cannot reorder its tracks.
   * @zh 让播放列表始终按 `sort` 排序：设置后用户不能手动调整曲目顺序。
   * @default false
   */
  keepSorted?: boolean;
}

interface ConvertToAutoplaylistResult {
  /**
   * Index of the playlist.
   * @zh 播放列表的索引。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
}

interface RemoveAutoplaylistParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface RemoveAutoplaylistResult {
  /**
   * Index of the playlist.
   * @zh 播放列表的索引。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * `sdk` when a manager client was released, including a third-party client; `dui` when only
   * a compatible automatic-playlist lock was found and nothing changed.
   * @zh 解除 manager client（包括第三方 client）时为 `sdk`；仅找到兼容识别的自动列表锁、没有改动时为 `dui`。
   */
  source: 'sdk' | 'dui';
  /**
   * Explanation, present when `source` is `dui`.
   * @zh 说明，`source` 为 `dui` 时出现。
   */
  note?: string;
}

interface GetAutoplaylistInfoParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

/**
 * `builtin` uses foobar2000's query and sort rules. `managed` uses this component's configuration.
 * `external` covers other or unidentified clients. `lock` means only the lock name matched.
 * Absent for ordinary playlists.
 * @zh `builtin` 使用 foobar2000 内置查询和排序规则，`managed` 由本组件托管，`external` 表示其他或无法识别的客户端，`lock` 表示仅按锁名识别。普通播放列表没有此字段。
 */
type AutoplaylistProvider = 'builtin' | 'managed' | 'external' | 'lock';

/**
 * `sdk` means a manager client is present. `dui` means there is no client and the lock name
 * contains `Auto`. This can match unrelated locks and does not identify the UI that created the playlist.
 * @zh `sdk` 表示有管理器客户端。`dui` 表示没有客户端且锁名含 `Auto`，可能误识别其他锁，无法据此判断列表是否由默认界面创建。
 */
type AutoplaylistSource = 'sdk' | 'dui';

type AutoplaylistEditorAvailability = 'available' | 'unavailable' | 'unknown';
type AutoplaylistEditorAvailabilityReason =
  | 'supported'
  | 'noEditor'
  | 'legacyClient'
  | 'unverifiedLock'
  | 'notAutoplaylist';

interface GetAutoplaylistInfoResult {
  /**
   * Whether the playlist is an autoplaylist. Ordinary playlists omit `provider`, `keepSorted`,
   * `source` and `lockName`. Every successful call reports editor availability.
   * @zh 是否为自动播放列表。普通列表不带 `provider`、`keepSorted`、`source` 和 `lockName`。成功响应始终包含编辑器可用性。
   */
  isAutoplaylist: boolean;
  /**
   * Index of the playlist.
   * @zh 播放列表的索引。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * `available` means the provider declares UI support; `unknown` means it cannot be probed
   * without attempting the native call. Neither guarantees that a particular call shows a window.
   * @zh `available` 表示提供者声明支持 UI；`unknown` 表示不尝试原生调用就无法判定。两者都不保证某次调用会显示窗口。
   */
  editorAvailability: AutoplaylistEditorAvailability;
  /**
   * Why the capability is available, unavailable, or unknown. A legacy client or a compatible
   * automatic-playlist lock has no side-effect-free editor probe.
   * @zh 可用、不可用或未知的原因。旧 client 或兼容识别的自动列表锁没有无副作用的编辑器探测接口。
   */
  editorAvailabilityReason: AutoplaylistEditorAvailabilityReason;
  /**
   * Whether `getAutoplaylistConfig` and `setAutoplaylistConfig` are available.
   * @zh 是否支持 `getAutoplaylistConfig` 和 `setAutoplaylistConfig`。
   */
  configAvailability: 'available' | 'unavailable';
  /**
   * Only managed playlists report `supported`. Built-in clients also report `externalProvider` here.
   * @zh 仅托管列表返回 `supported`。内置客户端在此字段也返回 `externalProvider`。
   */
  configAvailabilityReason: 'supported' | 'externalProvider' | 'unverifiedLock' | 'notAutoplaylist';
  /**
   * Whether the manager-backed autoplaylist keeps its tracks sorted. For `source: 'dui'`,
   * the existing `false` value is a placeholder because the lock's configuration is not readable.
   * @zh manager 管理的自动列表是否保持排序。`source:'dui'` 的锁配置不可读，沿用的 `false` 是占位值。
   */
  keepSorted?: boolean;
  source?: AutoplaylistSource;
  provider?: AutoplaylistProvider;
  /**
   * Name of the playlist's lock, present when `source` is `dui`.
   * @zh 播放列表的锁的名字，`source` 为 `dui` 时出现。
   */
  lockName?: string;
}

interface GetAutoplaylistQueryParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface GetAutoplaylistQueryResult {
  /**
   * Whether the playlist is an autoplaylist. Ordinary playlists omit `provider`, `keepSorted`,
   * `source`, `note` and `lockName`.
   * @zh 是否为自动播放列表。普通列表不带 `provider`、`keepSorted`、`source`、`note` 和 `lockName`。
   */
  isAutoplaylist: boolean;
  /**
   * Index of the playlist.
   * @zh 播放列表的索引。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * The list's query, read from foobar2000's built-in query/sort client. `null` when the
   * provider is another one, the configuration cannot be decoded, or the playlist is not an
   * autoplaylist; `note` says which for an autoplaylist.
   * @zh 列表的查询语句，从 foobar2000 内置 query/sort 客户端读出。提供者是其他类型、配置无法解码，或播放列表不是自动播放列表时为 `null`；自动播放列表的原因见 `note`。
   */
  query: string | null;
  /**
   * The independent sort expression, an empty string when none is set. `null` exactly when
   * `query` is `null`. A host older than this field omits it, so test `query` first.
   * @zh 独立的排序表达式，没有设置时为空串。与 `query` 同时为 `null`。早于本字段的宿主不返回它，应先判断 `query`。
   */
  sort: string | null;
  /**
   * Whether the manager-backed autoplaylist keeps its tracks sorted. The `false` value for
   * `source: 'dui'` is a placeholder for an unreadable lock configuration.
   * @zh manager 管理的自动列表是否保持排序。`source:'dui'` 的 `false` 是不可读锁配置的占位值。
   */
  keepSorted?: boolean;
  source?: AutoplaylistSource;
  provider?: AutoplaylistProvider;
  /**
   * Why `query` is `null` for an autoplaylist: the provider does not support reading, the
   * configuration cannot be parsed, or the list is managed (use `getAutoplaylistConfig`).
   * Absent when `query` was read.
   * @zh 自动播放列表的 `query` 为 `null` 的原因：提供者不支持读取、配置无法解析，或列表由本组件托管（改用 `getAutoplaylistConfig`）。读到 `query` 时不出现。
   */
  note?: string;
  /**
   * Name of the playlist's lock, present when `source` is `dui`.
   * @zh 播放列表的锁的名字，`source` 为 `dui` 时出现。
   */
  lockName?: string;
}

interface SetAutoplaylistQueryParams {
  /**
   * Playlist index. Required unless `playlistGuid` is given.
   * @zh 播放列表序号。未传 `playlistGuid` 时必填。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * Exact `query` text last read with `getAutoplaylistQuery`, including any sort clause.
   * @zh 最近一次调用 `getAutoplaylistQuery` 读到的 `query` 原文，含排序子句。
   */
  expectedQuery: string;
  /**
   * Exact `sort` text from the same read. Use an empty string if no independent sort was set.
   * @zh 同次读取的 `sort` 原文。未设置独立排序时传空字符串。
   */
  expectedSort: string;
  /**
   * New library query, up to 65536 UTF-8 bytes. Blank text and NUL are invalid.
   * For descending order, include `SORT DESCENDING BY <pattern>` and set `sort` to an empty string.
   * @zh 新的媒体库查询，最多 65536 个 UTF-8 字节，不能全为空白或含 NUL。降序时在查询中写入 `SORT DESCENDING BY <表达式>`，并将 `sort` 设为空字符串。
   */
  query?: string;
  /**
   * Independent Title Formatting expression, up to 65536 UTF-8 bytes without NUL.
   * An empty string clears it. A nonempty value conflicts with an explicit sort clause in `query`.
   * @zh 独立的 Title Formatting 排序表达式，最多 65536 个 UTF-8 字节，不能含 NUL。空字符串清除独立排序，非空值不能与查询中的显式排序子句并用。
   */
  sort?: string;
  /**
   * Keep tracks sorted and prevent manual reordering.
   * @zh 保持排序并禁止手动调整曲目顺序。
   */
  keepSorted?: boolean;
}

interface SetAutoplaylistQueryResult {
  /**
   * Current playlist index.
   * @zh 播放列表的当前序号。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Current query, including any sort clause.
   * @zh 当前查询原文，含排序子句。
   */
  query: string;
  /**
   * Current independent sort expression, or an empty string if unset.
   * @zh 当前独立排序表达式，未设置时为空字符串。
   */
  sort: string;
  /**
   * Whether the playlist keeps its tracks sorted.
   * @zh 是否保持排序。
   */
  keepSorted: boolean;
}

interface ShowAutoplaylistUIParams {
  /**
   * Playlist index when the host first handles the request. Required unless `playlistGuid` is
   * supplied; use the GUID to preserve identity across that initial queueing delay.
   * @zh 宿主首次处理请求时的列表索引。不传 `playlistGuid` 时必填；需要跨首次排队稳定身份时应使用 GUID。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface ShowAutoplaylistUIResult {
  /**
   * Always `true` on success: the request was accepted, not necessarily executed yet.
   * @zh 成功时始终为 `true`：请求已受理，原生调用未必已执行。
   */
  accepted: boolean;
  /**
   * Opaque identifier used to correlate the single native-call result event.
   * @zh 用于关联单次原生调用结果事件的不透明标识。
   */
  operationId: string;
  playlistGuid: ReportedPlaylistGuid;
}

interface AutoplaylistUIResultPayload {
  /**
   * The same opaque identifier as the acceptance response, used to match this operation.
   * @zh 与受理响应相同的不透明标识，用于关联本次操作。
   */
  operationId: string;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Whether the native call returned normally; a lock entry must also return `true`.
   * @zh 原生调用是否正常返回；锁入口还须返回 `true`。
   */
  success: boolean;
  /**
   * Present only on failure, together with `code` and `reason`.
   * @zh 仅在失败时出现，与 `code`、`reason` 一起提供。
   */
  error?: string;
  /**
   * Business error code; present only when `success` is `false`.
   * @zh 业务错误码，仅在 `success` 为 `false` 时出现。
   */
  code?: string;
  /**
   * The failed check or native-call stage; present only when `success` is `false`.
   * @zh 失败的检查或原生调用环节，仅在 `success` 为 `false` 时出现。
   */
  reason?: 'targetGone' | 'notAutoplaylist' | 'noEditor' | 'queryFailed' | 'dispatchFailed' | 'providerFailed';
}

interface GetLockInfoParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface GetLockInfoResult {
  /**
   * Index of the playlist.
   * @zh 播放列表的索引。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Whether it carries a lock.
   * @zh 它是否带锁。
   */
  isLocked: boolean;
  /**
   * Whether it allows reordering its tracks: `reorder` is absent from its `blockedOperations` in
   * `playlist.getLockInfo`. `true` when it carries no lock.
   * @zh 它是否允许重排曲目，即 `playlist.getLockInfo` 的 `blockedOperations` 里没有 `reorder`。不带锁时为 `true`。
   */
  canReorder: boolean;
  /**
   * Operations covered by the playlist lock. Empty for an unlocked playlist. `replace` means
   * replacing a track in place. With `defaultAction`, the lock can handle a track's default
   * action or let normal playback proceed. Only the host can change tracks on the `jitQueue`
   * shadow playlist and `__webview_restore__` playlists, so these also block `add`, `remove`,
   * `reorder` and `replace`.
   * @zh 播放列表锁控制的操作。未加锁时为空数组。`replace` 表示原位替换曲目。`defaultAction` 表示锁可以接管曲目的默认动作，也可以允许正常播放。`jitQueue` 影子列表和 `__webview_restore__` 列表的曲目仅由宿主修改，因此还会禁止 `add`、`remove`、`reorder` 和 `replace`
   */
  blockedOperations: PlaylistLockOperation[];
  /**
   * Whether the lock was placed by `playlist.lock`, so that `playlist.unlock` can remove it.
   * @zh 锁是否由 `playlist.lock` 所加，因而能用 `playlist.unlock` 解除。
   */
  pageLock: boolean;
}

type PlaylistLockOperation =
  | 'add'
  | 'remove'
  | 'reorder'
  | 'replace'
  | 'rename'
  | 'removePlaylist'
  | 'defaultAction';

interface LockParams {
  /**
   * Index of the playlist to lock. An index past the last playlist fails with `INVALID_INDEX`.
   * Give this or `playlistGuid`; with neither the call fails with `INVALID_PARAMS`.
   * @zh 要加锁的播放列表的索引。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败。给它或 `playlistGuid` 之一；两个都没给时以 `INVALID_PARAMS` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * Operations to refuse, among `add`, `remove`, `reorder`, `replace`, `rename` and
   * `removePlaylist`, named as in `blockedOperations` of `playlist.getLockInfo`; omitted, all six.
   * Any other value fails with `INVALID_PARAMS`.
   * @zh 要拒绝的操作，取 `add`、`remove`、`reorder`、`replace`、`rename` 与 `removePlaylist`，名称与 `playlist.getLockInfo` 的 `blockedOperations` 相同；省略时为全部六种。其他取值以 `INVALID_PARAMS` 失败。
   * @minItems 1
   */
  operations?: string[];
}

interface UnlockParams {
  /**
   * Index of the playlist to unlock. An index past the last playlist fails with `INVALID_INDEX`.
   * Give this or `playlistGuid`; with neither the call fails with `INVALID_PARAMS`.
   * @zh 要解锁的播放列表的索引。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败。给它或 `playlistGuid` 之一；两个都没给时以 `INVALID_PARAMS` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface IsLockedParams {
  /**
   * Index of the playlist; omitted, the active playlist. With this omitted and no active playlist
   * the call fails with `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface IsLockedResult {
  /**
   * Whether the playlist carries a lock.
   * @zh 播放列表是否带锁。
   */
  isLocked: boolean;
}

interface GetAvailableColumnsResult {
  /**
   * Every column, component by component.
   * @zh 全部列，按组件依次排列。
   */
  columns: PlaylistColumnDefinition[];
  /**
   * Number of entries in `columns`.
   * @zh `columns` 的条目数。
   */
  count: Int;
}

interface SortParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * Title Formatting pattern to sort by.
   * @zh 排序依据，Title Formatting 模式。
   * @default "%title%"
   */
  pattern?: string;
  /**
   * Reverse the whole playlist after sorting. The reversal covers all tracks, even when `selectedOnly` is set.
   * @zh 排序完成后反转曲目顺序。反转作用于播放列表中全部曲目；即使指定了 `selectedOnly`，未选中曲目同样参与反转。
   * @default false
   */
  descending?: boolean;
  /**
   * Sort only the selected tracks among themselves, keeping the others in place.
   * @zh 只在选中的曲目之间排序，其余曲目位置不变。
   * @default false
   */
  selectedOnly?: boolean;
}

interface ShuffleParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface ReverseParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface ReorderParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * For each new row, the current row of the track that goes there; every row exactly once.
   * @zh 每个新行上放的那首曲目的当前行号；每一行恰好出现一次。
   * @minimum 0
   */
  newOrder: Int[];
  expectedVersion?: ExpectedContentVersion;
}

interface ReorderResult {
  /**
   * Index of the playlist.
   * @zh 播放列表的索引。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Number of tracks reordered.
   * @zh 重排的曲目数。
   */
  itemCount: Int;
  /**
   * Already includes this change; pass it as `expectedVersion` to the next call.
   * @zh 已包含这次修改，可作为下一次调用的 `expectedVersion`。
   */
  contentVersion: ContentVersion;
}


/**
 * Persistent unique identifier of a playlist, used in place of an index. For read queries where a
 * missing target returns an empty result instead of failing. Mutually exclusive with `playlist`;
 * passing both or an invalid format fails with `INVALID_PARAMS`.
 * @zh 播放列表的持久唯一标识，用于替代序号。目标不存在时返回空结果而非报错。与序号互斥，同时传入或格式非法以 `INVALID_PARAMS` 失败。
 */
type QueriedPlaylistGuid = string;

interface GetTrackCountParams {
  /**
   * Index of the playlist; omitted, the active playlist.
   * @zh 播放列表的索引；省略时为活动播放列表。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: QueriedPlaylistGuid;
}

interface GetTrackCountResult {
  /**
   * Number of tracks.
   * @zh 曲目数。
   */
  count: Int;
}

interface GetSelectionParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface GetSelectionResult {
  /**
   * Selected rows, in playlist order.
   * @zh 选中的行，按播放列表顺序。
   */
  items: Int[];
  /**
   * Number of entries in `items`.
   * @zh `items` 的条目数。
   */
  count: Int;
  /**
   * Index of the playlist.
   * @zh 播放列表的索引。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * The row numbers in `items` hold only while the playlist keeps this version.
   * @zh 列表仍是此版本时，`items` 中的行号才有效。
   */
  contentVersion: ContentVersion;
}

interface SetSelectionParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * Rows to select; an empty list selects nothing.
   * @zh 要选中的行；空列表表示一行都不选。
   * @minimum 0
   */
  indices: Int[];
  /**
   * Deselect every other row; `false` adds `indices` to the current selection.
   * @zh 取消选中其余所有行；为 `false` 时把 `indices` 加到当前选中里。
   * @default true
   */
  clearOthers?: boolean;
  expectedVersion?: ExpectedContentVersion;
}

interface SetSelectionResult {
  /**
   * Selecting rows leaves it unchanged.
   * @zh 选中行不会改变此值。
   */
  contentVersion: ContentVersion;
}

interface SelectAllParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface DeselectAllParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface RemoveTracksParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * Rows to remove.
   * @zh 要移除的行。
   * @minimum 0
   */
  items: Int[];
  expectedVersion?: ExpectedContentVersion;
}

interface RemoveTracksResult {
  /**
   * Already includes this change; pass it as `expectedVersion` to the next call.
   * @zh 已包含这次修改，可作为下一次调用的 `expectedVersion`。
   */
  contentVersion: ContentVersion;
}

interface RemoveSelectedTracksParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface MoveTracksParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * Target row indices to move; specified indices replace the current playlist selection before moving.
   * When omitted or empty, moves the currently selected rows.
   * @zh 待移动的目标行索引数组；指定时先覆盖当前选中项再执行位移，省略或为空数组时直接移动当前选中的行
   * @minimum 0
   */
  items?: Int[];
  /**
   * How many positions to move: negative towards the top, positive towards the bottom.
   * @zh 移动的位置数：负数向上，正数向下。
   */
  delta: Int;
  expectedVersion?: ExpectedContentVersion;
}

interface MoveTracksResult {
  /**
   * Already includes this change; pass it as `expectedVersion` to the next call.
   * @zh 已包含这次修改，可作为下一次调用的 `expectedVersion`。
   */
  contentVersion: ContentVersion;
}

interface PlayTrackParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * Row to play.
   * @zh 要播放的行。
   * @default 0
   * @minimum 0
   */
  index?: Int;
  /**
   * Start the playback after the current message has been handled instead of before the call
   * returns. The playlist is looked up again by its GUID when the playback starts: moved
   * meanwhile, the same playlist plays; removed meanwhile, or shorter than `index` by then,
   * nothing plays.
   * @zh 在当前消息处理完之后再开始播放，而不是在调用返回之前。开始播放时按 GUID 重新找这张列表：期间被挪动，照样播放这张列表；期间被删掉，或那时已不到 `index` 行，就什么也不播。
   * @default false
   */
  deferred?: boolean;
  /**
   * Mute before starting, so a page that sets the volume right afterwards leaves no audible gap.
   * The mute is not undone by this call.
   * @zh 开始播放前先静音，让紧接着设置音量的页面不留下能听见的间隙。本调用不会取消这次静音。
   * @default false
   */
  muted?: boolean;
  expectedVersion?: ExpectedContentVersion;
}

interface FocusTrackParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * Row to focus; omitted or negative, the playlist loses its focus.
   * @zh 要聚焦的行；省略或为负数时播放列表失去焦点。
   */
  index?: Int;
  expectedVersion?: ExpectedContentVersion;
}

interface GetFocusTrackParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface GetFocusTrackResult {
  /**
   * Index of the playlist.
   * @zh 播放列表的索引。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Focused row; `-1` when the playlist has no focus.
   * @zh 焦点行；播放列表没有焦点时为 `-1`。
   */
  index: Int;
}

interface GetFocusedTrackParams {
  /**
   * Index of the playlist; omitted, the active playlist.
   * @zh 播放列表的索引；省略时为活动播放列表。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: QueriedPlaylistGuid;
}

interface GetFocusedTrackResult {
  /**
   * Index of the playlist; absent when there is no such playlist.
   * @zh 播放列表的索引；没有这个播放列表时不出现。
   */
  playlist?: Int;
  /**
   * GUID of the playlist, as `playlistGuid` takes it; absent when there is no such playlist.
   * @zh 播放列表的 GUID，写法与 `playlistGuid` 接受的一致；没有这个播放列表时不出现。
   */
  playlistGuid?: ReportedPlaylistGuid;
  /**
   * Focused row; `-1` when the playlist has no focus or does not exist.
   * @zh 焦点行；播放列表没有焦点或不存在时为 `-1`。
   */
  index: Int;
}

interface SetFocusedTrackParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * Row to focus; omitted or negative, the playlist loses its focus.
   * @zh 要聚焦的行；省略或为负数时播放列表失去焦点。
   */
  index?: Int;
  expectedVersion?: ExpectedContentVersion;
}

interface InsertTracksParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * Row before which the tracks go; past the last row, they are appended.
   * @zh 曲目插在这一行之前；超出最后一行时追加到末尾。
   * @default 0
   * @minimum 0
   */
  position?: Int;
  /**
   * Tracks to insert: each a path with an optional `|subsong:N` suffix, or `{ path, subsong }`.
   * @zh 要插入的曲目：每项是路径（可带 `|subsong:N` 后缀）或 `{ path, subsong }`。
   * @minItems 1
   * @security MediaRead
   * @pathKey path
   */
  handles: Json[];
  expectedVersion?: ExpectedContentVersion;
  /**
   * Clear the playlist's previous selection once the tracks are inserted.
   * @zh 插入后清除播放列表原有的选区。
   * @default false
   */
  clearSelection?: boolean;
  /**
   * Select the inserted rows.
   * @zh 选中新插入的行。
   * @default false
   */
  selectInserted?: boolean;
  /**
   * Focus the first inserted row, without activating the playlist or starting playback.
   * @zh 把焦点移到第一条新插入的行，不激活播放列表，也不开始播放。
   * @default false
   */
  focusInserted?: boolean;
}

interface InsertTracksResult {
  /**
   * Index of the playlist.
   * @zh 播放列表的索引。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * The `position` that was asked for, before it was limited to the end of the playlist.
   * @zh 请求的 `position`，未按列表末尾截短。
   */
  insertIndex: Int;
  /**
   * Number of entries in `handles`.
   * @zh `handles` 的条目数。
   */
  requestedCount: Int;
  /**
   * Tracks inserted.
   * @zh 插入的曲目数。
   */
  addedCount: Int;
  /**
   * Entries that were not usable.
   * @zh 不可用的条目数。
   */
  invalidCount: Int;
  /**
   * Number of tracks before the insertion.
   * @zh 插入前的曲目数。
   */
  countBefore: Int;
  /**
   * Number of tracks after the insertion.
   * @zh 插入后的曲目数。
   */
  totalCount: Int;
  /**
   * Already includes this change; pass it as `expectedVersion` to the next call.
   * @zh 已包含这次修改，可作为下一次调用的 `expectedVersion`。
   */
  contentVersion: ContentVersion;
}

interface AddPathsParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * Files, folders or URLs; a `|subsong:N` suffix selects a subsong.
   * @zh 文件、文件夹或 URL；`|subsong:N` 后缀选子曲目。
   * @minItems 1
   * @security MediaRead
   */
  paths: string[];
}

interface AddPathsResult {
  /**
   * Index of the playlist.
   * @zh 播放列表的索引。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Number of entries in `paths`.
   * @zh `paths` 的条目数。
   */
  requestedPaths: Int;
  /**
   * Tracks added; a folder counts every track it holds.
   * @zh 加入的曲目数；文件夹按其中的每首曲目计。
   */
  addedCount: Int;
  /**
   * Entries that were not usable.
   * @zh 不可用的条目数。
   */
  invalidCount: Int;
  /**
   * Number of tracks before the addition.
   * @zh 加入前的曲目数。
   */
  countBefore: Int;
  /**
   * Number of tracks after the addition.
   * @zh 加入后的曲目数。
   */
  totalCount: Int;
}

interface AddHandlesParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * Tracks to append: each a path with an optional `|subsong:N` suffix, or `{ path, subsong }`.
   * @zh 要追加的曲目：每项是路径（可带 `|subsong:N` 后缀）或 `{ path, subsong }`。
   * @minItems 1
   * @security MediaRead
   * @pathKey path
   */
  handles: Json[];
  /**
   * Clear the playlist's previous selection once the tracks are inserted.
   * @zh 插入后清除播放列表原有的选区。
   * @default false
   */
  clearSelection?: boolean;
  /**
   * Select the inserted rows.
   * @zh 选中新插入的行。
   * @default false
   */
  selectInserted?: boolean;
  /**
   * Focus the first inserted row, without activating the playlist or starting playback.
   * @zh 把焦点移到第一条新插入的行，不激活播放列表，也不开始播放。
   * @default false
   */
  focusInserted?: boolean;
}

interface AddHandlesResult {
  /**
   * Index of the playlist.
   * @zh 播放列表的索引。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Number of entries in `handles`.
   * @zh `handles` 的条目数。
   */
  requestedCount: Int;
  /**
   * Tracks appended.
   * @zh 追加的曲目数。
   */
  addedCount: Int;
  /**
   * Entries that were not usable.
   * @zh 不可用的条目数。
   */
  invalidCount: Int;
  /**
   * Number of tracks before the addition.
   * @zh 追加前的曲目数。
   */
  countBefore: Int;
  /**
   * Number of tracks after the addition.
   * @zh 追加后的曲目数。
   */
  totalCount: Int;
}

interface AddPathsSequentialParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * Files, folders or URLs, in the order to add them; a `|subsong:N` suffix selects a subsong.
   * @zh 文件、文件夹或 URL，按要加入的顺序；`|subsong:N` 后缀选子曲目。
   * @minItems 1
   * @security MediaRead
   */
  paths: string[];
}

interface AddPathsSequentialResult {
  /**
   * Index of the playlist.
   * @zh 播放列表的索引。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Tracks added; `0` when nothing resolved, which still succeeds.
   * @zh 加入的曲目数；什么都没解析出来时为 `0`，调用仍然成功。
   */
  addedCount: Int;
  /**
   * Row of each added track, in the order they were added.
   * @zh 每首加入的曲目所在的行，按加入的顺序。
   */
  order: Int[];
}

interface AddPathsAsyncParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * Files, folders, URLs or playlist files; a `|subsong:N` suffix selects a subsong.
   * @zh 文件、文件夹、URL 或播放列表文件；`|subsong:N` 后缀选子曲目。
   * @minItems 1
   * @security MediaRead
   */
  paths: string[];
}

interface AddPathsAsyncResult {
  /**
   * Id of the operation; `playlist:addComplete` carries the same id.
   * @zh 操作的 id；`playlist:addComplete` 带同一个 id。
   */
  operationId: string;
  /**
   * GUID of the playlist the paths go to; `playlist:addComplete` carries the same one.
   * @zh 路径要加入的播放列表的 GUID；`playlist:addComplete` 带同一个。
   */
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Always `pending`.
   * @zh 总是 `pending`。
   */
  status: 'pending';
  /**
   * Entries that were accepted for processing.
   * @zh 接受处理的条目数。
   */
  totalCount: Int;
  /**
   * Paths over 2048 UTF-8 bytes, excluding the subsong suffix. An empty string fails the
   * path check with `PERMISSION_DENIED`.
   * @zh 路径超过 2048 个 UTF-8 字节的条目数，长度不含子曲目后缀。空字符串无法通过路径校验，调用返回 `PERMISSION_DENIED`。
   */
  invalidCount: Int;
}

interface ReplaceAllAndPlayParams {
  /**
   * Index of the playlist; omitted, the active playlist. An index past the last playlist fails
   * with `INVALID_INDEX`; with this omitted and no active playlist the call fails with
   * `NO_ACTIVE_ITEM`.
   * @zh 播放列表的索引；省略时为活动播放列表。超出最后一个播放列表的索引以 `INVALID_INDEX` 失败；省略且没有活动播放列表时以 `NO_ACTIVE_ITEM` 失败。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
  /**
   * The new content: files, folders or URLs.
   * @zh 新的内容：文件、文件夹或 URL。
   * @minItems 1
   * @security MediaRead
   */
  paths: string[];
  /**
   * Row to play, or to focus with `autoPlay` `false`; past the last row, the first one. The rows
   * follow the order of `paths`: when every path is one track, this is the index of the path to
   * play. A path that expands to several tracks (a folder, a cue sheet) takes that many rows, and
   * a skipped path takes none.
   * @zh 要播放的行，`autoPlay` 为 `false` 时是要聚焦的行；超出最后一行时取第一行。各行按 `paths` 的顺序排列：每条路径都只对应一首时，它就是要播放的那条路径的下标。展开成多首曲目的路径（文件夹、cue）占相应的多行，被跳过的路径不占行。
   * @default 0
   * @minimum 0
   */
  playIndex?: Int;
  /**
   * Stop playback first, when something is playing.
   * @zh 正在播放时先停止播放。
   * @default true
   */
  stopFirst?: boolean;
  /**
   * Play `playIndex`; `false` only focuses it.
   * @zh 播放 `playIndex`；为 `false` 时只聚焦它。
   * @default true
   */
  autoPlay?: boolean;
}

interface ReplaceAllAndPlayResult {
  /**
   * Index of the playlist.
   * @zh 播放列表的索引。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Number of tracks removed.
   * @zh 移除的曲目数。
   */
  clearedCount: Int;
  /**
   * Tracks added.
   * @zh 加入的曲目数。
   */
  addedCount: Int;
  /**
   * Number of tracks afterwards.
   * @zh 之后的曲目数。
   */
  totalCount: Int;
  /**
   * Row that was played or focused.
   * @zh 播放或聚焦的行。
   */
  playIndex: Int;
}

// ---- getTracks ----

interface GetTracksParams {
  /**
   * Playlist index; omitted, the active playlist.
   * @zh 播放列表索引；省略时为活动播放列表。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: QueriedPlaylistGuid;
  /**
   * First row to return.
   * @zh 返回的第一行。
   * @default 0
   * @minimum 0
   */
  start?: Int;
  /**
   * Most rows to return.
   * @zh 最多返回的行数。
   * @default 100
   * @minimum 0
   */
  count?: Int;
  /**
   * Extra columns, each a Title Formatting pattern under a name of your choosing; every row
   * carries their values under `formats`, in projected rows too.
   * @zh 额外的列，每列是一个 Title Formatting 模式，列名自定；每行（包括投影的行）在 `formats` 下带上它们的值。
   */
  formats?: Record<string, string>;
  /**
   * Keys each row carries besides `index`; omitted, the whole row. The names are case-sensitive
   * and are those `library.query` takes; an unknown name fails with `INVALID_PARAMS` and is listed
   * in `details.unknownFields`.
   * The optional `albumId` is omitted if no album identifier exists.
   * @zh 每行除 `index` 外包含的字段；省略时返回整行。字段名称区分大小写，可用字段与 `library.query` 相同；未知字段名以 `INVALID_PARAMS` 失败并列入 `details.unknownFields`。若曲目无关联专辑标识，则不包含可选字段 `albumId`。
   * @minItems 1
   */
  fields?: string[];
}

interface GetTracksResult {
  /**
   * The playlist read, as given or resolved. `-1` when there is none to name: `playlist` was
   * omitted and there is no active playlist, or no playlist has the `playlistGuid`. An index past
   * the last playlist comes back as given.
   * @zh 读取的播放列表（给定的或解析出的）。没有可指的列表时为 `-1`：省略 `playlist` 且没有活动播放列表，或者没有列表持有 `playlistGuid`。超出最后一个播放列表的索引原样返回。
   */
  playlist: Int;
  /**
   * GUID of the playlist read, as `playlistGuid` takes it; absent when the playlist does not
   * exist, so its absence is what tells a missing playlist from an empty one.
   * @zh 读取的播放列表的 GUID，写法与 `playlistGuid` 接受的一致；列表不存在时不出现，凭它缺席就能把「列表不存在」与「列表为空」分开。
   */
  playlistGuid?: ReportedPlaylistGuid;
  /**
   * The `start` applied.
   * @zh 生效的 `start`。
   */
  start: Int;
  /**
   * Rows returned.
   * @zh 返回的行数。
   */
  count: Int;
  /**
   * Rows in the playlist; `0` when it does not exist.
   * @zh 播放列表的行数；列表不存在时为 `0`。
   */
  total: Int;
  /**
   * The rows from `start`: whole rows, or `index` plus the `fields` asked for.
   * @zh 从 `start` 起的行：整行，或 `index` 加上 `fields` 要求的键。
   */
  tracks: Partial<PlaylistTrack>[];
  /**
   * Pages can be joined only when this matches; absent when the playlist does not exist.
   * @zh 各页的此值相同才能拼接。列表不存在时，应答里没有此字段。
   */
  contentVersion?: ContentVersion;
}

// ---- getSelectedTracks ----

interface GetSelectedTracksParams {
  /**
   * Playlist index; omitted, the active playlist.
   * @zh 播放列表索引；省略时为活动播放列表。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface GetSelectedTracksResult {
  /**
   * The playlist read.
   * @zh 读取的播放列表。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * The selected rows in playlist order.
   * @zh 选中的行，按列表顺序。
   */
  tracks: PlaylistTrack[];
  /**
   * Rows returned.
   * @zh 返回的行数。
   */
  count: Int;
  /**
   * The row numbers in `tracks` hold only while the playlist keeps this version.
   * @zh 列表仍是此版本时，`tracks` 中的行号才有效。
   */
  contentVersion: ContentVersion;
}

// ---- getGroupRuns ----

interface GetGroupRunsParams {
  /**
   * Title Formatting patterns. The second pattern groups tracks within each run.
   * @zh 用于分组的标题格式表达式。第二个表达式在每个游程内再分组。
   * @minItems 1
   * @maxItems 2
   */
  patterns: string[];
  /**
   * Playlist index; omitted, the active playlist.
   * @zh 播放列表索引；省略时为活动播放列表。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface GetGroupRunsResult {
  /**
   * The playlist grouped.
   * @zh 分组的播放列表。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Rows in the playlist; the runs' `count` values add up to it.
   * @zh 播放列表的行数；各游程的 `count` 相加等于它。
   */
  total: Int;
  /**
   * The runs in playlist order, the first starting at row `0`; empty for an empty playlist.
   * @zh 各游程，按列表顺序，第一个从第 `0` 行开始；空列表时为空。
   */
  runs: PlaylistGroupRun[];
  /**
   * The runs describe the rows as they were at this version.
   * @zh 这些游程对应列表处于此版本时的各行。
   */
  contentVersion: ContentVersion;
}

// ---- getMatchingRows ----

interface GetMatchingRowsParams {
  /**
   * foobar2000 query, as in the Media Library search; `SORT BY` is refused.
   * @zh foobar2000 查询，写法同媒体库搜索；不收 `SORT BY`。
   * @minLength 1
   */
  query: string;
  /**
   * Playlist index; omitted, the active playlist.
   * @zh 播放列表索引；省略时为活动播放列表。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: PlaylistGuid;
}

interface GetMatchingRowsResult {
  /**
   * The playlist searched.
   * @zh 搜索的播放列表。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Rows in the playlist when the query ran. Equal to the `total` of a later
   * `playlist.getTracks` does not mean the playlist is unchanged: reordering and tag edits keep
   * the count.
   * @zh 查询时播放列表的行数。与之后 `playlist.getTracks` 的 `total` 相等不代表列表没变：重排与改标签都不改变行数。
   */
  total: Int;
  /**
   * The matching rows, ascending.
   * @zh 命中的行，升序。
   */
  items: Int[];
  /**
   * Number of entries in `items`.
   * @zh `items` 的条目数。
   */
  count: Int;
  /**
   * The row numbers in `items` hold only while the playlist keeps this version.
   * @zh 列表仍是此版本时，`items` 中的行号才有效。
   */
  contentVersion: ContentVersion;
}

// ---- getTracksAt ----

interface GetTracksAtParams {
  /**
   * Rows to read, in the order to return them.
   * @zh 要读的行，按返回的顺序。
   * @minimum 0
   */
  rows: Int[];
  /**
   * Playlist index; omitted, the active playlist.
   * @zh 播放列表索引；省略时为活动播放列表。
   * @minimum 0
   */
  playlist?: Int;
  playlistGuid?: QueriedPlaylistGuid;
  /**
   * Extra columns, as in `playlist.getTracks`.
   * @zh 额外的列，同 `playlist.getTracks`。
   */
  formats?: Record<string, string>;
  /**
   * Keys each row carries besides `index`, as in `playlist.getTracks`; omitted, the whole row.
   * @zh 每行除 `index` 外带的键，同 `playlist.getTracks`；省略时为整行。
   * @minItems 1
   */
  fields?: string[];
}

interface GetTracksAtResult {
  /**
   * The playlist read, as `playlist` in the result of `playlist.getTracks`.
   * @zh 读取的播放列表，同 `playlist.getTracks` 结果里的 `playlist`。
   */
  playlist: Int;
  /**
   * GUID of the playlist read; absent when it does not exist, as in `playlist.getTracks`.
   * @zh 读取的播放列表的 GUID；列表不存在时不出现，同 `playlist.getTracks`。
   */
  playlistGuid?: ReportedPlaylistGuid;
  /**
   * Rows in the playlist; `0` when it does not exist.
   * @zh 播放列表的行数；列表不存在时为 `0`。
   */
  total: Int;
  /**
   * Rows returned.
   * @zh 返回的行数。
   */
  count: Int;
  /**
   * The rows in the order asked for, skipping those past the last row.
   * @zh 按请求顺序排列的行，超出最后一行的已跳过。
   */
  tracks: Partial<PlaylistTrack>[];
  /**
   * The row numbers hold only while the playlist keeps this version; absent when the playlist
   * does not exist.
   * @zh 列表仍是此版本时，行号才有效。列表不存在时，应答里没有此字段。
   */
  contentVersion?: ContentVersion;
}

// ---- events ----

interface ItemsAddedPayload {
  /**
   * Index of the playlist.
   * @zh 播放列表的序号。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Row of the first inserted track.
   * @zh 第一条插入曲目所在的行。
   */
  start: Int;
  /**
   * Number of tracks inserted.
   * @zh 插入的曲目数。
   */
  count: Int;
  /**
   * Already includes this change.
   * @zh 已包含这次变化。
   */
  contentVersion: ContentVersion;
}

interface ItemsRemovedPayload {
  /**
   * Index of the playlist.
   * @zh 播放列表的序号。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Track count before the removal.
   * @zh 移除前的曲目数。
   */
  oldCount: Int;
  /**
   * Track count after the removal.
   * @zh 移除后的曲目数。
   */
  newCount: Int;
  /**
   * Already includes this change.
   * @zh 已包含这次变化。
   */
  contentVersion: ContentVersion;
}

interface ItemsReorderedPayload {
  /**
   * Index of the playlist.
   * @zh 播放列表的序号。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Track count of the playlist.
   * @zh 播放列表的曲目数。
   */
  count: Int;
  /**
   * Already includes this change.
   * @zh 已包含这次变化。
   */
  contentVersion: ContentVersion;
}

interface SelectionChangedPayload {
  /**
   * Index of the playlist.
   * @zh 播放列表的序号。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
}

interface FocusChangedPayload {
  /**
   * Index of the playlist.
   * @zh 播放列表的序号。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Row focused before; `-1` when none was.
   * @zh 之前的焦点行；没有时为 `-1`。
   */
  from: Int;
  /**
   * Row focused now; `-1` when none is.
   * @zh 现在的焦点行；没有时为 `-1`。
   */
  to: Int;
}

interface ItemsReplacedPayload {
  /**
   * Index of the playlist.
   * @zh 播放列表的序号。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Number of tracks replaced.
   * @zh 被替换的曲目数。
   */
  count: Int;
  /**
   * Already includes this change.
   * @zh 已包含这次变化。
   */
  contentVersion: ContentVersion;
}

interface CreatedPayload {
  /**
   * Index of the new playlist.
   * @zh 新播放列表的序号。
   */
  index: Int;
  guid: ReportedPlaylistGuid;
  /**
   * Its name.
   * @zh 它的名字。
   */
  name: string;
}

interface RemovedPayload {
  /**
   * Playlist count before the removal.
   * @zh 移除前的播放列表数。
   */
  oldCount: Int;
  /**
   * Playlist count after the removal.
   * @zh 移除后的播放列表数。
   */
  newCount: Int;
  /**
   * Indices the removed playlists had before the removal, ascending.
   * @zh 被移除的播放列表在移除之前的序号，升序。
   */
  indices: Int[];
  /**
   * GUIDs of the removed playlists, in the order of `indices`; empty when foobar2000 reported the
   * removal without announcing it first, so that the GUIDs could no longer be read.
   * @zh 被移除的播放列表的 GUID，与 `indices` 同序；foobar2000 事先没有预告就报告移除、GUID 已无从读取时为空数组。
   */
  guids: ReportedPlaylistGuid[];
}

interface ReorderedPayload {
  /**
   * Number of playlists.
   * @zh 播放列表数。
   */
  count: Int;
  /**
   * GUID of every playlist, in the new order.
   * @zh 全部播放列表的 GUID，按新的顺序。
   */
  guids: ReportedPlaylistGuid[];
}

interface ActivatedPayload {
  /**
   * Index of the playlist active before; `-1` when none was.
   * @zh 之前的活动播放列表序号；没有时为 `-1`。
   */
  oldIndex: Int;
  /**
   * Index of the playlist active now; `-1` when none is.
   * @zh 现在的活动播放列表序号；没有时为 `-1`。
   */
  newIndex: Int;
  /**
   * GUID of the playlist active now; `null` when none is. No GUID is given for the playlist active
   * before: it may be the one just removed.
   * @zh 现在的活动播放列表的 GUID；没有时为 `null`。之前的活动播放列表不给 GUID：它可能正是刚被移除的那张。
   */
  newGuid: ReportedPlaylistGuid | null;
}

interface RenamedPayload {
  /**
   * Index of the playlist.
   * @zh 播放列表的序号。
   */
  index: Int;
  guid: ReportedPlaylistGuid;
  /**
   * The new name.
   * @zh 新名字。
   */
  name: string;
}

interface LockChangedPayload {
  /**
   * Index of the playlist.
   * @zh 播放列表的序号。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Whether a lock is on it now.
   * @zh 现在是否有锁。
   */
  locked: boolean;
}

interface UndoStateChangedPayload {
  /**
   * Index of the playlist.
   * @zh 播放列表的序号。
   */
  playlist: Int;
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Whether the playlist has a change to undo now.
   * @zh 播放列表现在是否有可撤销的改动。
   */
  canUndo: boolean;
  /**
   * Whether the playlist has a change to redo now.
   * @zh 播放列表现在是否有可重做的改动。
   */
  canRedo: boolean;
}

interface AddCompletePayload {
  /**
   * Id from the call's answer.
   * @zh 调用应答里的 id。
   */
  operationId: string;
  /**
   * Target GUID from the receipt. Tracks still go to the same playlist if it moves.
   * @zh 回执中的目标播放列表 GUID。列表移动后，曲目仍加入原列表。
   */
  playlistGuid: ReportedPlaylistGuid;
  /**
   * Always `true`; `status` tells how the call ended.
   * @zh 恒为 `true`；调用如何结束看 `status`。
   */
  success: boolean;
  /**
   * `completed` if all resolved tracks were added, `partial` or `failed` if some or all were
   * dropped. Cancelling a read in the progress dialog reports `cancelled` and keeps earlier additions.
   * @zh `completed` 表示已加入全部解析出的曲目。`partial` 和 `failed` 分别表示部分或全部曲目被丢弃。在进度框中取消读取时报告 `cancelled`，保留已加入的曲目。
   */
  status: 'completed' | 'partial' | 'failed' | 'cancelled';
  /**
   * Why tracks were dropped: the playlist was removed before they could be added
   * (`targetRemoved`), or its lock refused them (`locked`). Present with `partial` and `failed`.
   * @zh 曲目被丢弃的原因：加入之前列表被删掉（`targetRemoved`），或列表的锁拒绝加入（`locked`）。`status` 为 `partial`、`failed` 时才有。
   */
  reason?: 'targetRemoved' | 'locked';
  /**
   * Rows actually added. A single path can add several rows.
   * @zh 实际加入的行数。一条路径可对应多行。
   */
  addedCount: Int;
  /**
   * Paths the call accepted.
   * @zh 调用受理的路径数。
   */
  totalCount: Int;
}
