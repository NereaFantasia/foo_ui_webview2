import type { Int } from './common.js';

export interface Api {
  /**
   * Subscribe to spectrum frames of the playing audio. Each subscription keeps its own
   * parameters; frames arrive under `event` in the calling window only, at up to `fps` frames per
   * second while playback runs, plus one silence frame when it pauses or stops.
   * @zh 订阅正在播放的音频的频谱帧。每个订阅保留自己的参数；帧只发给调用方窗口，事件名为 `event`，播放时每秒最多 `fps` 帧，暂停或停止时再发一帧静音帧。
   */
  subscribeSpectrum(params: SubscribeSpectrumParams): SubscribeSpectrumResult;

  /**
   * Remove spectrum subscriptions of the calling page.
   * @zh 移除本页面的频谱订阅。
   */
  unsubscribeSpectrum(params: UnsubscribeSpectrumParams): UnsubscribeSpectrumResult;

  /**
   * Compute one spectrum frame on demand. At least one spectrum subscription must exist.
   * @zh 按需计算一帧频谱。至少要有一个频谱订阅。
   */
  getSpectrum(params: GetSpectrumParams): GetSpectrumResult;

  /**
   * Report the spectrum runtime as the host sees it, for tests and diagnostics. The shape is not a
   * stable contract.
   * @zh 报告宿主眼中的频谱运行状态，供测试与排查用。形状不保证稳定。
   */
  getSpectrumDebugState(): GetSpectrumDebugStateResult;

  /**
   * Return the most recent `duration` seconds of the visualization stream, ending at its current
   * time (`streamTime` in spectrum frames). Needs a spectrum subscription.
   * @zh 返回可视化流最近 `duration` 秒的波形，终点是它的当前时刻（即频谱帧的 `streamTime`）。需要有频谱订阅。
   */
  getWaveform(params: GetWaveformParams): GetWaveformResult;

  /**
   * Choose which channels the visualization stream carries. Applies to spectrum frames and
   * getWaveform, not to what is heard.
   * @zh 选择可视化流带哪些声道。作用于频谱帧与 getWaveform，不影响播放出来的声音。
   */
  setChannelMode(params: SetChannelModeParams): SetChannelModeResult;

  /**
   * Read the track's `BPM` metadata tag (the host does not perform audio tempo analysis). Uses
   * foobar2000 cached metadata when complete, falling back to reading the file directly so
   * tracks outside playlists or library are also supported.
   * @zh 读取曲目元数据中的 `BPM` 标签（宿主不执行音频节拍分析算法）。缓存信息齐全时使用 foobar2000 内存缓存，否则直接读取音频文件，支持未加入播放列表或媒体库的曲目。
   */
  analyzeBPM(params: AnalyzeBPMParams): AnalyzeBPMResult;

  /**
   * Compute a waveform of a whole track. A cache hit answers `ready` with the waveform; otherwise
   * the answer is `pending` with a task id, and the result arrives as `audio:fullWaveformReady` or
   * `audio:fullWaveformFailed`.
   * @zh 计算整首曲目的波形。命中缓存时直接回 `ready` 与波形；否则回 `pending` 与任务 id，结果随 `audio:fullWaveformReady` 或 `audio:fullWaveformFailed` 到达。
   */
  generateFullWaveform(params: GenerateFullWaveformParams): GenerateFullWaveformResult;

  /**
   * Cancel a pending generateFullWaveform request made by the same page.
   * @zh 取消本页面发起、尚未结束的 generateFullWaveform 请求。
   */
  cancelFullWaveform(params: CancelFullWaveformParams): CancelFullWaveformResult;

  /**
   * Report foobar2000's volume.
   * @zh 报告 foobar2000 的音量。
   */
  getOutputInfo(): GetOutputInfoResult;

  /**
   * Report the format of the playing track. For a file with several audio streams this is the
   * selected stream, which changes with `setAudioStream` while the audio keeps coming from the
   * old stream until the track is reopened.
   * @zh 报告正在播放的曲目的格式。文件有多路音频流时，报告的是选中的流：`setAudioStream` 改变选择后立即随之变化，而播出的仍是原来的流，直到曲目重新打开。
   */
  getStreamInfo(): GetStreamInfoResult;

  /**
   * List the audio streams of a file and mark the default one and the one foobar2000 decodes.
   * A file whose input offers no stream information returns an empty list. Unrelated to
   * `subscribeStream`, which delivers live PCM.
   * @zh 列出文件的音频流，并标出默认流和 foobar2000 解码的那一路。输入不提供流信息的文件返回空列表。与交付实时 PCM 的 `subscribeStream` 无关。
   * @experimental
   * @effect read
   */
  getAudioStreams(params: GetAudioStreamsParams): GetAudioStreamsResult;

  /**
   * Report which audio stream of a file foobar2000 decodes, without reading the file again once
   * `getAudioStreams` or `setAudioStream` has seen the path. Suited to polling.
   * @zh 报告 foobar2000 为该文件解码的音频流。路径被 `getAudioStreams` 或 `setAudioStream` 处理过之后不再读文件，适合轮询。
   * @experimental
   * @effect read
   */
  getAudioStreamSelection(params: GetAudioStreamSelectionParams): GetAudioStreamSelectionResult;

  /**
   * Store the audio stream foobar2000 decodes for a file, as the user's preference that the
   * built-in stream selector shares. The stream changes when the file is opened again: the
   * playing track keeps its current stream, so by default the host restarts it at the current
   * position when it is this file and the selection changed. Fails with `NOT_SUPPORTED` when the
   * file has no selectable streams.
   * @zh 保存 foobar2000 为该文件解码的音频流，作为与自带流选择器共用的用户偏好。流在文件重新打开时才切换：正在播放的曲目仍用当前的流，因此该文件正在播放且选择改变时，宿主缺省在当前位置重启它。文件没有可选的音频流时以 `NOT_SUPPORTED` 失败。
   * @experimental
   * @effect write
   * @idempotent
   */
  setAudioStream(params: SetAudioStreamParams): SetAudioStreamResult;

  /**
   * Report whether foobar2000 provides an active visualization stream (required by
   * `subscribeSpectrum` and `getWaveform`).
   * @zh 报告 foobar2000 当前是否提供音频可视化流。`subscribeSpectrum` 与 `getWaveform` 依赖此流。
   */
  isVisualizationAvailable(): IsVisualizationAvailableResult;

  /**
   * Decode a track, or a range of it, into float32 planar PCM delivered through a shared buffer.
   * Returns a task id immediately. For a recognized remote URL with subsong 0, the host reads
   * missing technical information in the background. For streams of unknown duration, specify a
   * finite `end`. If the stream ends early, the host returns the frames decoded so far. The task
   * fails if the range contains no frames. Samples arrive in a `sharedbufferreceived` event on
   * `chrome.webview` along with `audio:pcmReady`. Task failures arrive as `audio:pcmFailed`.
   * @zh 将整首曲目或指定区间解码为 float32 平面 PCM，经共享缓冲交给页面。受理后立即返回任务 ID。远程地址可识别、子曲目序号为 0 且缓存的技术信息不全时，宿主在后台读取信息。网络流时长未知时须指定有限的 `end`。若流提前结束，宿主返回已解出的帧。区间内没有解出任何帧时，任务失败。样本随 `chrome.webview` 的 `sharedbufferreceived` 事件与 `audio:pcmReady` 一起到达。任务失败时，页面收到 `audio:pcmFailed`
   * @experimental
   */
  decodePcm(params: DecodePcmParams): DecodePcmResult;

  /**
   * Cancel a pending decodePcm task started by the same page.
   * @zh 取消本页面发起、尚未结束的 decodePcm 任务。
   * @experimental
   */
  cancelDecodePcm(params: CancelDecodePcmParams): CancelDecodePcmResult;

  /**
   * Request a writable buffer for interleaved stereo float32 PCM. The `sharedbufferreceived`
   * event carries the upload id in `additionalData.id`. Commit within 15 seconds of delivery.
   * @zh 申请可写的双声道 float32 共享缓冲，左右声道交错排列。`sharedbufferreceived` 事件通过 `additionalData.id` 标识上传。请在缓冲送达后 15 秒内提交
   * @experimental
   */
  beginSplice(params: BeginSpliceParams): BeginSpliceResult;

  /**
   * Prepare a transition from the playing track to its known successor. Local and online tracks
   * can be combined in any order. Both must be stereo, have a known duration, support seeking and
   * match the sample rate of the upload. Set `allowRateChange` to accept a next track at another
   * rate. If either decoded sample rate differs from the track information, as with DSD,
   * `details.reason` is `unsupported-source`.
   * @zh 异步准备当前曲目与确定的下一首之间的过渡。本地与在线曲目可以混排。两首曲目都须为双声道、时长已知、可跳转，且采样率与上传片段一致。下一首的采样率不同时，须设置 `allowRateChange`。任一曲目的解码采样率与曲目信息不符时（如 DSD），`details.reason` 为 `unsupported-source`
   * @experimental
   */
  commitSplice(params: CommitSpliceParams): CommitSpliceResult;

  /**
   * Cancel an upload or pending transition. Once the DSP starts replacing samples, playback continues.
   * @zh 取消上传或尚未开始的过渡。DSP 开始替换样本后，过渡继续播放
   * @experimental
   */
  cancelSplice(params: CancelSpliceParams): CancelSpliceResult;

  /**
   * Read the transition in the calling window. A page from the same origin can resume observation after reloading.
   * This is a snapshot. A backward seek may return to `playing` before a query observes `pending`.
   * @zh 查询当前窗口的过渡快照。同一来源的页面重载后可继续接收状态变化。回跳后可能在下次查询前就从 `pending` 回到 `playing`
   * @experimental
   */
  getSpliceState(params: GetSpliceStateParams): GetSpliceStateResult;

  /**
   * Subscribe to live playback PCM audio. Audio chunks played by foobar2000 are copied into
   * a shared memory ring buffer (one dedicated buffer per subscription). The buffer is delivered
   * via a `sharedbufferreceived` event on `chrome.webview` alongside the first audio chunk. When
   * sample rate or channel count changes, a new buffer is allocated (incrementing `epoch`) and
   * `audio:stream` announces the previous epoch has ended. No chunks are delivered while playback
   * is stopped or paused.
   * @zh 订阅 foobar2000 正在播放的实时 PCM 音频。foobar2000 播出的每个音频数据块均拷贝至与页面共享的环形缓冲（每个订阅独立分配）。缓冲随首个音频块通过 `chrome.webview` 的 `sharedbufferreceived` 事件交付；采样率或声道数变更时分配新缓冲并递增 `epoch`，同时通过 `audio:stream` 发送旧纪元结束通知。播放停止或暂停时不派发数据。
   * @experimental
   */
  subscribeStream(params: SubscribeStreamParams): SubscribeStreamResult;

  /**
   * Remove stream subscriptions of the calling page. Their buffers get the `ended` flag and are
   * closed on the host side; no event is sent.
   * @zh 移除本页面的流订阅。它们的缓冲置 `ended` 位并在宿主侧关闭；不发事件。
   * @experimental
   */
  unsubscribeStream(params: UnsubscribeStreamParams): UnsubscribeStreamResult;

  /**
   * Report the shared-buffer support of the calling page, the decode task queue and the stream
   * subscriptions, for tests and diagnostics.
   * @zh 报告调用方页面的共享缓冲支持情况、解码任务队列与流订阅，供测试与排查用。
   * @experimental
   */
  getPcmDebugState(): GetPcmDebugStateResult;
}

export interface Events {
  /**
   * A frame of an `audio.subscribeSpectrum` subscription, at the subscription's `fps` while
   * playing, plus one silence frame when playback pauses or stops. The fields are those of an
   * `audio.getSpectrum` answer for the subscription. Sent to the page that subscribed: by its
   * window id, else by its window handle, else to a page under the same top-level window; when
   * none is found the frame is dropped.
   * @zh `audio.subscribeSpectrum` 订阅的一帧：播放时按订阅的 `fps` 出帧，暂停或停止时另出一帧静音帧。字段同该订阅的 `audio.getSpectrum` 应答。发给订阅的页面：先按它的窗口 id，再按窗口句柄，再找同一顶层窗口下的页面；都找不到就丢弃这一帧。
   * @delivery owner
   * @customName
   */
  spectrum: GetSpectrumResult;

  /**
   * An `audio.generateFullWaveform` request that answered `pending` finished decoding. Every
   * request waiting on the same decode gets its own event, rendered with its own `method`,
   * `scale` and `signed`. Sent to the page that made the request, or to a page under the same
   * top-level window when that one cannot be found, or else to the main window's page.
   * @zh 应答为 `pending` 的 `audio.generateFullWaveform` 请求解码完成。等同一次解码的每个请求各收一个事件，按各自的 `method`、`scale` 与 `signed` 生成。发给发起请求的页面；找不到它时发给同一顶层窗口下的页面，再没有就发给主窗口的页面。
   * @delivery caller
   */
  fullWaveformReady: FullWaveformReadyPayload;

  /**
   * An `audio.generateFullWaveform` request that answered `pending` ended without a waveform:
   * decoding failed, or the request was cancelled with `audio.cancelFullWaveform`. Delivered like
   * `audio:fullWaveformReady`.
   * @zh 应答为 `pending` 的 `audio.generateFullWaveform` 请求没有得到波形就结束了：解码失败，或被 `audio.cancelFullWaveform` 取消。投递范围同 `audio:fullWaveformReady`。
   * @delivery caller
   */
  fullWaveformFailed: FullWaveformFailedPayload;

  /**
   * An `audio.decodePcm` task finished. Its samples reach the page as a `sharedbufferreceived`
   * event on `chrome.webview` with the same `taskId` in `additionalData`, before or after this
   * event. Sent to the page that started the task, only while that page still shows the document
   * that started it.
   * @zh `audio.decodePcm` 任务完成。样本以 `chrome.webview` 上的 `sharedbufferreceived` 事件送达，`additionalData` 里带同一个 `taskId`，可能在本事件之前或之后到达。发给发起任务的页面，且只在该页面仍是发起任务的那个文档时发。
   * @delivery owner
   */
  pcmReady: PcmReadyPayload;

  /**
   * An `audio.decodePcm` task ended without samples. This includes failures to read uncached
   * information for a remote track in the background, a buffer estimate over the limit, decoding
   * errors, loss of trust in the page origin, buffer allocation or delivery errors, and cancellation
   * by `audio.cancelDecodePcm`. Delivered like `audio:pcmReady`.
   * @zh `audio.decodePcm` 任务结束且未交付样本。原因包括在线曲目的技术信息未缓存且后台读取失败、估算的缓冲大小超限、解码失败、页面来源不再可信、缓冲分配或投递失败，以及被 `audio.cancelDecodePcm` 取消。投递范围同 `audio:pcmReady`
   * @delivery owner
   */
  pcmFailed: PcmFailedPayload;

  /**
   * The transition changed state. Only the submitting window receives updates, including after a same-origin reload.
   * Brief intermediate states can be coalesced between samples. After a backward seek,
   * playback may resume without another `pending` event.
   * @zh 过渡状态变化时只通知提交过渡的窗口，同一来源的页面重载后仍可接收。两次采样之间的短暂状态可能合并，回跳后不一定再次收到 `pending` 事件
   * @delivery owner
   * @experimental
   */
  spliceStateChanged: SpliceSnapshot;

  /**
   * The host stopped writing one epoch of an `audio.subscribeStream` buffer because the sample
   * rate or channel count changed; the next epoch's buffer arrives as its own
   * `sharedbufferreceived` event. Other endings (unsubscribe, page gone, host exit) are not
   * reported this way: the buffer's `ended` flag is the signal. Sent to the page that subscribed.
   * @zh 采样率或声道数变了，宿主不再写 `audio.subscribeStream` 缓冲的某一代；下一代缓冲以单独的 `sharedbufferreceived` 事件送达。其他结束方式（退订、页面关闭、宿主退出）不这样通知，以缓冲的 `ended` 标志为准。发给订阅的页面。
   * @delivery owner
   */
  stream: StreamPayload;

  /**
   * foobar2000's output configuration changed, such as the output device.
   * @zh foobar2000 的输出配置变了，比如输出设备。
   * @delivery broadcast
   */
  outputDeviceChanged: void;

  /**
   * foobar2000's playback DSP chain or the settings of one of its entries changed, for example a
   * DSP was added, a preset was loaded or the equalizer's gains were edited. Changes made through
   * `dsp` methods send it too.
   * @zh foobar2000 的播放 DSP 链或其中某一项的设置发生了变化，例如增加了 DSP、载入了预设或修改了均衡器的增益。经 `dsp` 方法所做的改动同样发出该事件。
   * @delivery broadcast
   */
  dspPresetChanged: void;

  /**
   * A ReplayGain setting of foobar2000's playback changed, not only the source mode.
   * @zh foobar2000 播放的某项 ReplayGain 设置变了，不只是音源模式。
   * @delivery broadcast
   */
  replaygainModeChanged: ReplaygainModeChangedPayload;

  /**
   * `audio.setAudioStream` changed the selected audio stream of a file. A change made by
   * another writer, such as the built-in stream selector, reaches pages as `metadb:changed`
   * for the file's tracks.
   * @zh `audio.setAudioStream` 改变了某个文件选中的音频流。其他写入者（如自带流选择器）的改动以该文件曲目的 `metadb:changed` 送达页面。
   * @delivery broadcast
   */
  audioStreamChanged: AudioStreamChangedPayload;
}

/**
 * Band scale: `weighted` is a display curve in `[0, 1]`; `db` is band power in dB, summed over the
 * FFT bins of the band, where a full-scale sine reads 0 dB. Bin output is always `db`.
 * @zh 频带刻度：`weighted` 是 `[0, 1]` 的显示曲线；`db` 是频带功率（dB），按频带内的 FFT 频点求和，满幅正弦读 0 dB。频点输出恒为 `db`。
 */
type SpectrumScale = 'weighted' | 'db';

/**
 * `bins`: the FFT's linear bins as power in dB; `bands`: log-spaced bands, kept for compatibility.
 * @zh `bins`：FFT 的线性频点，功率 dB；`bands`：按对数划分的频带，为兼容保留。
 */
type SpectrumOutput = 'bands' | 'bins';

/**
 * Channel layout of bin output: `mix` averages the power of all channels into `spectrum`; `stereo`
 * delivers the first two channels as `left` and `right`.
 * @zh 频点输出的声道布局：`mix` 把各声道功率平均成 `spectrum`；`stereo` 把前两个声道分别给成 `left` 与 `right`。
 */
type SpectrumChannels = 'mix' | 'stereo';

/**
 * Playback state a frame was computed in.
 * @zh 出帧时的播放状态。
 */
type SpectrumFrameState = 'playing' | 'paused' | 'stopped';

/**
 * Timer behind pushed frames: `high-resolution`, or `standard` on Windows 10 releases before 1803.
 * @zh 推送帧用的定时器：`high-resolution`，Windows 10 1803 之前的版本为 `standard`。
 */
type SpectrumBeatSource = 'high-resolution' | 'standard';

/**
 * `mix` averages the channels; `stereo` keeps the first two apart.
 * @zh `mix` 把各声道平均；`stereo` 分开给前两个声道。
 */
type WaveformChannels = 'mix' | 'stereo';

/**
 * Aggregation of a full-track waveform: window RMS or peak.
 * @zh 整轨波形的取值方式：窗口 RMS 或峰值。
 */
type WaveformMethod = 'rms' | 'peak';

/**
 * Scale of a full-track waveform: `linear`, or `db` where 60 dB below the track's own maximum maps
 * to 0.
 * @zh 整轨波形的刻度：`linear`，或 `db`（比曲目自身最大值低 60 dB 处映射为 0）。
 */
type WaveformScale = 'linear' | 'db';

/**
 * Channels of the visualization stream: all of them, a mono downmix, or only the front or back
 * pair.
 * @zh 可视化流的声道：全部、混成单声道、只取前置或只取后置一对。
 */
type ChannelMode = 'default' | 'mono' | 'front' | 'back';

// ---- subscribeSpectrum ----

interface SubscribeSpectrumParams {
  /**
   * Key of the subscription; subscribing again with the same id replaces that subscription. When
   * omitted, the key is derived from the calling window and `event`.
   * @zh 订阅的键；用同一 id 再订阅会替换该订阅。缺省时由调用方窗口与 `event` 推出。
   * @minLength 1
   */
  subscriptionId?: string;
  /**
   * FFT size, a power of two; other values fail with `INVALID_PARAMS`. Band output raises it for 32
   * or more bands; bin output uses it as given. 65536 is this component's ceiling, not a foobar2000
   * limit, and costs about 1.5 s of PCM per frame.
   * @zh FFT 点数，须为 2 的幂，否则返回 `INVALID_PARAMS`。频带输出在 32 个频带及以上时会提升它；频点输出按给定值用。65536 是本组件自定的上限，不是 foobar2000 的限制，每帧要约 1.5 s 的 PCM。
   * @minimum 256
   * @maximum 65536
   * @default 1024
   */
  fftSize?: Int;
  /**
   * Band output only: number of bands, clamped to 8..`fftSize / 2`.
   * @zh 仅频带输出：频带数，有效范围 8 到 `fftSize / 2`，超出自动钳位
   * @default 48
   */
  bands?: Int;
  /**
   * Frames per second, clamped to 1..60.
   * @zh 每秒帧数，有效范围 1 到 60，超出自动钳位
   * @default 30
   */
  fps?: Int;
  /**
   * Band scale, `weighted` when omitted. With `output: 'bins'` omit it or pass `db`; anything else
   * fails with `INVALID_PARAMS`.
   * @zh 频带刻度，缺省为 `weighted`。`output: 'bins'` 时不传或传 `db`，其他值返回 `INVALID_PARAMS`。
   */
  scale?: SpectrumScale;
  /**
   * What the frames carry; `bands` is ignored for bin output.
   * @zh 帧里给什么；频点输出时忽略 `bands`。
   * @default "bands"
   */
  output?: SpectrumOutput;
  /**
   * Bin output only; `stereo` with band output fails with `INVALID_PARAMS`.
   * @zh 仅频点输出；频带输出配 `stereo` 返回 `INVALID_PARAMS`。
   * @default "mix"
   */
  channels?: SpectrumChannels;
  /**
   * `true` limits this subscription to at most 12 frames per second, usually 10 to 12, while
   * another application is in the foreground; `false` keeps the full rate.
   * @zh 为 `true` 时，别的应用在前台期间本订阅每秒最多 12 帧，通常 10 到 12；`false` 保持全速。
   * @default true
   */
  backgroundThrottle?: boolean;
  /**
   * Lower edge of the frequency range in Hz; bands divide the range logarithmically.
   * @zh 频率范围下限，Hz；频带在范围内按对数划分。
   * @minimum 1
   * @default 20
   */
  minFrequency?: number;
  /**
   * Upper edge in Hz, greater than `minFrequency`. Capped at half the stream's sample rate when
   * frames are computed, and follows it when omitted. A range entirely above that frequency yields
   * silence frames.
   * @zh 上限，Hz，须大于 `minFrequency`。出帧时截到流采样率的一半，缺省时就取它。整个范围都高于它时出静音帧。
   */
  maxFrequency?: number;
  /**
   * Event name the frames are delivered under.
   * @zh 帧所用的事件名。
   * @minLength 1
   * @default "audio:spectrum"
   */
  event?: string;
}

interface SubscribeSpectrumResult {
  /**
   * Subscription identifier, as explicitly specified or derived by the host.
   * @zh 订阅标识符（由调用方指定或由宿主确定）
   */
  subscriptionId: string;
  /**
   * Requested FFT size; frames report the size actually used.
   * @zh 请求的 FFT 点数；帧里报实际用的点数。
   */
  fftSize: Int;
  /**
   * Effective band count after clamping.
   * @zh 钳位生效后的实际频带数
   */
  bands: Int;
  /**
   * Effective frame rate after clamping.
   * @zh 钳位生效后的实际帧率
   */
  fps: Int;
  /**
   * Scale in use; always `db` for bin output.
   * @zh 使用的刻度；频点输出恒为 `db`。
   */
  scale: SpectrumScale;
  /**
   * As requested.
   * @zh 同请求。
   */
  backgroundThrottle: boolean;
  /**
   * Lower edge of the range in Hz, as requested.
   * @zh 范围下限，Hz，同请求。
   */
  minFrequency: number;
  /**
   * Requested upper edge in Hz; `null` when the range follows half the stream's sample rate.
   * @zh 请求的上限，Hz；范围跟随流采样率一半时为 `null`。
   */
  maxFrequency: number | null;
  /**
   * Output registered.
   * @zh 登记的输出。
   */
  output: SpectrumOutput;
  /**
   * Channel layout registered.
   * @zh 登记的声道布局。
   */
  channels: SpectrumChannels;
  /**
   * Event name the frames arrive under.
   * @zh 帧所用的事件名。
   */
  event: string;
  /**
   * `true` once the visualization stream exists, which includes the stopped state; whether audio
   * flows shows in the frames' `state`.
   * @zh 可视化流建好后为 `true`，停止态也算；有没有音频看帧的 `state`。
   */
  streamReady: boolean;
}

// ---- unsubscribeSpectrum ----

interface UnsubscribeSpectrumParams {
  /**
   * Subscription to remove; omit to remove every spectrum subscription of the calling page.
   * @zh 要移除的订阅；缺省移除本页面的全部频谱订阅。
   * @minLength 1
   */
  subscriptionId?: string;
}

interface UnsubscribeSpectrumResult {
  /**
   * Subscriptions removed: 0 or 1 with a `subscriptionId`, any number without. Subscriptions of
   * other pages are never counted or removed.
   * @zh 移除的订阅数：带 `subscriptionId` 时为 0 或 1，不带时为本页面的全部。别的页面的订阅不计也不动。
   */
  removed: Int;
  /**
   * The requested id; empty when none was given.
   * @zh 请求里的 id；没给时为空串。
   */
  subscriptionId: string;
}

// ---- getSpectrum ----

interface GetSpectrumParams {
  /**
   * Compute the frame with this subscription's parameters, bin output included; the other
   * parameters are then ignored. An unknown id fails with `NOT_FOUND`.
   * @zh 用这个订阅的参数出帧，含频点输出；此时其余参数不起作用。未知 id 返回 `NOT_FOUND`。
   * @minLength 1
   */
  subscriptionId?: string;
  /**
   * Used without `subscriptionId`. `0` takes the largest band count among all subscriptions; the
   * value is capped at `fftSize / 2`.
   * @zh 不带 `subscriptionId` 时用。`0` 取所有订阅里最大的频带数；不超过 `fftSize / 2`。
   * @minimum 0
   * @default 0
   */
  bands?: Int;
  /**
   * Used without `subscriptionId`; as in subscribeSpectrum.
   * @zh 不带 `subscriptionId` 时用，同 subscribeSpectrum。
   * @default "weighted"
   */
  scale?: SpectrumScale;
  /**
   * Used without `subscriptionId`; as in subscribeSpectrum.
   * @zh 不带 `subscriptionId` 时用，同 subscribeSpectrum。
   * @minimum 1
   * @default 20
   */
  minFrequency?: number;
  /**
   * Used without `subscriptionId`; as in subscribeSpectrum.
   * @zh 不带 `subscriptionId` 时用，同 subscribeSpectrum。
   */
  maxFrequency?: number;
  /**
   * Without `subscriptionId` only `bands` is accepted: the FFT size then follows the other
   * subscriptions, so bin output needs a subscription of its own.
   * @zh 不带 `subscriptionId` 时只接受 `bands`：这时 FFT 点数跟随其他订阅，频点输出要有自己的订阅。
   * @default "bands"
   */
  output?: SpectrumOutput;
  /**
   * Without `subscriptionId` only `mix` is accepted.
   * @zh 不带 `subscriptionId` 时只接受 `mix`。
   * @default "mix"
   */
  channels?: SpectrumChannels;
}

interface GetSpectrumResult {
  /**
   * Subscription the frame belongs to; absent when the request named none.
   * @zh 帧所属的订阅；请求没指定订阅时不带此键。
   */
  subscriptionId?: string;
  /**
   * Output data format contained in this frame.
   * @zh 当前频谱帧包含的数据格式
   */
  output: SpectrumOutput;
  /**
   * Band frames: one value per band in the frame's `scale`; `weighted` values lie in `[0, 1]`, `db`
   * values have a floor of `-160`. Bin frames with `channels: 'mix'`: one power value in dB per bin.
   * @zh 频带帧：每个频带一个值，刻度为帧的 `scale`；`weighted` 在 `[0, 1]` 内，`db` 下限 `-160`。`channels: 'mix'` 的频点帧：每个频点一个功率值，dB。
   */
  spectrum?: number[];
  /**
   * Bin frames with `channels: 'stereo'`: the first channel, one dB value per bin.
   * @zh `channels: 'stereo'` 的频点帧：第一个声道，每个频点一个 dB 值。
   */
  left?: number[];
  /**
   * Bin frames with `channels: 'stereo'`: the second channel, or the first again for a mono stream.
   * @zh `channels: 'stereo'` 的频点帧：第二个声道，单声道流时重复第一个。
   */
  right?: number[];
  /**
   * Band frames: length of `spectrum`.
   * @zh 频带帧：`spectrum` 的长度。
   */
  bands?: Int;
  /**
   * Bin frames: FFT bin index of the first value; value `i` is centred at
   * `(firstBin + i) * sampleRate / fftSize` Hz. `0`, with empty arrays, when the range holds no bin.
   * @zh 频点帧：第一个值的 FFT 频点序号；第 `i` 个值的中心频率为 `(firstBin + i) * sampleRate / fftSize` Hz。范围内没有频点时为 `0`，数组为空。
   */
  firstBin?: Int;
  /**
   * FFT size actually used.
   * @zh 实际用的 FFT 点数。
   */
  fftSize: Int;
  /**
   * Scale of the values; always `db` for bin frames.
   * @zh 值的刻度；频点帧恒为 `db`。
   */
  scale: SpectrumScale;
  /**
   * Bin frames: the subscription's channel layout.
   * @zh 频点帧：订阅的声道布局。
   */
  channels?: SpectrumChannels;
  /**
   * Bin frames: channel count of the visualization stream; `0` when unknown.
   * @zh 频点帧：可视化流的声道数；未知时为 `0`。
   */
  channelCount?: Int;
  /**
   * Sample rate of the visualization stream in Hz; `0` when unknown.
   * @zh 可视化流的采样率，Hz；未知时为 `0`。
   */
  sampleRate: Int;
  /**
   * Lower edge of the frequency range in Hz.
   * @zh 频率范围下限，Hz。
   */
  minFrequency: number;
  /**
   * Upper edge in Hz: the requested one capped at `sampleRate / 2`, or `sampleRate / 2` when none
   * was given.
   * @zh 上限，Hz：请求的上限截到 `sampleRate / 2`，没给时就是 `sampleRate / 2`。
   */
  maxFrequency: number;
  /**
   * Paused or stopped frames are silence.
   * @zh 暂停或停止时的帧是静音帧。
   */
  state: SpectrumFrameState;
  /**
   * Seconds since the visualization stream last started; the frame is computed from the `fftSize`
   * samples ending at this time.
   * @zh 可视化流上次起播以来的秒数；帧由截至此刻的 `fftSize` 个样本算出。
   */
  streamTime: number;
  /**
   * Host system time when the frame was computed, Unix epoch milliseconds.
   * @zh 宿主算出这一帧时的系统时间，Unix 纪元毫秒。
   */
  hostTime: number;
}

// ---- getSpectrumDebugState ----

interface GetSpectrumDebugStateResult {
  /**
   * At least one spectrum subscription is registered.
   * @zh 至少登记了一个频谱订阅。
   */
  active: boolean;
  /**
   * The beat thread that pushes frames is running.
   * @zh 推送帧的计时线程在运行。
   */
  timerRunning: boolean;
  /**
   * Deprecated; always `0`.
   * @zh 已废弃，恒为 `0`。
   */
  timerHwnd: Int;
  /**
   * Timer of the beat thread; `null` while it is not running.
   * @zh 计时线程用的定时器；线程没在运行时为 `null`。
   */
  beatSource: SpectrumBeatSource | null;
  /**
   * Current beat in milliseconds, 1000 / `effectiveFps`; `null` while the beat thread is not running.
   * @zh 当前拍长，毫秒，即 1000 / `effectiveFps`；计时线程没在运行时为 `null`。
   */
  beatIntervalMs: number | null;
  /**
   * Beats dropped because the previous one had not reached the main thread yet; cumulative.
   * @zh 因上一拍还没到主线程而丢掉的拍数，累计值。
   */
  beatsCoalesced: Int;
  /**
   * Largest FFT size requested among all subscriptions; each still computes with its own.
   * @zh 所有订阅请求的最大 FFT 点数；各订阅仍按自己的算。
   */
  effectiveFftSize: Int;
  /**
   * Largest frame rate requested among all subscriptions.
   * @zh 所有订阅请求的最大帧率。
   */
  effectiveFps: Int;
  /**
   * Largest band count requested among all subscriptions.
   * @zh 所有订阅请求的最大频带数。
   */
  effectiveBands: Int;
  /**
   * Ticks the pushed frames will skip because the last one ran over its interval.
   * @zh 因上一拍超时而要跳过的推送拍数。
   */
  skipFrames: Int;
  /**
   * FFTs computed since the host started; flat while playback is paused or stopped.
   * @zh 宿主启动以来算过的 FFT 次数；暂停或停止时不增长。
   */
  framesComputed: Int;
  /**
   * The visualization stream exists.
   * @zh 可视化流已建好。
   */
  streamReady: boolean;
  /**
   * Length of `subscriptions`.
   * @zh `subscriptions` 的长度。
   */
  subscriptionCount: Int;
  /**
   * Length of `dispatchTargets`.
   * @zh `dispatchTargets` 的长度。
   */
  dispatchTargetCount: Int;
  /**
   * Every spectrum subscription of every page.
   * @zh 所有页面的全部频谱订阅。
   */
  subscriptions: SpectrumDebugSubscription[];
  /**
   * Windows the pushed frames are delivered to.
   * @zh 推送帧的投递目标窗口。
   */
  dispatchTargets: SpectrumDebugTarget[];
  /**
   * WebView2 instances in the component.
   * @zh 组件里的 WebView2 实例数。
   */
  instanceCount: Int;
  /**
   * Window handle of the calling page, as a number; `0` when unknown.
   * @zh 调用方页面的窗口句柄，数值；未知时为 `0`。
   */
  callerHwnd: Int;
  /**
   * Window id of the calling page; empty when unknown.
   * @zh 调用方页面的窗口 id；未知时为空串。
   */
  callerWindowId: string;
  /**
   * The calling page owns at least one subscription.
   * @zh 调用方页面至少拥有一个订阅。
   */
  callerOwnsSubscription: boolean;
  /**
   * Handle of the foreground window, as a number.
   * @zh 前台窗口的句柄，数值。
   */
  foregroundHwnd: Int;
  /**
   * Process id of the foreground window.
   * @zh 前台窗口所属进程的 id。
   */
  foregroundPid: Int;
  /**
   * The foreground window belongs to another process, so the background frame limit applies.
   * @zh 前台窗口属于别的进程，后台限帧此时生效。
   */
  foregroundIsExternal: boolean;
  /**
   * Title of the foreground window.
   * @zh 前台窗口的标题。
   */
  foregroundTitle: string;
}

interface SpectrumDebugSubscription {
  /**
   * The subscription's key.
   * @zh 订阅的键。
   */
  token: string;
  /**
   * Window id of the subscribing page.
   * @zh 订阅页面的窗口 id。
   */
  windowId: string;
  /**
   * Handle of the window that owns the subscription, as a number.
   * @zh 拥有该订阅的窗口句柄，数值。
   */
  ownerHwnd: Int;
  /**
   * Event name of the frames.
   * @zh 帧的事件名。
   */
  event: string;
  /**
   * Requested FFT size.
   * @zh 请求的 FFT 点数。
   */
  fftSize: Int;
  /**
   * Frame rate after clamping.
   * @zh 夹取后的帧率。
   */
  fps: Int;
  /**
   * Band count after clamping.
   * @zh 夹取后的频带数。
   */
  bands: Int;
  /**
   * Scale in use.
   * @zh 使用的刻度。
   */
  scale: SpectrumScale;
  /**
   * As requested.
   * @zh 同请求。
   */
  backgroundThrottle: boolean;
  /**
   * Lower edge of the range in Hz.
   * @zh 范围下限，Hz。
   */
  minFrequency: number;
  /**
   * Requested upper edge in Hz; `null` when the range follows half the stream's sample rate.
   * @zh 请求的上限，Hz；跟随流采样率一半时为 `null`。
   */
  maxFrequency: number | null;
  /**
   * Output in use.
   * @zh 使用的输出。
   */
  output: SpectrumOutput;
  /**
   * Channel layout in use.
   * @zh 使用的声道布局。
   */
  channels: SpectrumChannels;
}

interface SpectrumDebugTarget {
  /**
   * Window id the frames go to.
   * @zh 帧投递到的窗口 id。
   */
  windowId: string;
  /**
   * Handle of that window, as a number.
   * @zh 该窗口的句柄，数值。
   */
  ownerHwnd: Int;
  /**
   * Event name of the frames.
   * @zh 帧的事件名。
   */
  event: string;
}

// ---- getWaveform ----

interface GetWaveformParams {
  /**
   * Window length in seconds, greater than 0.
   * @zh 窗口长度，秒，须大于 0。
   * @maximum 1
   * @default 0.05
   */
  duration?: number;
  /**
   * When `true`, preserves bipolar PCM waveform clamped to `[-1, 1]`; when `false`, maps magnitude from -70..0 dB to `[0, 1]`.
   * @zh 为 `true` 时保留 PCM 双极性幅度并钳位至 `[-1, 1]`；为 `false` 时将 -70 到 0 dB 幅度映射到 `[0, 1]`
   * @default false
   */
  signed?: boolean;
  /**
   * `mix` averages the channels into `waveform`; `stereo` returns the first two channels as `left`
   * and `right`.
   * @zh `mix` 把各声道平均成 `waveform`；`stereo` 把前两个声道分别给成 `left` 与 `right`。
   * @default "mix"
   */
  channels?: WaveformChannels;
  /**
   * Thin the window to this many evenly spaced samples, without averaging; every sample is
   * returned when omitted.
   * @zh 把窗口抽成这么多个等距样本，不做平均；缺省返回全部样本。
   * @minimum 2
   * @maximum 65536
   */
  points?: Int;
}

interface GetWaveformResult {
  /**
   * `mix` answers: one value per sample.
   * @zh `mix` 应答：每个样本一个值。
   */
  waveform?: number[];
  /**
   * `stereo` answers: the first channel.
   * @zh `stereo` 应答：第一个声道。
   */
  left?: number[];
  /**
   * `stereo` answers: the second channel; a copy of `left` when the stream has one channel.
   * @zh `stereo` 应答：第二个声道；流只有一个声道时与 `left` 相同。
   */
  right?: number[];
  /**
   * Window length in seconds, as requested.
   * @zh 窗口长度，秒，同请求。
   */
  duration: number;
  /**
   * As requested.
   * @zh 同请求。
   */
  signed: boolean;
  /**
   * As requested.
   * @zh 同请求。
   */
  channels: WaveformChannels;
  /**
   * Sample rate of the visualization stream in Hz.
   * @zh 可视化流的采样率，Hz。
   */
  sampleRate: Int;
  /**
   * Channel count of the visualization stream; `1` after setChannelMode with `mono`.
   * @zh 可视化流的声道数；setChannelMode 设为 `mono` 后为 `1`。
   */
  channelCount: Int;
}

// ---- setChannelMode ----

interface SetChannelModeParams {
  /**
   * Channels the visualization stream carries.
   * @zh 可视化流带的声道。
   * @default "default"
   */
  mode?: ChannelMode;
}

interface SetChannelModeResult {
  /**
   * The mode now in effect.
   * @zh 现在生效的模式。
   */
  mode: ChannelMode;
}

// ---- analyzeBPM ----

interface AnalyzeBPMParams {
  /**
   * Track path; a `|subsong:N` suffix selects a subsong.
   * @zh 曲目路径；带 `|subsong:N` 后缀时选子曲目。
   * @minLength 1
   * @security MediaRead
   */
  path: string;
}

interface AnalyzeBPMResult {
  /**
   * Value of the `BPM` tag, between 0 and 500 (exclusive); a tag outside that range fails with
   * `NOT_FOUND`.
   * @zh `BPM` 标签的值，在 0 与 500 之间（不含两端）；超出这个范围返回 `NOT_FOUND`。
   */
  bpm: number;
  /**
   * Always `1`.
   * @zh 恒为 `1`。
   */
  confidence: number;
  /**
   * Always `metadata`.
   * @zh 恒为 `metadata`。
   */
  source: 'metadata';
}

// ---- generateFullWaveform ----

interface GenerateFullWaveformParams {
  /**
   * Track path; a `|subsong:N` suffix selects a subsong.
   * @zh 曲目路径；带 `|subsong:N` 后缀时选子曲目。
   * @minLength 1
   * @security MediaRead
   */
  path: string;
  /**
   * Subsong index, 0-based; takes precedence over a subsong in `path`.
   * @zh 子曲目序号，从 0 起；优先于路径里的子曲目。
   * @minimum 0
   */
  cueIndex?: Int;
  /**
   * Waveform point resolution, clamped to 64..4096. Audio is decoded once per resolution;
   * subsequent variations are computed from cache.
   * @zh 采样点数，有效范围 64 到 4096，超出自动钳位。相同点数仅解码一次，其他显示选项从缓存计算
   * @default 256
   */
  resolution?: Int;
  /**
   * How each point is taken.
   * @zh 每个点的取值方式。
   * @default "rms"
   */
  method?: WaveformMethod;
  /**
   * Scale of the points: `linear`, or `db`, where 60 dB below the track's own maximum maps to 0.
   * Ignored when `signed` is set.
   * @zh 点的刻度：`linear`，或 `db`（比曲目自身最大值低 60 dB 处映射为 0）；`signed` 时忽略。
   * @default "linear"
   */
  scale?: WaveformScale;
  /**
   * Keep PCM polarity; points fall in `[-1, 1]`.
   * @zh 保留 PCM 正负；点在 `[-1, 1]` 内。
   * @default false
   */
  signed?: boolean;
  /**
   * Answer from the cache when possible.
   * @zh 能用缓存时直接用缓存回答。
   * @default true
   */
  preferCache?: boolean;
}

interface GenerateFullWaveformResult {
  /**
   * `ready`: the waveform is in this answer. `pending`: it arrives as an event for `taskId`.
   * @zh `ready`：波形在本应答里。`pending`：它随 `taskId` 的事件到达。
   */
  status: 'ready' | 'pending';
  /**
   * The answer came from the cache.
   * @zh 应答来自缓存。
   */
  cached: boolean;
  /**
   * Identifies the task in events and cancelFullWaveform; `pending` answers only.
   * @zh 在事件与 cancelFullWaveform 里标识任务；只有 `pending` 应答带。
   */
  taskId?: string;
  /**
   * `ready` answers: the points, normalized by `maxAmplitude`.
   * @zh `ready` 应答：各点，按 `maxAmplitude` 归一化。
   */
  waveform?: number[];
  /**
   * `ready` answers: the largest value of the selected sequence before normalization, in linear
   * full-scale units. On the `linear` scale `waveform[i] * maxAmplitude` restores the level; on
   * `db`, dBFS is `(v * 60 - 60) + 20 * log10(maxAmplitude)`.
   * @zh `ready` 应答：归一化前所选序列的最大值，线性满幅单位。`linear` 刻度下 `waveform[i] * maxAmplitude` 还原电平；`db` 刻度下 dBFS 为 `(v * 60 - 60) + 20 * log10(maxAmplitude)`。
   */
  maxAmplitude?: number;
  /**
   * `ready` answers: track length in seconds.
   * @zh `ready` 应答：曲目长度，秒。
   */
  duration?: number;
  /**
   * `ready` answers: actual decoded PCM sample rate in Hz, which can differ from the file's
   * nominal sample rate.
   * @zh `ready` 应答：实际解码 PCM 的采样率，Hz，可能不同于文件的标称采样率。
   */
  sampleRate?: Int;
  /**
   * `ready` answers: actual decoded PCM channel count.
   * @zh `ready` 应答：实际解码 PCM 的声道数。
   */
  channels?: Int;
  /**
   * Point count in use.
   * @zh 使用的点数。
   */
  resolution: Int;
  /**
   * As requested.
   * @zh 同请求。
   */
  method: WaveformMethod;
  /**
   * As requested.
   * @zh 同请求。
   */
  scale: WaveformScale;
  /**
   * As requested.
   * @zh 同请求。
   */
  signed: boolean;
  /**
   * The requested path.
   * @zh 请求里的路径。
   */
  path: string;
}

// ---- cancelFullWaveform ----

interface CancelFullWaveformParams {
  /**
   * Task id from a `pending` answer of generateFullWaveform.
   * @zh generateFullWaveform 的 `pending` 应答里的任务 id。
   * @minLength 1
   */
  taskId: string;
}

interface CancelFullWaveformResult {
  /**
   * `false` when the task has already ended, does not exist or belongs to another page; these
   * cases are not told apart. A cancelled task receives one `audio:fullWaveformFailed` with
   * `code: 'CANCELLED'`.
   * @zh 为 `false` 表示任务已结束、不存在或属于别的页面，三者不区分。被取消的任务收到一次 `code: 'CANCELLED'` 的 `audio:fullWaveformFailed`。
   */
  cancelled: boolean;
}

// ---- getOutputInfo ----

interface GetOutputInfoResult {
  /**
   * Volume in dB, `-100` (silence) to `0` (full).
   * @zh 音量，dB，`-100`（静音）到 `0`（最大）。
   */
  volume: number;
  /**
   * The same volume as a linear percentage, `100 * 10^(volume / 20)`.
   * @zh 同一音量的线性百分比，`100 * 10^(volume / 20)`。
   */
  volumePercent: number;
}

// ---- getStreamInfo ----

interface GetStreamInfoResult {
  /**
   * A track is playing or paused; the other fields are present only then.
   * @zh 有曲目在播放或暂停；只有这时才带其余字段。
   */
  playing: boolean;
  /**
   * Sample rate in Hz.
   * @zh 采样率，Hz。
   */
  sampleRate?: Int;
  /**
   * Channel count.
   * @zh 声道数。
   */
  channels?: Int;
  /**
   * Bitrate in kbps.
   * @zh 码率，kbps。
   */
  bitrate?: Int;
  /**
   * Codec name as foobar2000 reports it, or `unknown`.
   * @zh foobar2000 报的编码名，没有时为 `unknown`。
   */
  codec?: string;
  /**
   * Track length in seconds.
   * @zh 曲目长度，秒。
   */
  duration?: number;
}

// ---- getAudioStreams, getAudioStreamSelection, setAudioStream ----

interface GetAudioStreamsParams {
  /**
   * File path; a `|subsong:N` suffix is ignored.
   * @zh 文件路径；`|subsong:N` 后缀被忽略。
   * @minLength 1
   * @security MediaRead
   */
  path: string;
}

interface GetAudioStreamsResult {
  /**
   * The requested path.
   * @zh 请求里的路径。
   */
  path: string;
  /**
   * The streams in index order; empty when the file's input offers no stream information.
   * @zh 按序号排列的流；文件的输入不提供流信息时为空。
   */
  streams: AudioStreamInfo[];
}

interface AudioStreamInfo {
  /**
   * Zero-based index, the value `setAudioStream` takes.
   * @zh 从 0 起的序号，也是 `setAudioStream` 接受的值。
   */
  index: Int;
  /**
   * The input's default stream.
   * @zh 输入的默认流。
   */
  default: boolean;
  /**
   * The stream foobar2000 decodes: the user's preference, else the default.
   * @zh foobar2000 解码的流：有用户偏好时取偏好，否则取默认流。
   */
  selected: boolean;
  /**
   * Codec name from the stream's `codec` info field.
   * @zh 流的 `codec` 信息字段里的编码名。
   */
  codec?: string;
  /**
   * Bitrate in kbps, from the `bitrate` info field.
   * @zh 码率，kbps，取自 `bitrate` 信息字段。
   */
  bitrate?: Int;
  /**
   * Sample rate in Hz, from the `samplerate` info field.
   * @zh 采样率，Hz，取自 `samplerate` 信息字段。
   */
  sampleRate?: Int;
  /**
   * Channel count, from the `channels` info field.
   * @zh 声道数，取自 `channels` 信息字段。
   */
  channels?: Int;
  /**
   * Language code from the `stream_language` info field, such as `eng`.
   * @zh 语言代码，取自 `stream_language` 信息字段，如 `eng`。
   */
  language?: string;
  /**
   * Every info field of the stream as foobar2000 reports it.
   * @zh foobar2000 报告的该流的全部信息字段。
   */
  info: Record<string, string>;
}

interface GetAudioStreamSelectionParams {
  /**
   * File path; a `|subsong:N` suffix is ignored.
   * @zh 文件路径；`|subsong:N` 后缀被忽略。
   * @minLength 1
   * @security MediaRead
   */
  path: string;
}

interface GetAudioStreamSelectionResult {
  /**
   * The requested path.
   * @zh 请求里的路径。
   */
  path: string;
  /**
   * Index of the stream foobar2000 decodes; `null` when the file's input offers no stream
   * information.
   * @zh foobar2000 解码的流的序号；文件的输入不提供流信息时为 `null`。
   */
  selectedIndex: Int | null;
}

interface SetAudioStreamParams {
  /**
   * File path; a `|subsong:N` suffix is ignored.
   * @zh 文件路径；`|subsong:N` 后缀被忽略。
   * @minLength 1
   * @security MediaRead
   */
  path: string;
  /**
   * Index of the stream to decode; omit to clear the preference and use the default stream. An
   * index beyond the stream count fails with `INVALID_PARAMS`.
   * @zh 要解码的流的序号；省略则清除偏好，改用默认流。超过流数量的序号返回 `INVALID_PARAMS`。
   * @minimum 0
   */
  index?: Int;
  /**
   * Restart the playing track at its current position when it is this file and the selected
   * stream changed. With `false` the new stream applies the next time the file is opened.
   * @zh 该文件正在播放且选中的流改变时，在当前位置重启该曲目。为 `false` 时，新流在下次打开该文件时生效。
   * @default true
   */
  restart?: boolean;
}

interface SetAudioStreamResult {
  /**
   * The requested path.
   * @zh 请求里的路径。
   */
  path: string;
  /**
   * Index of the stream foobar2000 decodes after the change.
   * @zh 变化后 foobar2000 解码的流的序号。
   */
  selectedIndex: Int;
  /**
   * The playing track was restarted.
   * @zh 宿主重启了正在播放的曲目。
   */
  restarted: boolean;
}

interface AudioStreamChangedPayload {
  /**
   * Path of the file, as given to `audio.setAudioStream`.
   * @zh 文件路径，同传给 `audio.setAudioStream` 的路径。
   */
  path: string;
  /**
   * Index of the stream foobar2000 decodes after the change.
   * @zh 变化后 foobar2000 解码的流的序号。
   */
  selectedIndex: Int;
}

// ---- isVisualizationAvailable ----

interface IsVisualizationAvailableResult {
  /**
   * foobar2000 offers a visualization stream.
   * @zh foobar2000 提供可视化流。
   */
  available: boolean;
}

// ---- decodePcm ----

interface DecodePcmParams {
  /**
   * Path of the track to decode; a `|subsong:N` suffix selects a subsong.
   * @zh 要解码的曲目路径；带 `|subsong:N` 后缀时选子曲目。
   * @minLength 1
   * @security MediaRead
   */
  path: string;
  /**
   * Cue subsong index, 0-based; takes precedence over a subsong in `path`.
   * @zh cue 子曲目序号，从 0 起；优先于路径里的子曲目。
   * @minimum 0
   */
  cueIndex?: Int;
  /**
   * Start of the range, in seconds.
   * @zh 起点，秒。
   * @minimum 0
   */
  start?: number;
  /**
   * End of the range in seconds. Must be finite and greater than `start`. Required for streams
   * of unknown duration. Otherwise defaults to the end of the track and is capped at its length.
   * @zh 区间终点，单位为秒，须为大于 `start` 的有限数值。网络流时长未知时必填。时长已知时缺省到曲目末尾，超过曲目长度时按末尾截取
   * @minimum 0
   */
  end?: number;
  /**
   * Sample rate to convert to with foobar2000's resampler; defaults to the source rate.
   * @zh 用 foobar2000 的重采样器转换到的采样率；缺省用源采样率。
   * @minimum 8000
   * @maximum 192000
   */
  sampleRate?: Int;
  /**
   * Average all channels into one.
   * @zh 各声道等权平均成单声道。
   */
  mono?: boolean;
  /**
   * Apply foobar2000's ReplayGain settings as of the request, before resampling or mixing down to mono.
   * @zh 在重采样和混合为单声道之前，按提交请求时的 foobar2000 设置应用回放增益
   * @default false
   */
  replayGain?: boolean;
}

interface DecodePcmResult {
  /**
   * Identifies the task in events, shared-buffer metadata and cancelDecodePcm; `pcm_N`.
   * @zh 在事件、共享缓冲附带数据与 cancelDecodePcm 里标识这个任务，形如 `pcm_N`。
   */
  taskId: string;
  /**
   * Always `pending`: decoded PCM is never cached.
   * @zh 恒为 `pending`：解码结果不缓存。
   */
  status: 'pending';
}

// ---- cancelDecodePcm ----

interface CancelDecodePcmParams {
  /**
   * Task id from the decodePcm answer.
   * @zh decodePcm 应答里的任务 id。
   * @minLength 1
   */
  taskId: string;
}

interface CancelDecodePcmResult {
  /**
   * `false` when the task has already ended, does not exist or belongs to another page; these
   * cases are not told apart. A cancelled task receives one `audio:pcmFailed` with
   * `code: 'CANCELLED'`.
   * @zh 为 `false` 表示任务已结束、不存在或属于别的页面，三者不区分。被取消的任务收到一次 `code: 'CANCELLED'` 的 `audio:pcmFailed`。
   */
  cancelled: boolean;
}

interface BeginSpliceParams {
  /**
   * Number of stereo frames, up to 64 MiB of samples.
   * @zh 双声道帧数，样本总量上限为 64 MiB
   * @minimum 1
   * @maximum 8388608
   */
  frames: Int;
  /**
   * The buffer must have two channels.
   * @zh 声道数须为 2
   * @minimum 2
   * @maximum 2
   */
  channels: Int;
  /**
   * Sample rate of the decoded PCM from the playing track, in Hz. The next track must use the same
   * rate unless `audio.commitSplice` sets `allowRateChange`.
   * @zh 当前曲目解码后的 PCM 采样率，单位为 Hz。下一首须与它相同，除非 `audio.commitSplice` 设置了 `allowRateChange`
   * @minimum 3000
   * @maximum 768000
   */
  sampleRate: Int;
}

interface BeginSpliceResult {
  /**
   * Identifies the upload and the resulting transition.
   * @zh 上传与过渡共用的标识
   */
  id: string;
}

interface SpliceFrom {
  /**
   * The playing track. Use `track.handle` to include the subsong index for a cue sheet.
   * @zh 正在播放的曲目。CUE 子曲目须传入带序号的 `track.handle`
   * @minLength 1
   */
  path: string;
  /**
   * Position in seconds where the mix starts. The current track must last through `leaveAt + switchAt`.
   * @zh 从当前曲目的第几秒开始替换原声。`leaveAt + switchAt` 不能超过当前曲目的时长
   * @minimum 0
   */
  leaveAt: number;
}

interface SpliceTo {
  /**
   * The next track. Use `track.handle` to include the subsong index for a cue sheet.
   * @zh 下一首曲目。CUE 子曲目须传入带序号的 `track.handle`
   * @minLength 1
   */
  path: string;
  /**
   * Position in seconds where the next track resumes. Allow at least the duration of the mix after `switchAt`.
   * @zh 片段结束后，从下一首的第几秒接回原声。`enterAt` 不能小于片段在 `switchAt` 之后的时长
   * @minimum 0
   */
  enterAt: number;
}

interface CommitSpliceParams {
  /**
   * Upload id returned by `audio.beginSplice` in this document.
   * @zh 当前文档调用 `audio.beginSplice` 得到的上传标识
   * @minLength 1
   */
  id: string;
  /**
   * Current track and cut position.
   * @zh 当前曲目与切入位置
   * @security MediaRead
   * @pathKey path
   */
  from: SpliceFrom;
  /**
   * Next track and return position.
   * @zh 下一首曲目与接回位置
   * @security MediaRead
   * @pathKey path
   */
  to: SpliceTo;
  /**
   * Time in the segment, in seconds, when the player switches tracks. Defaults to the midpoint.
   * @zh 播放器从片段的第几秒起显示下一首，默认取片段中点
   * @minimum 0
   */
  switchAt?: number;
  /**
   * Accept a next track whose sample rate differs from the upload. It resumes at its own rate after
   * the mix. This requires foobar2000's Default output in shared mode. Other outputs pause when the
   * rate changes, so the commit fails with `format-mismatch`.
   * @zh 接受采样率与上传片段不同的下一首，片段结束后按它自己的采样率播放。只适用于 foobar2000 的“默认”输出（共享模式）。其他输出更换采样率时会停顿，提交以 `format-mismatch` 失败
   * @default false
   */
  allowRateChange?: boolean;
}

type SpliceReason =
  | 'invalid-params' | 'format-mismatch' | 'unsupported-source' | 'source-mismatch' | 'next-mismatch'
  | 'too-late' | 'busy' | 'jit-active' | 'incompatible-chain' | 'unsupported' | 'prepare-failed'
  | 'cancelled' | 'next-changed' | 'playback-changed' | 'stopped' | 'seek' | 'chain-changed'
  | 'position-unknown' | 'source-ended';

interface SpliceSnapshot {
  /**
   * Upload id returned by `audio.beginSplice`.
   * @zh `audio.beginSplice` 返回的上传标识
   */
  id: string;
  /**
   * Preparation and the wait for the first replacement frame both count as `pending`.
   * @zh 后台准备和等待切入都属于 `pending`
   */
  state: 'pending' | 'playing' | 'finished' | 'aborted';
  /**
   * Non-fatal differences between the uploaded audio and either join.
   * @zh 片段两端与原声的偏差提示，不影响播放
   */
  warnings: string[];
  /**
   * Machine-readable cause of an aborted transition.
   * @zh 过渡中止时可供程序判断的原因
   */
  reason?: SpliceReason;
  /**
   * Explanation of the interruption, present only when aborted.
   * @zh 中止原因的详细说明，仅在中止时提供
   */
  message?: string;
}

interface CommitSpliceResult {
  /**
   * Snapshot after preparation.
   * @zh 准备完成时的状态快照
   */
  splice: SpliceSnapshot;
}

interface CancelSpliceParams {
  /**
   * Upload or transition to cancel.
   * @zh 要取消的上传或过渡标识
   * @minLength 1
   */
  id: string;
}

interface CancelSpliceResult {
  /**
   * True only if this call prevented the transition from starting.
   * @zh 仅当本次取消阻止了过渡开始时为真
   */
  cancelled: boolean;
  /**
   * State after the cancellation attempt.
   * @zh 尝试取消后的状态快照
   */
  splice: SpliceSnapshot;
}

interface GetSpliceStateParams {
  /**
   * Include the last terminal state when its id matches. Omit to query only the active transition.
   * @zh 指定标识时也可查询最近一次结束的过渡。省略时只查询当前过渡
   * @minLength 1
   */
  id?: string;
}

interface GetSpliceStateResult {
  /**
   * Null when no matching transition belongs to this window and origin.
   * @zh 当前窗口和来源没有匹配的过渡时为 null
   */
  splice: SpliceSnapshot | null;
}

// ---- subscribeStream ----

interface SubscribeStreamParams {
  /**
   * Custom subscription ID; when omitted, the host generates one (`pcmstream_N`).
   * Re-subscribing with an existing ID from the same page replaces the previous subscription.
   * @zh 调用方指定的订阅 ID；缺省时由宿主自动生成（`pcmstream_N`）。同页面重复使用相同 ID 订阅将替换既有订阅
   * @minLength 1
   */
  subscriptionId?: string;
  /**
   * Callback interval to request from foobar2000, in seconds. The core rounds it to its own tick of
   * about 16 ms and never goes above 200 ms; one subscription asking for a short interval shortens
   * it for every stream subscription in the component. Defaults to the core's 200 ms.
   * @zh 向 foobar2000 请求的回调间隔，秒。核心按自己约 16 ms 的节拍取整，最长 200 ms；一个订阅要短间隔，全组件的流订阅都会跟着变短。缺省用核心的 200 ms。
   * @minimum 0.01
   * @maximum 0.2
   */
  interval?: number;
  /**
   * Ring buffer length, in seconds. Reduced when the buffer would exceed 64 MiB.
   * @zh 环形缓冲长度，秒。整块缓冲超过 64 MiB 时按 64 MiB 折算。
   * @minimum 0.1
   * @maximum 10
   * @default 1
   */
  bufferSeconds?: number;
}

interface SubscribeStreamResult {
  /**
   * Subscription ID, as specified by caller or generated by host.
   * @zh 订阅 ID（调用方指定或宿主自动生成）
   */
  subscriptionId: string;
  /**
   * Interval requested from the core; absent when the core's default is used.
   * @zh 实际请求核心的间隔；交给核心缺省时不带此键。
   */
  interval?: number;
  /**
   * Ring buffer length registered, in seconds.
   * @zh 登记的环形缓冲长度，秒。
   */
  bufferSeconds: number;
}

// ---- unsubscribeStream ----

interface UnsubscribeStreamParams {
  /**
   * Subscription to remove; omit to remove every stream subscription of the calling page.
   * @zh 要移除的订阅；缺省移除本页面的全部流订阅。
   * @minLength 1
   */
  subscriptionId?: string;
}

interface UnsubscribeStreamResult {
  /**
   * Subscriptions removed: 0 or 1 with a `subscriptionId`, any number without. Subscriptions of
   * other pages are never counted or removed.
   * @zh 移除的订阅数：带 `subscriptionId` 时为 0 或 1，不带时为本页面的全部。别的页面的订阅不计也不动。
   */
  removed: Int;
}

// ---- getPcmDebugState ----

interface GetPcmDebugStateResult {
  /**
   * Shared-buffer support of the calling page; both flags are `false` when the page cannot be
   * located.
   * @zh 调用方页面的共享缓冲支持情况；找不到页面时两个标志都为 `false`。
   */
  runtime: PcmRuntimeState;
  /**
   * Queue shared by offline decoding and transition preparation.
   * @zh 离线解码与过渡准备共用的任务队列
   */
  decode: PcmDecodeState;
  /**
   * The stream capture callback and every stream subscription of every page.
   * @zh 流捕获回调与所有页面的全部流订阅。
   */
  stream: PcmStreamState;
  /**
   * Resources held by playback transitions.
   * @zh 播放过渡占用的资源
   */
  splice: PcmSpliceState;
}

interface PcmSpliceState {
  /**
   * Plans being prepared, playing, or awaiting release after the last reader exits.
   * @zh 正在准备、播放或等待读者退出后回收的计划数
   */
  plans: Int;
  /**
   * Writable upload buffers still open on the host.
   * @zh 宿主尚未关闭的可写上传缓冲数
   */
  uploads: Int;
  /**
   * In-flight readers that can delay plan reclamation.
   * @zh 可能推迟计划回收的读者数
   */
  readers: Int;
  /**
   * Whether the transition DSP is installed in the playback chain.
   * @zh 播放链中是否存在过渡 DSP
   */
  inChain: boolean;
}

interface PcmStreamState {
  /**
   * The component has a capture callback registered with the core; `false` when no subscription
   * exists.
   * @zh 组件在核心登记了捕获回调；没有订阅时为 `false`。
   */
  callbackRegistered: boolean;
  /**
   * Interval currently requested from the core, in seconds; absent when the core's default is used.
   * @zh 当前向核心请求的间隔，秒；交给核心缺省时不带此键。
   */
  interval?: number;
  /**
   * Chunks the callback has received since the component loaded.
   * @zh 组件加载以来回调收到的块数。
   */
  chunkCount: Int;
  /**
   * CPU cycles the callback has spent in total, from `QueryThreadCycleTime`.
   * @zh 回调累计消耗的 CPU 周期，按 `QueryThreadCycleTime` 计。
   */
  chunkCycles: Int;
  /**
   * Every live stream subscription.
   * @zh 全部在途的流订阅。
   */
  subscriptions: PcmStreamDebugEntry[];
}

interface PcmStreamDebugEntry {
  /**
   * The subscription's id.
   * @zh 订阅 id。
   */
  subscriptionId: string;
  /**
   * Window id of the subscribing page.
   * @zh 订阅页面的窗口 id。
   */
  windowId: string;
  /**
   * Buffer generation, `0` before the first chunk of audio arrived.
   * @zh 缓冲代数，首块音频到达前为 `0`。
   */
  epoch: Int;
  /**
   * Frames the current ring holds; `0` before the first chunk.
   * @zh 当前环的容量（帧）；首块前为 `0`。
   */
  capacityFrames: Int;
  /**
   * Frames written into the current ring so far, wrapping at 2^32.
   * @zh 当前环累计写入的帧数，2^32 回绕。
   */
  writeFrames: Int;
}

interface PcmRuntimeState {
  /**
   * Version of the WebView2 runtime installed on the machine, such as `153.0.4234.48`; empty when
   * it cannot be read.
   * @zh 本机安装的 WebView2 运行时版本，如 `153.0.4234.48`；读不到时为空串。
   */
  version: string;
  /**
   * The page's environment can create shared buffers (`ICoreWebView2Environment12`).
   * @zh 页面所在环境能建共享缓冲（`ICoreWebView2Environment12`）。
   */
  environment12: boolean;
  /**
   * The page's webview can receive shared buffers (`ICoreWebView2_17`).
   * @zh 页面的 webview 能接收共享缓冲（`ICoreWebView2_17`）。
   */
  webview17: boolean;
}

interface PcmDecodeState {
  /**
   * Tasks decoding, including aborted ones whose worker has not returned yet.
   * @zh 解码中的任务数，含已发中止、worker 还没返回的。
   */
  active: Int;
  /**
   * Tasks waiting for a free slot.
   * @zh 排队等空位的任务数。
   */
  queued: Int;
  /**
   * Bytes of decode buffers the host has not closed yet.
   * @zh 宿主侧还没关闭的解码缓冲字节数合计。
   */
  openBufferBytes: Int;
}

// ---- events ----

interface FullWaveformReadyPayload {
  /**
   * Id from the `pending` answer.
   * @zh `pending` 应答里的 id。
   */
  taskId: string;
  /**
   * Source track path specified in the request.
   * @zh 请求指定的曲目路径
   */
  path: string;
  /**
   * One value per point, in `scale`; in `[-1, 1]` when `signed`, else in `[0, 1]`.
   * @zh 每个点一个值，刻度为 `scale`；`signed` 时在 `[-1, 1]` 内，否则在 `[0, 1]` 内。
   */
  waveform: number[];
  /**
   * The largest value of the selected sequence before normalisation, in linear full-scale units:
   * with `linear`, `waveform[i] * maxAmplitude` is the absolute level; with `db`, dBFS is
   * `(v * 60 - 60) + 20 * log10(maxAmplitude)`.
   * @zh 归一化前所选序列的最大值，线性满幅单位：`linear` 下 `waveform[i] * maxAmplitude` 是绝对电平；`db` 下 dBFS 为 `(v * 60 - 60) + 20 * log10(maxAmplitude)`。
   */
  maxAmplitude: number;
  /**
   * Track duration in seconds.
   * @zh 曲目时长，秒。
   */
  duration: number;
  /**
   * Actual decoded PCM sample rate in Hz, which can differ from the file's nominal sample rate.
   * @zh 实际解码 PCM 的采样率，Hz，可能不同于文件的标称采样率。
   */
  sampleRate: Int;
  /**
   * Actual decoded PCM channel count.
   * @zh 实际解码 PCM 的声道数。
   */
  channels: Int;
  /**
   * Number of points.
   * @zh 点数。
   */
  resolution: Int;
  /**
   * How each point was aggregated, as requested.
   * @zh 每个点的聚合方式，同请求。
   */
  method: WaveformMethod;
  /**
   * Scale of the points, as requested.
   * @zh 点的刻度，同请求。
   */
  scale: WaveformScale;
  /**
   * The points keep PCM polarity, as requested.
   * @zh 点保留 PCM 极性，同请求。
   */
  signed: boolean;
  /**
   * Always `false`: this event only follows a decode.
   * @zh 恒为 `false`：这个事件只在解码之后发。
   */
  cached: boolean;
}

interface FullWaveformFailedPayload {
  /**
   * Id from the `pending` answer.
   * @zh `pending` 应答里的 id。
   */
  taskId: string;
  /**
   * Source track path specified in the request.
   * @zh 请求指定的曲目路径
   */
  path: string;
  /**
   * What went wrong.
   * @zh 出错的描述。
   */
  error: string;
  /**
   * `CANCELLED` after `audio.cancelFullWaveform`; otherwise why decoding failed.
   * @zh 被 `audio.cancelFullWaveform` 取消时为 `CANCELLED`；否则是解码失败的原因。
   */
  code: 'CANCELLED' | 'INVALID_HANDLE' | 'NO_INFO' | 'INVALID_PARAMS' | 'DECODER_FAILED' | 'DECODE_FAILED' | 'UNKNOWN_ERROR';
}

interface PcmReadyPayload {
  /**
   * Id from the `audio.decodePcm` answer.
   * @zh `audio.decodePcm` 应答里的 id。
   */
  taskId: string;
  /**
   * Source track path specified in the request.
   * @zh 请求指定的曲目路径
   */
  path: string;
  /**
   * Samples per second per channel.
   * @zh 每声道每秒的样本数。
   */
  sampleRate: Int;
  /**
   * Channel count in the buffer; `1` when `mono` is requested.
   * @zh 缓冲区声道数；请求指定 `mono` 时为 `1`。
   */
  channels: Int;
  /**
   * Frames per channel in the buffer.
   * @zh 缓冲里每声道的帧数。
   */
  frames: Int;
  /**
   * Track time of the first frame, in seconds.
   * @zh 第一帧的曲目时间，秒。
   */
  start: number;
  /**
   * Track time right after the last frame, in seconds.
   * @zh 紧接最后一帧之后的曲目时间，秒。
   */
  end: number;
  /**
   * `frames / sampleRate`, in seconds.
   * @zh `frames / sampleRate`，秒。
   */
  duration: number;
  /**
   * The audio ran past the size estimated from the track length, or its format changed partway;
   * the buffer holds the part before the cut.
   * @zh 音频超出了按曲目时长估算的大小，或中途变了格式；缓冲里是截断之前的部分。
   */
  truncated: boolean;
  /**
   * Converted to `sampleRate` with foobar2000's resampler.
   * @zh 用 foobar2000 的重采样器转换到了 `sampleRate`。
   */
  resampled: boolean;
}

interface PcmFailedPayload {
  /**
   * Id from the `audio.decodePcm` answer.
   * @zh `audio.decodePcm` 应答里的 id。
   */
  taskId: string;
  /**
   * Source track path specified in the request.
   * @zh 请求指定的曲目路径
   */
  path: string;
  /**
   * What went wrong.
   * @zh 出错的描述。
   */
  error: string;
  /**
   * `CANCELLED` after `audio.cancelDecodePcm`, `ORIGIN_DENIED` if the page origin lost trust, or
   * `OPERATION_FAILED` if buffer allocation or delivery failed. `INVALID_PARAMS` means `start` is at
   * or beyond the end of the track or the buffer estimate exceeded the limit after the background
   * read. Other codes describe why opening or decoding the track failed.
   * @zh 取消任务时为 `CANCELLED`，页面来源不再可信时为 `ORIGIN_DENIED`，缓冲分配或投递失败时为 `OPERATION_FAILED`。`INVALID_PARAMS` 表示 `start` 到达或越过曲目末尾，或后台读取信息后估算的缓冲大小超限。其他错误码说明打开曲目或解码失败的原因
   */
  code:
    | 'CANCELLED'
    | 'ORIGIN_DENIED'
    | 'OPERATION_FAILED'
    | 'INVALID_PARAMS'
    | 'DECODER_FAILED'
    | 'DECODE_FAILED'
    | 'NOT_SUPPORTED'
    | 'UNKNOWN_ERROR';
  /**
   * `not-found` means the source was not found, `unsupported-format` means foobar2000 could not
   * recognize the format, and `read-error` covers other I/O errors. Omitted for unknown causes,
   * cancellation and failures unrelated to opening or reading the source.
   * @zh `not-found` 表示找不到音频源，`unsupported-format` 表示 foobar2000 无法识别格式，`read-error` 表示其他 I/O 错误。无法确定原因、任务取消或失败与打开、读取音频源无关时省略
   */
  reason?: 'not-found' | 'unsupported-format' | 'read-error';
}

interface StreamPayload {
  /**
   * Id from the `audio.subscribeStream` answer.
   * @zh `audio.subscribeStream` 应答里的 id。
   */
  subscriptionId: string;
  /**
   * Always `ended`.
   * @zh 恒为 `ended`。
   */
  type: 'ended';
  /**
   * The epoch that ended; its buffer has the `ended` flag set.
   * @zh 结束的那一代；它的缓冲已置 `ended` 标志。
   */
  epoch: Int;
  /**
   * Always `format-change`.
   * @zh 恒为 `format-change`。
   */
  reason: 'format-change';
}

interface ReplaygainModeChangedPayload {
  /**
   * The source mode after the change: `0` none, `1` track, `2` album, `3` by playback order.
   * @zh 变化后的音源模式：`0` 无，`1` 音轨，`2` 专辑，`3` 按播放顺序。
   */
  mode: Int;
}
