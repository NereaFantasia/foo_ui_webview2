# Media 媒体 API

实验性的 `media` 命名空间提供本地媒体字节与容器元数据，解码由浏览器完成。让静音视频跟随 foobar2000 播放，见 [SDK 媒体工具](../sdk/media.md)。

## media.getStreamUrl

<!-- api-schema:begin media.getStreamUrl -->
实验性 API，后续版本可能发生变化。

签发供调用方文档使用的本地媒体流地址（文档被新文档取代、文件修改或令牌淘汰后自动失效；要求可信 HTTP(S) 文档环境与 WebView2 ICoreWebView2_22 运行时接口，旧版运行时返回 NOT_SUPPORTED；媒体标签须设置 crossorigin="anonymous"；GET 支持单段 Range 请求，指定结束位置时每次最多返回 2 MiB，未指定结束位置且接续较慢的上一段时最多返回 8 MiB，超过 2 MiB 的文件在无 Range 时返回 HTTP 416，HEAD 仅返回元数据头；仅接受本地盘符、UNC、foobar2000 file:// 与 file-relative:// 路径，子曲目后缀定位容器而非时间轴；网络与归档协议返回 INVALID_PARAMS，权限拒绝返回 PERMISSION_DENIED，文件不存在返回 NOT_FOUND，IO 或资源限制错误返回 OPERATION_FAILED）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `path` | `string` | 是 | 本地容器路径（访问文件前去掉子曲目后缀）。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `url` | `string` | 绑定调用方文档的不透明地址 |
| `size` | `integer` | 文件字节数（在 JavaScript 安全整数范围内） |
| `mimeType` | `string` | 按文件内容识别的 MIME（未知时为 application/octet-stream） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

地址只供签发时的文档使用。重新加载、转到其他页面、关闭窗口或文件改变都会使它失效。每个文档保留最多 64 个地址，超出后淘汰最久未使用的地址，不设置固定有效秒数。地址只包含随机令牌，不包含文件路径。

页面须来自可信的 HTTP(S) 来源，且必须先设置 `crossOrigin = 'anonymous'`，再设置 `src`。`about:blank`、`file:` 等不透明来源无法在 CORS 请求中标识签发页面，因此不能签发媒体地址；其他 Bridge 调用仍沿用原来的来源名单。

| 请求 | 响应 |
| --- | --- |
| GET，带合法单段 Range | 206，每段最多 2 MiB，浏览器可接着请求下一段 |
| GET，以 `bytes=N-` 接续上一段 | 206，来源响应较慢时（如 NAS）每段最多加大到 8 MiB，跳转后恢复为 2 MiB；32 位 foobar2000 始终为 2 MiB |
| GET，不带 Range，文件不超过 2 MiB | 200，返回完整文件 |
| 大文件不带 Range、多段或不可满足的 Range | 416，含 `Content-Range: bytes */size` |
| HEAD | 200，返回完整文件大小，不含正文 |
| OPTIONS | 校验具体来源、GET/HEAD 方法和 Range 请求头 |
| 未知令牌、其他文档或权限拒绝 | 403 |
| 已签发文件被删除，或大小、mtime 改变 | 410，需重新签发 |
| 队列已满、正在退出或共享冲突重试失败 | 503 |

响应带 `Cache-Control: no-store`、由大小与 mtime 组成的 ETag，以及字节范围头。CORS 只允许签发页面的具体可信来源，错误响应也遵循相同规则。地址不能转交其他窗口使用。每次请求及返回字节前都会重新检查权限。

## media.getContainerInfo

<!-- api-schema:begin media.getContainerInfo -->
实验性 API，后续版本可能发生变化。

无需解码读取 MP4/QuickTime 或 Matroska/WebM 容器元数据（未知字段自动省略，不识别格式返回 recognized:false；已识别容器损坏或超出解析资源限制返回 OPERATION_FAILED 而非空轨道；路径规则与 getStreamUrl 一致，不受子曲目后缀影响并描述完整容器；foobar2000 将 MP4 与 Matroska 每章作为独立子曲目播放，章节 subsong 标识子曲目序号，章节结构损坏时仅省略 chapters；要求可信 HTTP(S) 文档环境；QuickTime cmov 压缩头与 rmra 引用电影不支持且返回 OPERATION_FAILED）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `path` | `string` | 是 | 本地容器路径（访问文件前去掉子曲目后缀）。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `recognized` | `boolean` | 格式是否属于受支持的容器格式 |
| `container` | `"mp4" \| "mov" \| "matroska" \| "webm"` | 根据文件结构识别的容器类型 |
| `mimeType` | `string` | 容器 MIME 类型 |
| `duration` | `number` | 容器声明的呈现时长（单位秒，未知时省略） |
| `tracks` | `ContainerTrack[]` | 容器声明的轨道列表（不识别格式时为空数组） |
| `tracks[].id` | `string` | 容器轨道标识（保留为字符串） |
| `tracks[].type` | `"video" \| "audio" \| "subtitle" \| "image" \| "other"` | 轨道内容类别（封面图片不作为视频轨） |
| `tracks[].codec` | `string` | 原始 sample entry 或 Matroska CodecID |
| `tracks[].codecs` | `string` | RFC 6381 codecs 字符串（可完整确定时提供） |
| `tracks[].mimeType` | `string` | 适用于当前轨道的容器 MIME 类型 |
| `tracks[].duration` | `number` | 轨道声明的时长（单位秒） |
| `tracks[].startTime` | `number` | 容器时间轴上的首次呈现时刻（单位秒，可确定时提供） |
| `tracks[].language` | `string` | 容器记录的轨道语言 |
| `tracks[].name` | `string` | 容器记录的轨道名称 |
| `tracks[].default` | `boolean` | 格式定义默认轨时的默认轨标记 |
| `tracks[].forced` | `boolean` | 格式定义强制轨时的强制轨标记 |
| `tracks[].width` | `integer` | 编码宽度（单位像素） |
| `tracks[].height` | `integer` | 编码高度（单位像素） |
| `tracks[].displayAspectRatio` | `number` | 显示宽高比（显示宽度 / 显示高度） |
| `tracks[].rotation` | `number` | 顺时针显示旋转角度（变换为纯旋转时提供） |
| `tracks[].frameRate` | `number` | 声明帧率或平均帧率（单位 fps，不表示可变帧率峰值） |
| `tracks[].bitrate` | `integer` | 平均码率（单位 bit/s）；取容器声明的值，MP4 视频轨未声明时按样本总字节数除以轨道时长算出 |
| `tracks[].bitDepth` | `integer` | 声明的采样精度（单位 bit） |
| `tracks[].colorPrimaries` | `integer` | 色彩原色标识；取容器的值，容器未声明时取编码配置的值（含 H.264、HEVC 序列参数集的 VUI） |
| `tracks[].colorTransfer` | `integer` | 传递特性标识（含 HDR 传递函数），来源规则同 colorPrimaries |
| `tracks[].colorMatrix` | `integer` | 矩阵系数标识，来源规则同 colorPrimaries |
| `tracks[].fullRange` | `boolean` | 视频全范围标记（显式存在时提供），来源规则同 colorPrimaries |
| `tracks[].sampleRate` | `number` | 音频采样频率（单位 Hz） |
| `tracks[].channels` | `integer` | 声明的音频声道数 |
| `attachments` | `ContainerAttachment[]` | 附件元数据列表（不含附件内容） |
| `attachments[].id` | `string` | 容器附件标识 |
| `attachments[].name` | `string` | 存储的文件名或描述名称 |
| `attachments[].mimeType` | `string` | 声明的附件 MIME 类型 |
| `attachments[].size` | `integer` | 附件内容字节数 |
| `chapters` | `ContainerChapter[]` | 按容器顺序排列的章节列表（对应 foobar2000 子曲目顺序，不按起点时间排序；MP4 优先使用 QuickTime 章节轨，缺失时回退至 Nero chpl；Matroska 列出各版本的顶层章节，含隐藏章节；容器未声明章节时为空数组，章节损坏或指向外部文件时省略） |
| `chapters[].start` | `number` | 容器时间轴上的起点时间（单位秒） |
| `chapters[].end` | `number` | 终点时间（单位秒；容器声明的终点，未声明时取同版本下一章起点，最后一章取容器总时长） |
| `chapters[].title` | `string` | 容器记录的章节标题 |
| `chapters[].language` | `string` | 容器记录的标题语言 |
| `chapters[].edition` | `integer` | 章节所属 Matroska 版本在容器中的序号（从 0 起，仅在包含多套版本时提供） |
| `chapters[].subsong` | `integer` | 播放当前章节的 foobar2000 子曲目序号（用于 path\\|subsong:N；仅在 foobar2000 拆分的子曲目数与章节数相同且时长匹配时提供） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

解析器直接读取 MP4/QuickTime 与 Matroska/WebM 结构，不做解码；跳过媒体数据，并限制读取量、嵌套深度与结构数量。未知格式返回 `recognized: false`，已识别容器损坏或超过资源限制则报 `OPERATION_FAILED`。QuickTime 压缩电影头（`cmov`）与引用电影（`rmra`）也返回 `OPERATION_FAILED`，不会跟随外部引用读取文件。

轨道 ID 是字符串。时间单位为秒，尺寸为像素，采样率为 Hz，码率为 bit/s；可选字段缺失表示未知，名称、语言或标题不是合法 UTF-8 时同样省略。封面列为图像或附件元数据，不当作视频轨。附件只给出已知的名称、MIME 与大小，不提供提取地址或文件内容。

### 章节

foobar2000 把 MP4 与 Matroska 文件的每一章当作一个子曲目播放，子曲目的播放位置从这一章的起点算 0。`chapters` 按与子曲目相同的顺序列出章节：

- MP4 有 QuickTime 章节轨时用它，与 foobar2000 一致，否则用 Nero `chpl`。承载章节标题的文本轨报告为 `type: 'other'`，不算字幕。
- Matroska 依次列出每一套版本的顶层章节，隐藏、停用的也列，不列嵌套章节。有多套版本时，`edition` 指明章节属于哪一套。
- 只有 foobar2000 把文件拆成与章节同样多的子曲目，且除最后一章外每章时长与对应子曲目相差不超过 10 ms 时，才给出 `subsong`。foobar2000 把最后一个子曲目延到音频末尾，所以不比它的时长。

要显示章节子曲目的画面，找 `subsong` 与正在播放的曲目相同的那一章，让视频从它的 `start` 开始：

```ts
import { media, unwrap } from 'foo-webview-sdk/bridge';

async function chapterStart(path: string, subsong: number): Promise<number> {
    const info = unwrap(await media.getContainerInfo(path));
    return info.chapters?.find(chapter => chapter.subsong === subsong)?.start ?? 0;
}
```

当前限制：

- 不扫描 edit list、composition offset 和 Matroska 首个 Block，因此省略 `startTime`。章节时间按容器记录读取，不套用章节轨的 edit list。
- Matroska 章节指向别的文件（`ChapterSegmentUID`）时省略 `chapters`。有序版本按章节在文件里的位置列出，不拼成按播放顺序的时间轴。
- MP4 的 enabled 标记不等同于默认或强制轨，所以不据此填写 `default`、`forced`。AVC 轨不报 `bitDepth`，序列参数集只用来补容器没写的色彩字段。
- 不把 Matroska 的容器时长当作每条轨道的时长；缺少帧率、码率或编码配置时保留未知。
- MP4 多份 sample description 不一致时，只保留共同字段；sample-entry 编码不同则返回 `codec: 'unknown'`。
- 压缩 MP4 音轨的 sample entry 可能使用占位采样率和声道数，只有编码配置能确定这些值时才返回。目前解析 AAC 配置，不解析 PCE 声道布局及 ER/ELD 专用扩展。

能识别容器不代表浏览器能播放。SDK 的 `canPlay(track)` 可提供能力参考，调用方仍须处理媒体元素报错。

## media.readSubtitleTrack

<!-- api-schema:begin media.readSubtitleTrack -->
实验性 API，后续版本可能发生变化。

把本地 MP4 或 Matroska 文件中的一条文本字幕轨读成该格式的完整字幕文件（时间以容器时间轴为准，与章节起点相同；Matroska 的 S_TEXT/UTF8 得到 srt，S_TEXT/ASS、S_TEXT/SSA 与早期的 S_ASS、S_SSA 得到 ass，WebVTT 轨得到只含正文与时间的 vtt；MP4 的 tx3g（mov_text）得到 srt；Matroska 轨需要扫描整个文件，大文件可能耗时数秒，扫描结果保留该文件的全部文本轨供后续调用；不是合法 UTF-8 的条目略过；路径规则与 getStreamUrl 一致，要求可信 HTTP(S) 文档环境；轨道不存在或不是字幕轨返回 NOT_FOUND；位图字幕、其他编码、zlib 压缩或加密的 Matroska 轨返回 NOT_SUPPORTED；容器损坏、文本超过 16 MiB 或 IO 错误返回 OPERATION_FAILED）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `path` | `string` | 是 | 本地容器路径（访问文件前去掉子曲目后缀）。不能为空。 |
| `trackId` | `string` | 是 | getContainerInfo 返回的轨道 id。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `format` | `"srt" \| "ass" \| "vtt"` | text 的字幕格式 |
| `text` | `string` | 完整的字幕文件文本 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

Chromium 不渲染 MP4 与 Matroska 里的字幕轨。页面先用 `media.getContainerInfo` 找出 `type` 为 `subtitle` 的轨道，再按轨道 id 取回字幕文本，交给显示外挂字幕的同一个解析器：

```ts
import { media, unwrap } from 'foo-webview-sdk/bridge';

async function embeddedSubtitle(path: string) {
    const info = unwrap(await media.getContainerInfo(path));
    const subtitles = info.tracks.filter(track => track.type === 'subtitle');
    const track = subtitles.find(candidate => candidate.default) ?? subtitles[0];
    if (!track) return null;
    return unwrap(await media.readSubtitleTrack(path, track.id)); // { format, text }
}
```

- 时间以容器时间轴为准。正在播放的是章节子曲目时，减去该章节的 `start`，与视频画面的换算相同。
- `ass` 保留原文件的脚本信息、样式与事件格式行，事件按容器记录的读取顺序排列。`srt` 与 `vtt` 按起点排序；Matroska 条目没有时长时，结束于下一条的起点。
- Matroska 要扫描整个文件才能找齐字幕块，大文件在机械硬盘上可能要数十秒。同一文件的其他文本轨在这次扫描中一并取出，再取时不再扫描；文件改动后重新扫描。扫描在单独的线程上进行，不影响 `media.getStreamUrl` 地址的读取。
- 位图字幕（PGS、VobSub、DVB）返回 `NOT_SUPPORTED`。页面可以照常列出这些轨道，标为不可用。

## media.getKeyframes

<!-- api-schema:begin media.getKeyframes -->
实验性 API，后续版本可能发生变化。

列出本地 MP4 或 Matroska 文件中一条视频轨的关键帧，并给出 WebCodecs VideoDecoder 单独解码每一帧所需的配置（关键帧数据经 getStreamUrl 地址按闭区间 Range 读取，超过 2 MiB 的帧要分多次请求；MP4 的时间计入显示时间偏移与编辑列表的起点平移；Matroska 轨按 Cues 定位，没有 Cues 的文件要扫描整个文件，大文件可能耗时数秒；关键帧超过 20000 个时按时长等分抽稀，每份保留一个；索引按文件缓存；路径规则与 getStreamUrl 一致，要求可信 HTTP(S) 文档环境；轨道不存在或不是视频轨返回 NOT_FOUND；不识别的容器、分片 MP4、有多个样本描述或没有 codecs 值的轨道、带内容编码或使用 lacing 的 Matroska 轨返回 NOT_SUPPORTED；容器损坏或 IO 错误返回 OPERATION_FAILED）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `path` | `string` | 是 | 本地容器路径（访问文件前去掉子曲目后缀）。不能为空。 |
| `trackId` | `string` | 否 | getContainerInfo 返回的轨道 id，省略时取第一条视频轨。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `trackId` | `string` | 关键帧所属的轨道 id |
| `codec` | `string` | RFC 6381 codecs 字符串，用作 VideoDecoderConfig.codec |
| `description` | `string` | avcC、hvcC 或 av1C 记录的 Base64，用作 VideoDecoderConfig.description；其他编码没有此字段 |
| `keyframes` | `VideoKeyframe[]` | 按显示时间排序的关键帧 |
| `keyframes[].time` | `number` | 容器时间轴上的显示时间（单位秒） |
| `keyframes[].offset` | `integer` | 帧数据在文件中的字节偏移 |
| `keyframes[].size` | `integer` | 帧数据的字节数 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

进度条预览只解关键帧：每个关键帧都能单独解码，出图不必等关键帧与指针位置之间的那些帧。SDK 的 [`KeyframePreview`](../sdk/media.md#进度条预览) 按这份列表读取、解码、缩小并缓存缩略图；只有自己处理解码时才直接调用本方法：

```ts
import { media, unwrap } from 'foo-webview-sdk/bridge';

async function keyframeAt(path: string, seconds: number) {
    const index = unwrap(await media.getKeyframes(path));
    const keyframe = index.keyframes.findLast(frame => frame.time <= seconds) ?? index.keyframes[0];
    if (!keyframe) return null;
    const { url } = unwrap(await media.getStreamUrl(path));
    const end = keyframe.offset + keyframe.size - 1;
    const response = await fetch(url, { headers: { Range: `bytes=${keyframe.offset}-${end}` } });
    return { index, keyframe, data: new Uint8Array(await response.arrayBuffer()) }; // 一次响应最多 2 MiB
}
```

- 把 `codec` 与 Base64 解码后的 `description` 交给 `VideoDecoder.configure`，每帧作为 `type` 为 `key` 的 `EncodedVideoChunk` 解码。
- 时间以容器时间轴为准，与章节、字幕相同。正在播放的是章节子曲目时，减去该章节的 `start`。
- 缩略图显示指针位置及之前最近的关键帧，最多早一个关键帧间隔。
- MP4 的索引来自文件头里现成的样本表。Matroska 的索引来自 Cues；没有 Cues 的文件要扫描整个文件，与字幕一样在单独的线程上进行。索引按文件缓存。
- Matroska 的 VP9 轨通常没有编码配置，此时 `codec` 的档次与位深取自第一个关键帧，级别写 1.0。

## 标题格式字段 `%webview_has_video%`

组件提供标题格式字段 `%webview_has_video%`。文件含视频轨时为 `1`，否则为空；封面图不算视频轨。能用标题格式的地方都能用它，包括媒体库搜索与自动播放列表的查询，例如 `%webview_has_video% IS 1`。

- 只检查扩展名为 `.mp4`、`.m4v`、`.mov`、`.mkv`、`.webm` 的文件，其他文件的字段始终为空。
- 第一次为某个文件求这个字段时，宿主在后台用 `media.getContainerInfo` 的解析器检查它。解析完成之前字段为空；完成后 foobar2000 刷新相关曲目，自动播放列表随之更新。因此对全库查询时，每个这样的文件都会被检查一次。
- 结果跨重启保留。foobar2000 数据库里记录的文件大小或修改时间变化后，宿主会重新检查。
- 已识别但损坏的容器按没有视频处理。读取失败的文件在 foobar2000 下次启动后重新检查。
