# fb.audio 音频分析

## subscribeSpectrum(callback, options?)

签名：`fb.audio.subscribeSpectrum(callback: SpectrumCallback | SpectrumBinsCallback, options?: AudioSubscribeSpectrumParams): SpectrumSubscription`

订阅实时频谱数据。自动启动 C++ 频谱采集流，返回取消本次订阅的函数。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| callback | function | 只接收本订阅的帧。频带输出时类型为 `AudioSpectrumPayload`：`spectrum` 加上 [`audio.subscribeSpectrum`](../api/audio.md#audio-subscribespectrum) 列出的帧字段（`subscriptionId`、`bands`、`fftSize`、`scale`、`sampleRate`、`state`、`streamTime`、`hostTime` 等），旧版宿主只发 `spectrum`。`output: 'bins'` 时类型为 `SpectrumBinsFrame`：`firstBin` 加上 `channels: 'mix'` 时的 `spectrum`，或 `'stereo'` 时的 `left` 与 `right` |
| options.fftSize | number | FFT 大小，2 的幂（256–65536），默认 1024。65536 是组件自己的封顶，只在需要原始 bin 分辨率时才有意义。频点输出按给定值算；频带输出在 32 带以上会提升点数 |
| options.bands | number | 频带数，限制在 8 到 `fftSize / 2` 之间。省略或传 `0` 时 SDK 取 48 |
| options.fps | number | 刷新率，限制在 1–60 帧/秒。省略或传 `0` 时 SDK 取 30 |
| options.scale | `'weighted' \| 'db'` | `'weighted'`（默认）是取值 `[0, 1]` 的显示用曲线；`'db'` 是频带功率 dB，满幅正弦读 0 dB。频点输出恒为 dB：不给或给 `'db'` |
| options.output | `'bands' \| 'bins'` | `'bins'` 不出频带，改出 FFT 的线性频点，逐频点给 dB 功率，见[频点输出](../api/audio.md#频点输出)。`'bands'`（默认）为兼容保留 |
| options.channels | `'mix' \| 'stereo'` | 只用于频点输出：`'mix'`（默认）把各声道平均进 `spectrum`，`'stereo'` 分出 `left` 与 `right` |
| options.backgroundThrottle | boolean | 默认 `true`：别的程序在前台期间每秒至多 12 帧，通常在 10 到 12 帧之间。传 `false` 保持原帧率。两种设置都不向隐藏页面推帧 |
| options.minFrequency | number | 频带范围的下限（Hz），不小于 1，默认 20 |
| options.maxFrequency | number | 上限（Hz），须大于 `minFrequency`；按流采样率的一半截，不给时也取这个值 |
| options.event | string | 自定义事件名，默认 "audio:spectrum"。多面板场景可用不同事件名隔离数据 |

返回的取消函数带一个 `ready` 属性：宿主答复后兑现的 Promise，永不 reject。登记成功时得到 `{ ok: true, subscriptionId, fftSize, bands, fps, scale, output, channels, backgroundThrottle, minFrequency, maxFrequency, streamReady }`（范围跟随采样率一半时 `maxFrequency` 为 `null`；不支持频点输出的宿主对频点请求报 `output: 'bands'`，这时回调收不到帧），否则得到 `{ ok: false, code, error }`：参数被拒是 `INVALID_PARAMS`，没有宿主是 `NOT_SUPPORTED`，调用本身失败是 `UNKNOWN_ERROR`。

```javascript
// 基本用法
const stopBasic = fb.audio.subscribeSpectrum((data) => {
    renderVisualizer(data.spectrum);
});

// 自定义参数
const unsubscribe = fb.audio.subscribeSpectrum(
    (data) => renderVisualizer(data.spectrum),
    { fftSize: 2048, bands: 96, fps: 60 }
);

// 自定义事件名
const unsubscribeCustom = fb.audio.subscribeSpectrum(
    (data) => renderVisualizer(data.spectrum),
    { fftSize: 1024, bands: 48, fps: 30, event: 'audio:panelSpectrum' }
);

// 频带功率 dB、保持原帧率，并确认登记结果
const meter = fb.audio.subscribeSpectrum(
    (frame) => drawMeter(frame.spectrum, frame.state),
    { bands: 64, fftSize: 8192, scale: 'db', backgroundThrottle: false }
);
const outcome = await meter.ready;
if (outcome.ok === false) console.warn('spectrum subscription failed', outcome.code, outcome.error);

// 左右两路的线性频点，单位 dB
const bins = fb.audio.subscribeSpectrum(
    (frame) => {
        if (frame.channels === 'stereo') console.log(frame.firstBin, frame.left.length, frame.right.length);
    },
    { output: 'bins', channels: 'stereo', fftSize: 16384, backgroundThrottle: false }
);
const binsOutcome = await bins.ready;
if (binsOutcome.ok && binsOutcome.output !== 'bins') console.warn('this host has no bin output');

// 使用完毕后取消这五个订阅
stopBasic();
unsubscribe();
unsubscribeCustom();
meter();
bins();
```

::: warning 注意
取消订阅时会调用 `audio.unsubscribeSpectrum` 释放 C++ 可视化资源。如果不再需要频谱数据，务必调用返回的取消函数。
:::

::: tip low-level 分工
SDK 的 `fb.audio.subscribeSpectrum()` 自动生成并管理 `subscriptionId`；如需通过 `getSpectrum()` 针对该订阅进行轮询，可从 `ready` 解析对象中获取该标识。若需显式指定订阅 ID、替换同 ID 的订阅或进行调用方层面的诊断，可直接调用底层接口 `fb2k.invoke('audio.subscribeSpectrum', ...)`。
:::

## getSpectrum(options?)

签名：`fb.audio.getSpectrum(options?: AudioGetSpectrumParams): Promise<AudioGetSpectrumResponse>`

单次获取当前频谱数据（轮询模式）。调用前须先通过 `subscribeSpectrum` 启动可视化数据流。返回类型为包含频谱帧数据的 `AudioGetSpectrumResponse`；播放处于暂停或停止状态时返回静音帧，尚未生成数据时返回 `success: false`。若需与显示器刷新率逐帧同步渲染，可在 `requestAnimationFrame` 回调中传入已就绪的 `subscriptionId` 进行轮询，每次只发一个请求，频率不高于目标帧率；详见 [`audio.getSpectrum`](../api/audio.md#audio-getspectrum)。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| options.subscriptionId | string | 按这个订阅的参数算这一帧，包括频点输出（此时忽略 `bands`、`scale`、`output`、`channels` 与频率范围） |
| options.bands | number | 本次轮询期望返回的频段数；未传或为 `0` 时取各订阅中最大的频段数 |
| options.scale | `'weighted' \| 'db'` | 不给 `subscriptionId` 时本次轮询的档位，默认 `'weighted'` |
| options.minFrequency / options.maxFrequency | number | 不给 `subscriptionId` 时本次轮询的频带范围，规则同 `subscribeSpectrum` |
| options.output / options.channels | string | 不给 `subscriptionId` 时只接受 `'bands'` 与 `'mix'`；频点输出要有自己的订阅 |

```javascript
// 先启动频谱流
const unsubscribe = fb.audio.subscribeSpectrum(() => {}, { bands: 96 });

// 单次轮询当前频谱
const result = await fb.audio.getSpectrum({ bands: 96 });
if (result.success === false) throw new Error(result.error);
console.log(result.spectrum);
console.log(result.bands);

unsubscribe();
```

## getWaveform(options?)

签名：`fb.audio.getWaveform(pathOrOpts?: string | AudioGetWaveformParams, opts?: AudioGetWaveformParams): Promise<AudioGetWaveformResponse>`

获取当前播放流的短波形片段。需要先调用 `subscribeSpectrum` 启动可视化流。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| options.duration | number | 窗口时长（秒），大于 0 且不超过 1，取截至可视化流当前时刻的最近 `duration` 秒。默认 `0.05` |
| options.signed | boolean | 保留 PCM 极性，夹到 `[-1, 1]`。默认 `false` |
| options.channels | `'mix' \| 'stereo'` | `'mix'`（默认）返回平均成一路的 `waveform`；`'stereo'` 把前两路分别放进 `left` 与 `right`，单声道流的 `right` 等于 `left` |
| options.points | number | 等距采样的样本点数（不执行平均计算）；接受 `[2, 65536]` 范围内的整数。省略时返回指定窗口内的全量样本 |

应答另带可视化流的 `channels`、`sampleRate` 与 `channelCount`。参数不合法时回 `code: 'INVALID_PARAMS'`。

::: warning 注意
此方法用于获取**当前播放流**的实时波形片段，不是离线文件波形。如需生成完整文件波形，请使用 `generateFullWaveform`。
:::

```javascript
// 先订阅频谱以启动可视化流
fb.audio.subscribeSpectrum(() => {});

// 获取 0.1 秒的波形数据
const result = await fb.audio.getWaveform({ duration: 0.1 });
if (result.success === false) throw new Error(result.error);
console.log('波形数据:', result.waveform);

// 两路分开，各取 256 个样本
const res = await fb.audio.getWaveform({
    duration: 0.05,
    signed: true,
    channels: 'stereo',
    points: 256,
});
if (res.success === false) throw new Error(res.error);
const { left, right } = res;
```

## generateFullWaveform(path, options?)

签名：`fb.audio.generateFullWaveform(path: string, options?: FullWaveformOptions & { timeout?: number; signal?: AbortSignal }): Promise<FullWaveformResult>`

生成完整文件波形数据，支持后台解码、缓存和异步事件通知。适用于进度条概览、波形卡片和章节预览。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| path | string | 音频文件路径，支持 path\|subsong:N 格式 |
| options.resolution | number | 波形分辨率（数据点数量），超出 64–4096 时取最近的边界值，默认 256 |
| options.method | string | 采样方法："peak"（峰值）或 "rms"（均方根），默认 "rms" |
| options.scale | string | 波形刻度："linear" 或 "db"，默认 "linear" |
| options.signed | boolean | 保留正负极性，默认 false |
| options.preferCache | boolean | 是否优先使用缓存，默认 true |
| options.cueIndex | number | CUE 索引（用于 CUE 分轨），优先级高于 path\|subsong:N |
| options.timeout | number | 等待 pending 任务的超时（毫秒），默认 60000；`<= 0` 表示不设超时 |
| options.signal | AbortSignal | 提前结束等待，见下文 |

> 除 `timeout` 与 `signal` 由 SDK 自己消费外，其余选项透传到 `audio.generateFullWaveform`。底层会先解析 `path|subsong:N`，再 canonicalize 路径，并在 cached info 技术字段不足时自动尝试 direct file read。

**返回值**: Promise，resolve 时返回波形数据对象。缓存命中立即以 `status: 'ready'` 返回，未命中时等待对应的完成事件。`result.maxAmplitude` 是归一化前所选序列的最大值（线性满幅）：`linear` 档用 `waveform[i] * maxAmplitude` 还原电平，`db` 档 dBFS = `(v * 60 - 60) + 20 * log10(maxAmplitude)`。

**提前结束等待**: `signal` 中止时以名为 `AbortError` 的 `DOMException` reject，超时以 `{ success: false, error: 'TIMEOUT' }` reject，两者都会经 `cancelFullWaveform` 取消宿主任务：仅在没有其他请求等待同一次解码时，宿主才丢弃排队任务或中止解码。调用前已中止的 `signal` 直接 reject、不调宿主。缓存命中时 `signal` 不影响结果。

**失败形态**: 宿主当场拒绝的请求（缺路径、路径无效、无权限、退出中）以 `{ success: false, error, code }` resolve，要检查 `success`；解码过程中失败以 `audio:fullWaveformFailed` 的载荷 reject；桥层错误以 `Error` reject。

```javascript
// 基础用法（缓存命中时立即返回）
const result = await fb.audio.generateFullWaveform('E:\\Music\\song.flac', {
    resolution: 256,
    method: 'peak'
});

console.log('波形数据:', result.waveform);
console.log('时长:', result.duration);
console.log('是否来自缓存:', result.cached);

// 支持 subsong 格式
const result2 = await fb.audio.generateFullWaveform('E:\\Music\\disc.flac|subsong:2', {
    resolution: 512
});

// 使用 cueIndex（优先级高于路径中的 subsong）
const result3 = await fb.audio.generateFullWaveform('E:\\Music\\album.cue', {
    cueIndex: 3,
    resolution: 256
});

// RMS 模式（更平滑的能量包络）
const result4 = await fb.audio.generateFullWaveform('E:\\Music\\song.flac', {
    resolution: 512,
    method: 'rms'
});

// 切换曲目时取消进行中的请求
const controller = new AbortController();
fb.audio.generateFullWaveform('E:\\Music\\song.flac', { signal: controller.signal })
    .catch((err) => {
        if (err.name !== 'AbortError') throw err;
    });
controller.abort();
```

**采样方法说明**:

- `peak`: 取窗口内所有声道绝对值的最大值，适合波形概览和进度条
- `rms`: 取窗口内所有声道的均方根值，提供更平滑的能量包络

**缓存机制**:

- 缓存键包含：规范化路径、subsong、resolution、文件大小、修改时间；条目存一次解码得到的原始值，任何 `method` / `signed` / `scale` 都由它现算
- 最大缓存条目数：50（LRU 淘汰）
- 文件修改后自动失效

**排队机制**:

- 缓存未命中时，同一曲目、同一 resolution 的在途请求共用一次解码，各自拿到自己的结果
- 宿主同时最多解码 2 首，其余按提交顺序排队；排队时间也计入 `timeout`，不再需要的请求要取消

::: tip 异步处理
此方法内部自动处理缓存命中/未命中的情况：
- 缓存命中：立即返回结果
- 缓存未命中：等待 `audio:fullWaveformReady`；收到 `audio:fullWaveformFailed` 或超时则 reject

调用者无需手动监听事件，直接 `await` 即可。
:::

## cancelFullWaveform(taskId)

签名：`fb.audio.cancelFullWaveform(taskId: string): Promise<AudioCancelFullWaveformResponse>`

按 `pending` 应答里的 `taskId` 取消一个 `generateFullWaveform` 请求，只认发起请求的调用方。`generateFullWaveform` 在 `signal` 中止和超时时已经自动调用它；手里拿的是 `fb2k.invoke` 返回的 `taskId` 时直接调它。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| taskId | string | `pending` 应答里的 `taskId` |

**返回值**: Promise，resolve 为 `{ success: true, cancelled: boolean }`。`cancelled: false` 表示该任务已结束、不存在，或不归本调用方。被取消的任务会收到一次 `audio:fullWaveformFailed`（`code: 'CANCELLED'`），可能先于本应答到达。1.14 之前的宿主没有这个端点，调用会以 `Method not found` reject。

```javascript
const pending = await fb2k.invoke('audio.generateFullWaveform', { path: 'E:\\Music\\song.flac' });
if (pending.success === false) throw new Error(pending.error);
if (pending.status === 'pending') {
    const res = await fb.audio.cancelFullWaveform(pending.taskId);
    if (res.success === false) throw new Error(res.error);
    const { cancelled } = res;
}
```

## decodePcm(path, options?)

签名：`fb.audio.decodePcm(path: string, options?: DecodePcmOptions): Promise<PcmBuffer>`

实验性 API，后续版本可能发生变化。

把曲目或其中一段解成 float32 PCM，返回一个原地读取样本的 `PcmBuffer`，用法类似 Web Audio 的 `decodeAudioData` 交回 `AudioBuffer`。宿主经共享缓冲投递样本，SDK 负责把它与 `audio:pcmReady` 事件配对；用了这个方法的页面不要再自己处理 `audio.decodePcm` 的 `sharedbufferreceived`。

主题需要播放解码后的样本时，可传入 `{ replayGain: true }`，让样本使用与 foobar2000 播放时相同的回放增益。宿主以提交请求时的[回放增益设置](./replaygain.md#getsettings)和播放顺序为准。分析音频或绘制波形时，省略此选项即可保留原始电平。

可直接传入网络地址，无需先将曲目入队或播放。若 foobar2000 能识别该地址，且子曲目序号为 0，宿主会在后台读取尚未缓存的技术信息。网络流时长未知时，宿主需要有效的采样率、声道数和有限的 `end` 来估算缓冲大小。若流提前结束，方法返回已解出的帧。区间内没有解出任何帧时，解码失败。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| path | string | 曲目路径；带 `\|subsong:N` 后缀时选子曲目 |
| options.cueIndex | number | cue 子曲目序号，从 0 起；优先于路径里的子曲目 |
| options.start | number | 起点，秒；缺省为 `0` |
| options.end | number | 终点，单位为秒，须为大于 `start` 的有限数值。网络流时长未知时必填。时长已知时缺省到曲目末尾，超过曲目长度时按末尾截取 |
| options.sampleRate | number | 要转换到的采样率，8000 至 192000；缺省用源采样率 |
| options.mono | boolean | 各声道等权平均成单声道 |
| options.replayGain | boolean | 在重采样和混合为单声道之前应用回放增益，默认 `false` |
| options.signal | AbortSignal | 中止时取消宿主任务，并以名为 `AbortError` 的 `DOMException` reject |
| options.timeoutMs | number | 等待上限，毫秒，含排队时间；缺省 `120000`，`0` 表示一直等 |

**返回值：** `PcmBuffer` 的 Promise：

| 成员 | 说明 |
| --- | --- |
| `sampleRate`、`channels`、`frames` | 样本格式；指定 `mono` 时 `channels` 为 1 |
| `duration` | `frames / sampleRate`，秒 |
| `start` | 第一帧对应的曲目时刻，秒 |
| `truncated` | 音频超出了按曲目长度估算的大小，或中途换了格式；样本到截断处为止 |
| `resampled` | 经 foobar2000 的重采样器转换到了 `sampleRate` |
| `getChannelView(c)` | 声道 `c` 的零拷贝 `Float32Array`，长 `frames` |
| `toAudioBuffer()` | 把样本拷进一个新的 `AudioBuffer` |
| `transfer()` | 交出底层 `ArrayBuffer`，供 `worker.postMessage(buffer, [buffer])` |
| `release()` | 释放共享内存；重复调用无妨 |
| `available` | `release()` 或 `transfer()` 之后为 `false` |

::: danger 只读内存
`getChannelView()` 返回的是只读共享内存上的视图。写入会让渲染进程崩溃，整个 foobar2000 窗口随之失效。这个方法刻意不叫 `getChannelData`：Web Audio 的同名方法返回可以修改的数组。要可改的副本，用 `toAudioBuffer()`。
:::

处理完成后应调用 `release()` 释放共享内存。执行 `transfer()` 后，该 `PcmBuffer` 将无法再创建新视图且 `release()` 不再有效；此前获取的视图在底层缓冲被 `postMessage` 所有权转移前仍保持可读，转移后原有视图将发生分离（`byteLength` 变为 0）。Web Worker 无法释放缓冲；如需提前释放内存，可将缓冲转移回页面，再传给 `chrome.webview.releaseBuffer`。缓冲区起始处包含音频格式元数据，可通过 SDK 的 `readPcmHeader()` 解析。

**缓冲上限**为单块 256 MiB（64 位 foobar2000）或 64 MiB（32 位）。网络流时长未知时，宿主按 `end - start` 加一秒余量估算缓冲大小。超限时返回 `INVALID_PARAMS`。

同一时间只运行一个任务，排队与后台读取信息的时间都计入 `timeoutMs`。同时等待的相同请求共用一次解码。

```javascript
const pcm = await fb.audio.decodePcm('E:\\Music\\song.flac', {
    start: 30,
    end: 60,
    sampleRate: 22050,
    mono: true,
});
try {
    const samples = pcm.getChannelView(0);
    let sum = 0;
    for (const s of samples) sum += s * s;
    console.log('RMS', Math.sqrt(sum / pcm.frames));
} finally {
    pcm.release();
}
```

### PcmDecodeError

宿主拒绝请求或发出 [`audio:pcmFailed`](../api/events.md#audio-pcmfailed) 时，SDK 以 `PcmDecodeError` 拒绝 Promise。该错误有以下只读字段。

| 字段 | 含义 |
| --- | --- |
| `code` | [宿主错误码](../api/audio.md#audio-decodepcm)。在 WebView2 外调用时为 `NOT_SUPPORTED`，SDK 等待超时时为 `TIMEOUT` |
| `taskId` | 宿主受理请求后才有值 |
| `reason` | 若宿主能确定打开或读取音频源失败的原因，取值为 `'not-found'`、`'unsupported-format'` 或 `'read-error'`。其他情况及旧版宿主上为 `undefined` |

通过 `signal` 中止时，SDK 取消宿主任务，并以名为 `AbortError` 的 `DOMException` 拒绝 Promise。

### 播放前判断地址能否打开 {#check-url-before-playback}

尝试解码前 50 毫秒。成功说明 foobar2000 能打开该地址并解出音频。探测会发起真实的网络请求，读取量可能超过这 50 毫秒所需的数据。服务器可能在接受连接后长时间不发送数据，因此应设置 `timeoutMs`。超时后，SDK 会取消宿主任务。

若 `reason` 为 `unsupported-format`，可改由页面尝试播放。`read-error`、`not-found` 或 `TIMEOUT` 只说明本次未能读取音频源，可稍后重试，不宜据此将格式永久标为不受支持。

```ts
import fb, { PcmDecodeError } from 'foo-webview-sdk';

async function choosePlayer(url: string) {
    try {
        const pcm = await fb.audio.decodePcm(url, { start: 0, end: 0.05, timeoutMs: 5000 });
        pcm.release();
        return 'foobar2000';
    } catch (error) {
        if (!(error instanceof PcmDecodeError)) throw error;
        if (error.reason === 'unsupported-format') return 'page';
        if (error.reason === 'read-error' || error.reason === 'not-found' || error.code === 'TIMEOUT') {
            return 'retry';
        }
        throw error;
    }
}
```

## cancelDecodePcm(taskId)

签名：`fb.audio.cancelDecodePcm(taskId: string): Promise<AudioCancelDecodePcmResponse>`

实验性 API，后续版本可能发生变化。

按 `taskId` 取消尚未结束的 `audio.decodePcm` 任务。`decodePcm()` 在中止与超时时已经会调用它；只有用 `fb2k.invoke` 发起的任务才需要直接调用。`cancelled: false` 表示任务已结束、不存在或属于别的页面。被取消的任务收到一次 `code: 'CANCELLED'` 的 `audio:pcmFailed`。

```javascript
const pending = await fb2k.invoke('audio.decodePcm', { path: 'E:\\Music\\song.flac' });
if (pending.success === false) throw new Error(pending.error);
const res = await fb.audio.cancelDecodePcm(pending.taskId);
if (res.success === false) throw new Error(res.error);
const { cancelled } = res;
```

## createSplice(buffer, options) {#createsplice}

签名：`fb.audio.createSplice(buffer: AudioBuffer, options: SpliceOptions): Promise<Splice>`

实验性 API。把主题混好的片段接在当前曲目 A 和下一首 B 之间。A 开始播放时就准备并提交，播放器会提前读取音频。怎样混音和连续处理整张歌单，见[把两首歌混在一起](../how-to/blend-tracks.md)。

假设 A 长 180 秒，把它的最后 4 秒和 B 的前 4 秒混成一个 4 秒的 `AudioBuffer`。三个时间都用秒，起点各不相同。

| 参数 | 从哪里开始计时 | 示例中的效果 |
| --- | --- | --- |
| `from.leaveAt` | A 开头 | A 播到第 176 秒，开始播放片段 |
| `switchAt` | 片段开头 | 片段播到第 2 秒，界面切换到 B。省略时取片段中点 |
| `to.enterAt` | B 开头 | 片段播完，从 B 的第 4 秒继续播放原声，开头不再重播 |

```ts
async function playMix(buffer: AudioBuffer, aHandle: string, bHandle: string) {
    const splice = await fb.audio.createSplice(buffer, {
        from: { path: aHandle, leaveAt: 176 },
        to: { path: bHandle, enterAt: 4 },
        switchAt: 2,
    });
    const { warnings } = await splice.finished;
    for (const message of warnings) console.warn(message);
}
```

- `buffer` 须为双声道，采样率在 3000–768000 Hz 之间且与 A 解码后的采样率相同，最多 64 MiB。B 的采样率也须相同，除非 `allowRateChange` 为 `true`。两端各留约 6 毫秒做渐变，`switchAt` 须在两段渐变之间。
- `from.path` 和 `to.path` 分别传正在播放的曲目和确定的下一首。本地与在线曲目可以混排。两首曲目都须支持跳转，且时长已知。用 `track.handle` 可保留 CUE 子曲目编号。
- `leaveAt + switchAt` 不能超过 A 的时长，`enterAt` 不能小于片段在 `switchAt` 之后的时长，且须早于 B 的结尾。
- 设置 `allowRateChange: true` 后，B 的采样率可以与片段不同。用 [`decodePcm`](#decodepcm-path-options) 取 B 的开头时传入 `sampleRate: buffer.sampleRate`，`enterAt` 仍按 B 的秒数计算。片段结束后，B 按自己的采样率播放。此选项只适用于 foobar2000 的“默认”输出（共享模式）。独占输出更换采样率时会停顿，提交以 `format-mismatch` 失败，歌曲照常播放。
- 混音可以变速，过渡期间界面显示的曲内位置仍按正常速度前进。
- `signal` 接受 `AbortSignal`。中止信号可取消上传、准备或等待切入的过渡。切入之后，片段继续播放。

`createSplice` 在准备完成后返回 `Splice`。提交失败时歌曲照常播放，原因见 [SpliceError](#spliceerror)。一次只能安排一个过渡。

| 成员 | 含义 |
| --- | --- |
| `state` | `pending` 表示准备中或等待切入，`playing` 表示正在过渡，`finished` 表示已接回 B，`aborted` 表示中止 |
| `finished` | 接回 B 后返回 `{ warnings }`。若片段两端与原声相差明显，`warnings` 会指出哪一端有偏差。中止时 Promise 以 `SpliceError` 拒绝 |
| `cancel()` | 只有本次调用阻止了过渡才返回 `true`。播放器可能已经开始处理片段，即使还听不到，此时返回 `false` |

## getSplice() {#getsplice}

签名：`fb.audio.getSplice(): Promise<Splice | null>`

实验性 API。页面重载后，可在同一窗口、同一来源继续观察或取消过渡。没有正在准备、等待或播放的过渡时返回 `null`。已经结束的过渡不会再次返回。

```js
const current = await fb.audio.getSplice();
if (current) {
    console.log(current.state);
    try {
        const { warnings } = await current.finished;
        console.log(current.state, warnings);
    } catch (error) {
        if (!(error instanceof fb.SpliceError)) throw error;
        console.warn(error.reason, error.message);
    }
}
```

## SpliceError {#spliceerror}

实验性 API。可以从 `foo-webview-sdk` 导入 `SpliceError`，也可以用 `fb.SpliceError`。用 `reason`（联合类型 `SpliceReason`）决定怎样处理，`message` 给出具体原因。取消时 `name` 为 `AbortError`，其余为 `SpliceError`。桥接断开、调用超时或旧版组件没有这个方法时，SDK 原样抛出桥接错误。

| `reason` | 什么时候出现 | 主题可以怎么做 |
| --- | --- | --- |
| `invalid-params` | 参数缺失、时间或样本无效，或片段长度超限 | 按消息核对字段和范围，检查秒数、双声道设置和样本值 |
| `format-mismatch` | 曲目不是双声道，或实际采样率与片段不同。设置了 `allowRateChange` 时，表示 B 的采样率不同，而输出不是共享模式的“默认” | 用 A 的采样率渲染。只有 B 的采样率不同时，可设置 `allowRateChange`。其他情况跳过过渡 |
| `unsupported-source` | 路径协议无法识别、时长未知、无法跳转，或解码采样率与曲目信息不符（如 DSD） | 跳过过渡，照常逐首播放 |
| `source-mismatch` | A 已经换了或子曲目不对 | 重新读取正在播放的曲目，使用它的 `handle` |
| `next-mismatch` | B 不是下一首，或无法确定下一首，例如队列为空且启用了“播放跟随光标” | 检查播放顺序和“播完当前后停止”设置。关闭“播放跟随光标”，或先将 B 排到队首 |
| `too-late` | 提交、排队或准备期间，播放已到达切入点或解码已越过切入点 | 在 A 开始播放时提交，或选择更晚的切入点 |
| `busy` | 已有上传或过渡 | 用 `getSplice()` 查看本窗口的过渡，等它结束 |
| `jit-active` | 提交时或准备期间已有 JIT 会话 | 等会话结束后再安排过渡 |
| `incompatible-chain` | 交叉淡化（Crossfader）等要求换曲标记的 DSP 与过渡冲突 | 跳过混音，或请用户关闭消息中指明的 DSP。foobar2000 自带的“跳过静音区域”可以保持启用 |
| `unsupported` | 当前页面或 WebView2 运行时不支持共享缓冲 | 在播放器内打开主题并检查 WebView2 版本 |
| `prepare-failed` | 上传、读取曲目、分配内存或插入 DSP 失败 | 按消息检查文件和 DSP 设置，必要时缩短片段 |
| `cancelled` | 取消成功，或准备期间原页面已关闭 | 清除等待状态，等下一次请求 |
| `next-changed` | 下一首变了，或用户启用了“播完当前后停止” | 保留用户的新顺序，等下一首开始 |
| `playback-changed` | 用户切歌或重新点播 | 按新的播放曲目重新选取片段 |
| `stopped` | 播放停止 | 等播放重新开始 |
| `seek` | 跳转使原过渡失效 | 重新读取播放位置，跳过已错过的切入点 |
| `chain-changed` | 用户增删了 DSP 或调整了顺序 | 等设置稳定后再准备下一次 |
| `position-unknown` | 播放器无法确定准确的切入位置 | 跳过这一对，下次从曲目开头准备 |
| `source-ended` | A 在切入前结束、B 在接回前结束，或解码格式中途改变 | 检查音频是否完整、格式是否一致，跳过这一对 |

## subscribeStream(options?)

实验性 API，后续版本可能发生变化。

签名：`fb.audio.subscribeStream(options?: PcmStreamOptions): PcmStream`

订阅 foobar2000 正在播放的音频，立即返回 `PcmStream` 句柄。宿主把播出的每一块写进与页面共享的环形缓冲；`read()` 把上次调用之后写入的帧拷出来，每个声道一个 `Float32Array`，并带 `dropped`——还没读就被环覆盖掉的帧数。在 `requestAnimationFrame` 或定时器里轮询它：宿主无法在帧到达时通知页面。

- 样本是 DSP 链的输出，在 ReplayGain 与音量之前；与 `audio:spectrum` 不同，不含 ReplayGain。
- `ready` 以宿主的应答 resolve，从不 reject：`{ ok: true, subscriptionId }`，或 `{ ok: false, code, error }`——不在 WebView2 宿主页面里或运行时不支持共享缓冲时 `NOT_SUPPORTED`，本页面已有 8 个流订阅时 `OPERATION_FAILED`，参数越界时 `INVALID_PARAMS`。
- `format` 在首块音频到达前为 `null`，之后是 `{ sampleRate, channels, capacityFrames, epoch }`；`onFormat(listener)` 在首块缓冲到达时触发，采样率或声道数变化时再触发。换格式前还没读走的旧格式帧随旧缓冲一起丢弃，计入下一次返回帧的 `read()` 的 `dropped`。
- 没有新写入（停止、暂停）、首块缓冲未到、流已结束或并发写入导致读取重试耗尽时，`read()` 返回 `null`。最后一种情况可在下一帧重试。
- 结果里还有 `segments`：在媒体时间重新起算处（起播、seek、换曲）把帧切开，每段为 `{ offset, segment, startSeconds, reason, estimated }`，`offset` 是这一段在各声道数组里的起始下标。写版本 1 缓冲的宿主没有段表，恒为一段、`segment: null`。
- `unsubscribe()` 之后、宿主拒绝订阅时、或 SDK 检测到缓冲的 `ended` 标志且一秒内未收到新缓冲时，`ended` 变为 `true`，`onEnded(listener)` 触发一次。
- `options.interval` 向核心请求回调间隔，秒（0.01 至 0.2）。核心按约 16 ms 的步长取整，缺省 200 ms，并对全组件的流订阅采用其中最短的请求值。`options.bufferSeconds`（0.1 至 10，缺省 1）决定环的长度；起播后的首块最多带 0.8 s 音频。
- 用完调 `unsubscribe()`：在宿主移除订阅，并释放页面对共享内存的视图。

```javascript
const stream = fb.audio.subscribeStream({ bufferSeconds: 0.5 });
const outcome = await stream.ready;
if (outcome.ok === false) throw new Error(outcome.code);
const tick = () => {
    const chunk = stream.read();
    if (chunk) {
        const left = chunk.planes[0];
        let peak = 0;
        for (const sample of left) peak = Math.max(peak, Math.abs(sample));
        console.log(stream.format?.sampleRate, chunk.frames, chunk.dropped, peak);
    }
    if (!stream.ended) requestAnimationFrame(tick);
};
requestAnimationFrame(tick);
// 之后
stream.unsubscribe();
```

### 自定义频谱计算 {#自己算频谱}

频点输出基于 foobar2000 的内置 FFT 计算，固定采用高斯窗。若需自定义窗函数、补零扩展、多分辨率 FFT 组合或采用其他变换算法，可直接消费实时 PCM 流自行计算：

- 指定 `interval: 0.016`，请求约每 16 ms 采集一次（默认 200 ms 时每秒仅刷新约 5 次）。该配置作用于当前组件的所有活跃流订阅。
- 尽管平均每 16 ms 生成一块数据，实际投递间隔存在动态波动（约 3–50 ms）；若渲染帧未获取到新样本，可沿用上一帧数据或采用时间加权平滑。
- 采样点位于 ReplayGain 处理前，因此电平与 `audio:spectrum` 相差一个 ReplayGain 增益。相对物理音频输出的延迟与常规可视化流相当（约十数毫秒及等待下一数据块的时间）。
- `read()` 仅返回自上次读取以来新写入的帧数据，调用方须自行维护最近 `N` 个历史样本缓冲以执行 FFT 变换。发生定位或切歌时，`segments` 标记时间重置边界；如需避免频域跨段污染，可在边界处重置历史样本。

```javascript
/**
 * 左声道的 4096 点频谱，每个显示帧重画一次。
 * @param {(samples: Float32Array) => Float32Array} fft 你的 FFT 库算出的幅度
 * @param {(spectrum: Float32Array) => void} draw
 */
function startLiveSpectrum(fft, draw) {
    const N = 4096;
    const history = new Float32Array(N); // 最近 N 个样本，旧的在前
    const hann = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
    const live = fb.audio.subscribeStream({ interval: 0.016, bufferSeconds: 1 });
    const tick = () => {
        const chunk = live.read();
        if (chunk) {
            const fresh = chunk.planes[0];
            const keep = Math.max(0, N - fresh.length);
            history.copyWithin(0, N - keep); // 丢掉最旧的样本
            history.set(fresh.subarray(Math.max(0, fresh.length - N)), keep);
            draw(fft(history.map((s, i) => s * hann[i])));
        }
        if (!live.ended) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return live;
}
```

## unsubscribeStream(subscriptionId?)

实验性 API，后续版本可能发生变化。

签名：`fb.audio.unsubscribeStream(subscriptionId?: string): Promise<AudioUnsubscribeStreamResponse>`

移除当前页面的音频流订阅：指定 `subscriptionId` 时移除对应订阅；省略时移除当前页面的全部流订阅。`PcmStream.unsubscribe()` 已内部集成退订逻辑，直接调用本方法主要用于清理通过 `fb2k.invoke` 创建的底层订阅。返回值中的 `removed` 为实际移除的订阅数量；其他页面的订阅不受影响。

```javascript
const res = await fb.audio.unsubscribeStream();
if (res.success === false) throw new Error(res.error);
const { removed } = res;
```

## analyzeBPM(path, options?)

签名：`fb.audio.analyzeBPM(path: string): Promise<AudioAnalyzeBPMResponse>`

读取文件的 `BPM` 标签，宿主不做节拍检测。没有标签、或标签不是 0 到 500 之间（不含两端）的数字时，返回 `success: false` 与 `code: 'NOT_FOUND'`。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| path | string | 音频文件路径 |
| options.forceAnalysis | boolean | 已废弃，不起作用 |

```javascript
const result = await fb.audio.analyzeBPM('E:\\Music\\song.flac');
if (result.success) {
    console.log(`BPM: ${result.bpm}`);
}
```

## setChannelMode(mode)

签名：`fb.audio.setChannelMode(mode: NonNullable<AudioSetChannelModeParams['mode']>): Promise<AudioSetChannelModeResponse>`

配置可视化流包含的声道分量，作用于频谱帧与 `getWaveform()`，不影响实际音频播放输出。不支持的 `mode` 取值以 `INVALID_PARAMS` 失败。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| mode | `'default' \| 'mono' \| 'front' \| 'back'` | 可视化流带的声道 |

```javascript
const res = await fb.audio.setChannelMode('mono'); // mode === 'mono';
if (res.success === false) throw new Error(res.error);
const { mode } = res;
```

## getSpectrumDebugState()

签名：`fb.audio.getSpectrumDebugState(): Promise<AudioGetSpectrumDebugStateResponse>`

获取频谱系统内部调试状态。返回当前订阅列表（每项带 `scale`、`backgroundThrottle` 与频率范围）、分发目标、各订阅请求值中最大的 FFT/FPS/Bands、`framesComputed`、推帧计时线程的状态（`timerRunning`、`beatSource`、`beatIntervalMs`、`beatsCoalesced`）等诊断信息。

```javascript
const debug = await fb.audio.getSpectrumDebugState();
if (debug.success === false) throw new Error(debug.error);
console.log(debug.subscriptions, debug.effectiveFps);
```

## getPcmDebugState()

签名：`fb.audio.getPcmDebugState(): Promise<AudioGetPcmDebugStateResponse>`

实验性 API，后续版本可能发生变化。

返回本页面能否接收共享缓冲（`runtime.environment12`、`runtime.webview17` 与本机安装的 WebView2 版本）以及解码队列的状态（`decode.active`、`decode.queued`、`decode.openBufferBytes`），供测试与排查用。

```javascript
const res = await fb.audio.getPcmDebugState();
if (res.success === false) throw new Error(res.error);
const { runtime, decode } = res;
console.log(runtime.version, decode.active);
```

## getOutputInfo()

签名：`fb.audio.getOutputInfo(): Promise<AudioGetOutputInfoResponse>`

返回当前的原生音量（dB）与 0–100 的 `volumePercent`。

```javascript
const output = await fb.audio.getOutputInfo();
if (output.success === false) throw new Error(output.error);
console.log(output.volume, output.volumePercent);
```

## getStreamInfo()

签名：`fb.audio.getStreamInfo(): Promise<AudioGetStreamInfoResponse>`

返回 `{ playing }`；正在播放时还带上能取到的 `sampleRate`、`channels`、`bitrate`、`codec` 与 `duration`。

```javascript
const stream = await fb.audio.getStreamInfo();
if (stream.success === false) throw new Error(stream.error);
console.log(stream.channels, stream.sampleRate);
```

## getAudioStreams()

签名：`fb.audio.getAudioStreams(path: string): Promise<AudioGetAudioStreamsResponse>`

实验性 API，后续版本可能发生变化。

列出文件的音频流，并标出默认流（`default`）和 foobar2000 解码的那一路（`selected`）。输入不提供流信息的文件，`streams` 为空。与交付实时 PCM 的 `subscribeStream()` 无关。

```javascript
const res = await fb.audio.getAudioStreams('D:\\Video\\movie.mkv');
if (res.success === false) throw new Error(res.error);
for (const stream of res.streams) {
  console.log(stream.index, stream.codec, stream.language, stream.selected);
}
```

## getAudioStreamSelection()

签名：`fb.audio.getAudioStreamSelection(path: string): Promise<AudioGetAudioStreamSelectionResponse>`

实验性 API，后续版本可能发生变化。

返回 `selectedIndex`，即 foobar2000 解码的那一路；文件的输入不提供流信息时为 `null`。轮询时复用缓存中的流布局。文件没有流信息或缓存失效时会重新打开文件。

## setAudioStream()

签名：`fb.audio.setAudioStream(path: string, index?: number, options?: { restart?: boolean }): Promise<AudioSetAudioStreamResponse>`

实验性 API，后续版本可能发生变化。

保存 foobar2000 解码该文件的哪一路音频流，作为与自带流选择器共用的用户偏好。省略 `index` 则改回默认流。`index` 大于或等于流数量时返回 `INVALID_PARAMS`；文件没有可选的流时返回 `NOT_SUPPORTED`。

流在文件重新打开时才换。更改正在播放的文件的音频流时，若能在播放列表中定位当前项，宿主会在当前位置重启该曲目（`restarted: true`）。无法定位或传入 `restart: false` 时，当前播放仍使用原来的流。

要跟踪选择的变化：通过本方法做的改动，监听 `audio:audioStreamChanged`；别处的改动（如自带流选择器）以该文件曲目的 `metadb:changed` 送达页面，正在播放的曲目另有 `playback:edited`，收到后重新调用 `getAudioStreams()`。

```javascript
const res = await fb.audio.setAudioStream('D:\\Video\\movie.mkv', 1);
if (res.success === false) throw new Error(res.error);
console.log(res.selectedIndex, res.restarted);
```

## isVisualizationAvailable()

签名：`fb.audio.isVisualizationAvailable(): Promise<AudioIsVisualizationAvailableResponse>`

返回 `available` 指示 foobar2000 是否支持可视化数据流（频谱帧与 `getWaveform()` 均依赖该能力）。

```javascript
const res = await fb.audio.isVisualizationAvailable();
if (res.success === false) throw new Error(res.error);
const { available } = res;
```
