import type { Int } from './common.js';

export interface Api {
  /**
   * Read the active DSP chain and which preset, if any, it currently corresponds to.
   * @zh 获取当前生效的 DSP 效果器链及匹配的活动预设信息（若未匹配预设则返回 null）
   */
  getChain(): GetChainResult;

  /**
   * List the DSP presets stored in the profile and which one is selected.
   * @zh 获取用户配置目录中已保存的全部 DSP 预设列表及当前选中的预设序号
   */
  getPresets(): GetPresetsResult;

  /**
   * Make a preset the active chain, by index or by name; `index` wins when both are given.
   * Replaces the whole active chain and never writes the preset file. A name matches exactly,
   * case included, and the first preset of that name is taken. Giving neither fails with
   * `INVALID_PARAMS`, an index past the last preset with `INVALID_INDEX`, a name no preset has
   * with `NOT_FOUND`.
   * @zh 将指定 DSP 预设应用为当前活动链（支持按预设索引或名称指定，两者均传入时以 `index` 为准）；整条替换当前活动效果器链且不改写磁盘预设文件；名称匹配严格区分大小写（存在同名预设时匹配首个）；未指定任何参数以 `INVALID_PARAMS` 失败，索引超出范围以 `INVALID_INDEX` 失败，未查得匹配预设名称以 `NOT_FOUND` 失败
   */
  applyPreset(params: ApplyPresetParams): ApplyPresetResult;

  /**
   * List the processors available for selection in foobar2000's DSP Manager.
   * @zh 列出 foobar2000 DSP 管理器中可选的处理器及其配置支持状态
   */
  getAvailable(): GetAvailableResult;

  /**
   * Insert a processor into the active chain with its default settings.
   * @zh 以默认参数将指定的 DSP 效果器插入当前活动链的指定位置
   */
  addDsp(params: AddDspParams): AddDspResult;

  /**
   * Remove one entry from the active chain.
   * @zh 从当前活动链中移除指定位置的 DSP 效果器条目
   */
  removeDsp(params: RemoveDspParams): RemoveDspResult;

  /**
   * Move one entry of the active chain to another position, keeping its settings. Prefer this
   * over `setChain` for reordering: `setChain` rebuilds every entry from its default settings.
   * @zh 将当前活动链中的指定条目移动至目标位置并保留现有参数；重排效果器顺序时优先使用此方法（`setChain` 会以默认参数重建各项）
   */
  moveDsp(params: MoveDspParams): MoveDspResult;

  /**
   * Replace the whole active chain, each entry built from its processor's default settings. An
   * empty list clears the chain. One entry that does not resolve to an installed processor fails
   * the whole call and leaves the chain untouched.
   * @zh 全量替换当前生效的 DSP 效果器链（各项均按处理器默认配置构建，传入空列表代表清空链）；若任一条目无法解析为已安装的处理器，整次调用以失败返回且保持原活动链不变
   */
  setChain(params: SetChainParams): SetChainResult;

  /**
   * Read the built-in equalizer: whether it is usable, whether the active chain holds it, and its
   * 18 band gains. With several equalizer entries in the chain, the first one is read. Read again
   * on `audio:dspPresetChanged`, which also follows this page's own writes.
   * @zh 读取内置均衡器：是否可用、当前活动链中是否有均衡器，以及 18 段增益。链中有多个均衡器时读取第一个。收到 `audio:dspPresetChanged` 时重新读取；本页面自己的写入同样触发该事件。
   */
  getEqualizer(): EqualizerState;

  /**
   * Write the built-in equalizer's gains, or turn it on or off, and return its state afterwards.
   * Turning it on inserts it at the head of the active chain, with `gains` or with every band at
   * 0 dB. Turning it off removes every equalizer entry and its gains are lost, so pass `gains`
   * again when turning it back on. `gains` alone writes the first equalizer entry and fails with
   * `NOT_FOUND` when the chain has none. Giving neither key, `gains` together with
   * `enabled: false`, or a `gains` array without exactly 18 values fails with `INVALID_PARAMS`; an
   * equalizer that is not `available` fails with `NOT_SUPPORTED`. The host does not merge calls:
   * each call that changes the state writes the chain once. While gain writes keep arriving, foobar2000 2.25 and later apply them with reduced latency,
   * until 5 seconds pass without one. The reduction takes effect shortly after the first write,
   * so writing the unchanged gains when a drag starts makes its first change audible sooner.
   * @zh 写入内置均衡器的增益，或启用、停用它，返回写入后的状态。启用时把均衡器插到当前活动链的链首，增益取 `gains`，不传则各段为 0 dB。停用时移除链中全部均衡器，增益随之丢失，重新启用时须再传 `gains`。只传 `gains` 时写入第一个均衡器，链中没有均衡器时以 `NOT_FOUND` 失败。两个键都不传、`gains` 与 `enabled: false` 同时传入，或 `gains` 不是恰好 18 项，均以 `INVALID_PARAMS` 失败；均衡器不可用（`available` 为 `false`）时以 `NOT_SUPPORTED` 失败。宿主不合并调用，每次改变状态的调用写一次 DSP 链。增益写入持续到达期间，foobar2000 2.25 及以上版本以较低延迟应用改动，直到 5 秒内没有新的写入。较低延迟在第一次写入之后不久才生效，因此在拖动开始时写入一次未改动的增益，可以让第一次改动更早生效。
   */
  setEqualizer(params: SetEqualizerParams): EqualizerState;

  /**
   * Open the native settings dialog of one entry in the active chain, and answer once the dialog
   * closes; the call does not time out while the dialog is open. Each change made in the dialog
   * is written to that entry at once. Whether cancelling restores the earlier settings depends on
   * the processor; the built-in equalizer restores them. The dialog is owned by the calling page's
   * top-level window, which for a panel is the foobar2000 main window, and that window stays
   * disabled until the dialog closes. An index past the last
   * entry fails with `INVALID_INDEX`, a `guid` other than the entry's with `STALE_TARGET`, a
   * processor without a settings dialog with `NOT_SUPPORTED`, and a call while another dialog
   * opened by this method is still open with `BUSY`.
   * @zh 打开当前活动链中某一项的原生设置对话框，对话框关闭后才应答；对话框打开期间调用不会超时。对话框里的每次改动立即写入该项。取消能否恢复原设置取决于该处理器，内置均衡器会恢复。对话框的所有者是发起调用的页面所在的顶层窗口，面板页面为 foobar2000 主窗口；对话框关闭前，所有者窗口处于禁用状态。索引超出最后一项以 `INVALID_INDEX` 失败，`guid` 与该项不符以 `STALE_TARGET` 失败，处理器没有设置对话框以 `NOT_SUPPORTED` 失败，经本方法打开的另一个对话框尚未关闭时以 `BUSY` 失败。
   */
  showConfig(params: ShowConfigParams): ShowConfigResult;
}

/** One entry of the active chain. */
interface DspChainEntry {
  /**
   * Position in the chain.
   * @zh 在 DSP 链中的索引位置
   */
  index: Int;
  /**
   * GUID of the processor, rendered as `{...}`.
   * @zh 效果器处理器的 GUID 标识符（格式形如 `{...}`）
   */
  guid: string;
  /**
   * Display name of the processor.
   * @zh 效果器处理器的显示名称
   */
  name: string;
}

interface GetChainResult {
  /**
   * The chain in processing order.
   * @zh 按音频处理顺序排列的活动 DSP 条目列表
   */
  dsps: DspChainEntry[];
  /**
   * Name of the selected preset; `null` when the chain matches no preset, as after any edit
   * through `addDsp`, `removeDsp`, `moveDsp` or `setChain`. The processor the host adds for
   * `audio.commitSplice` is not counted as an edit.
   * @zh 当前匹配的预设名称；当活动链未匹配任何预设（如经由 `addDsp`、`removeDsp`、`moveDsp` 或 `setChain` 修改后）时为 `null`。宿主为 `audio.commitSplice` 加入的处理器不算修改
   */
  activePreset: string | null;
  /**
   * Index of the selected preset in `dsp.getPresets`; `-1` when none is selected.
   * @zh 选中预设在 `dsp.getPresets` 预设列表中的序号；未选中任何预设时为 `-1`
   */
  activePresetIndex: Int;
}

/** One stored preset. */
interface DspPresetEntry {
  /**
   * Index in the preset list, as `applyPreset` takes it.
   * @zh 在预设列表中的索引序号（可直接传入 `dsp.applyPreset`）
   */
  index: Int;
  /**
   * Preset name, which is also its file name under `dsp-presets` in the profile.
   * @zh 预设名称（对应用户配置目录 `dsp-presets` 下的文件名）
   */
  name: string;
  /**
   * Whether this is the selected preset.
   * @zh 是否为当前处于激活状态的预设
   */
  active: boolean;
}

interface GetPresetsResult {
  /**
   * Every stored preset, in list order.
   * @zh 配置目录中保存的全部预设列表（按枚举顺序排列）
   */
  presets: DspPresetEntry[];
  /**
   * Number of entries in `presets`.
   * @zh `presets` 列表包含的预设总数
   */
  count: Int;
  /**
   * Index of the selected preset; `-1` when none is selected.
   * @zh 当前选中的预设索引序号；未选中任何预设时为 `-1`
   */
  selectedIndex: Int;
}

interface ApplyPresetParams {
  /**
   * Preset index from `dsp.getPresets`.
   * @zh 目标预设在 `dsp.getPresets` 中的索引序号
   * @minimum 0
   */
  index?: Int;
  /**
   * Preset name from `dsp.getPresets`.
   * @zh 目标预设的完整名称（区分大小写）
   */
  name?: string;
}

interface ApplyPresetResult {
  /**
   * Name of the preset now active.
   * @zh 成功应用并生效的预设名称
   */
  appliedPreset: string;
  /**
   * Index of the preset now active.
   * @zh 成功应用并生效的预设索引序号
   */
  appliedIndex: Int;
}

/** One selectable processor. */
interface DspAvailableEntry {
  /**
   * GUID of the processor, rendered as `{...}`; what `addDsp` and `setChain` take.
   * @zh 处理器的 GUID 标识符（格式形如 `{...}`，作为 `addDsp` 与 `setChain` 的参数）
   */
  guid: string;
  /**
   * Display name of the processor.
   * @zh 效果器处理器的显示名称
   */
  name: string;
  /**
   * Whether the processor has a configuration dialog.
   * @zh 该处理器是否提供专属参数配置对话框
   */
  hasConfig: boolean;
}

interface GetAvailableResult {
  /**
   * Selectable processors in service enumeration order.
   * @zh 按服务枚举顺序排列的可选处理器
   */
  dsps: DspAvailableEntry[];
  /**
   * Number of entries in `dsps`.
   * @zh `dsps` 中的条目数
   */
  count: Int;
}

interface AddDspParams {
  /**
   * GUID of an installed processor, as `dsp.getAvailable` reports it.
   * @zh 待添加处理器的 GUID 标识符（取自 `dsp.getAvailable`）
   * @minLength 1
   */
  guid: string;
  /**
   * Position to insert at; any negative position, or one past the end, appends.
   * @zh 插入的目标索引位置；传入 `-1` 或超出链尾的数值均表示追加至末尾
   * @default -1
   */
  position?: Int;
}

interface AddDspResult {
  /**
   * Display name of the processor added.
   * @zh 成功加入的处理器的显示名称
   */
  addedDsp: string;
  /**
   * Position the entry landed at.
   * @zh 插入条目在活动链中的实际位置序号
   */
  position: Int;
}

interface RemoveDspParams {
  /**
   * Position of the entry to remove.
   * @zh 待移除条目在活动链中的索引位置
   * @minimum 0
   */
  index: Int;
}

interface RemoveDspResult {
  /**
   * Display name of the processor removed.
   * @zh 成功移除的处理器的显示名称
   */
  removedDsp: string;
  /**
   * Position it was removed from.
   * @zh 该条目在移除前所处的索引位置
   */
  removedIndex: Int;
}

interface MoveDspParams {
  /**
   * Current position of the entry.
   * @zh 待移动条目的当前索引位置
   * @minimum 0
   */
  from: Int;
  /**
   * Final position in the reordered chain.
   * @zh 条目重排后的目标索引位置
   * @minimum 0
   */
  to: Int;
}

interface MoveDspResult {
  /**
   * Display name of the processor moved; absent when `from` equals `to` and nothing moved.
   * @zh 移动的处理器的显示名称；当 `from === to` 未发生实际位移时缺省
   */
  movedDsp?: string;
  /**
   * The position it came from.
   * @zh 移动操作前的原始索引位置
   */
  from: Int;
  /**
   * The position it is at now.
   * @zh 移动操作完成后的目标索引位置
   */
  to: Int;
  /**
   * `No change needed` when `from` equals `to`.
   * @zh 状态提示文本；当 `from === to` 时固定为 `"No change needed"`
   */
  message?: string;
}

/** One entry of a chain to apply. */
interface DspChainSpec {
  /**
   * GUID of an installed processor, as `dsp.getAvailable` reports it.
   * @zh 待添加处理器的 GUID 标识符（取自 `dsp.getAvailable`）
   * @minLength 1
   */
  guid: string;
}

interface SetChainParams {
  /**
   * The new chain in processing order; empty clears the chain.
   * @zh 替换后的新 DSP 链列表（按音频处理顺序排列，传入空数组代表清空链）
   */
  dsps: DspChainSpec[];
}

interface SetChainResult {
  /**
   * Number of entries in the chain now.
   * @zh 链重置后包含的效果器条目总数
   */
  count: Int;
}

/** State of the built-in equalizer. */
interface EqualizerState {
  /**
   * Whether the built-in equalizer is installed and stores its settings in the 18-band format
   * this API reads and writes.
   * @zh 内置均衡器是否已安装，且以本接口读写的 18 段格式保存设置
   */
  available: boolean;
  /**
   * Whether the active chain holds an equalizer entry.
   * @zh 当前活动链中是否有均衡器
   */
  enabled: boolean;
  /**
   * Gain of each band in dB, in the order of `frequencies`; `null` when the equalizer is not
   * enabled or not available. Reported as the equalizer applies its stored settings, which other
   * writers can place outside −20 to 20.
   * @zh 各段增益，单位 dB，顺序与 `frequencies` 一致；均衡器未启用或不可用时为 `null`。按均衡器实际生效的值报告，其他写入者可能写入 −20 到 20 以外的值
   */
  gains: Int[] | null;
  /**
   * Center frequency of each band in Hz, from 55 to 20000.
   * @zh 各段的中心频率，单位 Hz，从 55 到 20000
   */
  frequencies: Int[];
}

interface SetEqualizerParams {
  /**
   * Gain of each of the 18 bands in dB, in the order of `frequencies` from `dsp.getEqualizer`.
   * @zh 18 段各自的增益，单位 dB，顺序与 `dsp.getEqualizer` 返回的 `frequencies` 一致
   * @minimum -20
   * @maximum 20
   */
  gains?: Int[];
  /**
   * `true` turns the equalizer on, `false` turns it off.
   * @zh `true` 启用均衡器，`false` 停用
   */
  enabled?: boolean;
}

interface ShowConfigParams {
  /**
   * Position of the entry in `dsp.getChain`.
   * @zh 该项在 `dsp.getChain` 中的位置
   * @minimum 0
   */
  index: Int;
  /**
   * Processor GUID expected at `index`, as reported by `dsp.getChain`. A different GUID fails
   * with `STALE_TARGET`. Two instances of the same processor share a GUID.
   * @zh 指定位置应有的处理器 GUID，取自 `dsp.getChain`。GUID 不符时调用以 `STALE_TARGET` 失败。同一处理器的多个实例共用一个 GUID
   * @minLength 1
   */
  guid?: string;
}

interface ShowConfigResult {
  /**
   * Whether the last preset accepted by the dialog session differs from the initial preset.
   * @zh 对话框最后接受的预设是否与打开时的预设不同
   */
  changed: boolean;
  /**
   * Whether an attempt to apply settings found that the index was out of range or held a
   * different processor GUID. The host discards that change and subsequent changes.
   * @zh 写回设置时是否发现索引越界或该位置的处理器 GUID 已变。发现后，宿主会丢弃本次及后续改动
   */
  targetGone: boolean;
}
