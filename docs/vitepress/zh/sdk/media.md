# 本地媒体

`media` 读取本地容器信息并签发绑定当前文档的地址；`MediaElementFollower` 让静音的浏览器媒体元素跟随 foobar2000 播放。这些接口目前标记为实验性。

```ts
import { media, unwrap, canPlay, MediaElementFollower } from 'foo-webview-sdk/bridge';

const info = unwrap(await media.getContainerInfo('E:\\Music\\clip.mp4'));
const videoTrack = info.tracks.find(track => track.type === 'video');
if (videoTrack) console.log(await canPlay(videoTrack));

const element = document.createElement('video');
document.body.append(element);
const follower = new MediaElementFollower(element);
const unsubscribe = follower.onError(error => console.error(error));
await follower.setSource('E:\\Music\\clip.mp4');

// 隐藏视图时暂停跟随
follower.suspend();
// 重新显示时恢复跟随
follower.resume();

// 移除视图时释放资源
unsubscribe();
follower.dispose();
```

`media.getStreamUrl(path)`、`media.getContainerInfo(path)`、`media.readSubtitleTrack(path, trackId)` 与 `media.getKeyframes(path, trackId?)` 返回宿主的成功或失败信封，可用 `unwrap` 或检查 `success`。路径权限、容器范围、地址寿命、HTTP 响应与[内嵌字幕](../api/media.md#media-readsubtitletrack)见 [Media API](../api/media.md)。媒体地址要求可信的 HTTP(S) 页面，以及提供 `ICoreWebView2_22` 的 WebView2 运行时。指定结束位置的 Range 请求每次最多返回 2 MiB。连续读取 `bytes=N-` 较慢时，64 位宿主会把分段从 2 MiB 逐步增至最多 8 MiB，32 位宿主仍为 2 MiB。

## 判断浏览器能力

`canPlay(track)`（也可调用 `media.canPlay(track)`）返回：

| 字段 | 含义 |
| --- | --- |
| `supported` | MediaCapabilities 的解码支持判断，未知时为 `'unknown'` |
| `smooth` | 预计是否流畅，未知时为 `'unknown'` |
| `powerEfficient` | 预计是否节能，未知时为 `'unknown'` |
| `canPlayType` | 媒体元素给出的 `''`、`'maybe'`、`'probably'`，或 `'unknown'` |

视频查询需要编码配置、尺寸以及调用方已确认的最大值：`canPlay(track, { maxFrameRate, maxBitrate })`。两个最大值分别以帧每秒和 bit/s 为单位，码率须为正的安全整数。容器中的帧率和码率可能是平均值，不能直接代作最大值；若调用方已确认素材使用恒定帧率和码率，可以传入该恒定值。缺少任一最大值时，MediaCapabilities 结果保持未知，仍会查询 `canPlayType`。

音频查询使用轨道的平均码率、声道数、采样率和编码配置。缺少必要输入时，结果保持未知。`canPlayType` 的乐观回答不会覆盖 MediaCapabilities 的否定回答。Matroska 的能力判断只供参考，实际播放仍可能失败。

## 跟随播放

用 `new MediaElementFollower(element, { clock?, offsetSeconds? })` 创建。传入的 `PlaybackClock` 仍由调用方释放；不传时，跟随器自建并负责释放。正的偏移量表示元素比 foobar2000 时钟提前相应秒数。

[`PlaybackClock.stalled`](./player.md#playbackclock) 为 `true` 时，跟随器将元素暂停在当前帧，不跳转也不调速。播放位置再次变化后，跟随器首次检查偏差时采用 50 ms 的阈值，按需对齐位置并继续播放。若已调用 `suspend()`，仍须调用 `resume()` 才能恢复跟随。自定义时钟可以省略 `stalled`，此时跟随器仍只依据播放状态和位置同步。

传入的元素不能带有 `srcObject` 或 `<source>` 子元素，构造器会拒绝这些竞争来源。跟随器持有元素期间，外部代码不要修改媒体源。跟随器在设置源之前设定 `preload="metadata"`、静音和匿名 CORS。

播放期间每 100 ms 检查一次：误差不超过 50 ms 时不动，小于 250 ms 时以 0.95–1.05 的速度追齐，更大时跳转。跳转要从前一个关键帧解码到目标，关键帧稀疏的视频可能为此耗时数秒，再跳转一次仍会留下相近的误差。因此元素落后不超过上一次跳转耗时的三倍，或超前不超过该耗时时，改以 0.25–4 倍速追齐。foobar2000 暂停或停止时，误差达到 50 ms 才跳转。这些检查不会打断进行中的跳转；播放期间跳转时，落点比时钟提前上一次跳转所用的时间，最多 5 秒。因此跳转较慢的源，例如从网络取数据的本机后端，也能追上时钟。宿主明确 seek 时立即对齐，仍在等待新时钟快照时则先等待读取完成；暂停和停止在读取期间也会立即暂停元素。首次播放和页面恢复可见时，先完整读取宿主状态与位置再继续播放，期间换源也要等待读数完成。借用的时钟必须遵守 `resync({ rejectOnFailure: true })`：两项读数都成功才更新快照，否则拒绝，不能只更新其中一项。

- `setSource(source, { timelineOffset?, renew? })` 为本地文件签发地址并加载；`http://` 或 `https://` 地址原样加载，见[服务器提供的视频](#服务器提供的视频)。`setSource(null)` 清空。`timelineOffset` 是这首曲目在文件里的起点，单位秒，与 `offsetSeconds` 相加。
- 换曲时元素暂停，直到主题选择下一个路径。再次选择同一个文件（带不带、带哪个 `|subsong:N` 后缀都算）时，保留已加载的资源，只移到新的 `timelineOffset`；换成别的文件才替换资源。该文件的地址仍在签发时，这次调用随那次请求一起完成。换曲时仍在加载的资源会被丢弃。
- `resync()` 先暂停元素，再读取宿主时钟并在成功后对齐。读取失败会保持暂停，之后成功重试可以恢复。它也可清除能恢复的 `play()` 拒绝；终止性的媒体源错误需要重新 `setSource`。
- `suspend()` 暂停元素并停止跟随，适合在元素被隐藏时使用。源和已缓冲的数据都保留。挂起期间换曲和 `setSource` 照常生效，但不会开始播放。`resume()` 恢复跟随，按播放期间的规则纠正误差，因此短暂挂起后元素靠调速追上，不必跳转。要释放资源，调用 `setSource(null)`。
- `error` 为当前错误或 `null`；`onError(listener)` 返回取消订阅函数。
- `dispose()` 释放定时器、订阅和 DOM 监听，清空源并暂停元素；之后调用设置源或重新同步的方法会拒绝。

浏览器的媒体网络错误不提供 HTTP 状态码，因此每次明确设置源后，跟随器最多为 `MEDIA_ERR_NETWORK` 换两次新地址：本地文件由宿主重新签发，http(s) 地址由 `renew` 提供。恢复使用最新时钟位置；权限拒绝和解码错误会停止恢复。旧的签发请求和 `play()` 拒绝不会影响较新的源。

`<script>` 包也提供 `fb.media`、`fb.MediaElementFollower`、`fb.canPlay`。跟随器自己不查章节，不切换 foobar2000 的曲目，不选择浏览器音轨，也不会取消静音。

### 服务器提供的视频

`setSource` 也接受 `http://` 或 `https://` 地址，例如主题本机后端为在线曲目提供的 MV。foobar2000 播放声音，静音的元素跟随它。服务器须满足以下要求：

- 对页面来源返回 `Access-Control-Allow-Origin`。元素以匿名 CORS 请求视频；缺少这个头时，元素通常报 `MEDIA_ERR_SRC_NOT_SUPPORTED`，CORS 错误只出现在 DevTools 控制台。
- 以 `206 Partial Content` 响应 Range 请求，否则拖动和大误差校正无法跳转。
- 提供一个可渐进播放的文件，如 MP4、WebM。DASH、HLS 等自适应流须由服务器转成单个视频文件；不接受 Media Source Extensions 的 `blob:` 地址。

主机写 `127.0.0.1` 或 `localhost`。Chromium 把回环地址视为可信地址；在 `https:` 页面里，其他主机名的 `http:` 地址属于混合内容。

`timelineOffset` 是曲目声音在视频里的起点，单位秒：视频有前奏时为正，视频比声音晚开始时为负。出现网络错误后，`renew` 返回新地址，例如上游链接过期时。每次调用 `setSource` 后最多调用两次；换曲或再次调用 `setSource` 之后才到的结果会被丢弃。不传 `renew` 时，网络错误经 `onError` 报告。

```ts
import { MediaElementFollower } from 'foo-webview-sdk/bridge';

// 向主题后端查询曲目的视频地址与前奏长度
declare function getVideo(trackId: string): Promise<{ url: string; intro: number }>;

const follower = new MediaElementFollower(document.createElement('video'));

async function followOnlineTrack(trackId: string) {
    const video = await getVideo(trackId);
    await follower.setSource(video.url, {
        timelineOffset: video.intro,
        renew: async () => (await getVideo(trackId)).url,
    });
}
```

### 章节子曲目

foobar2000 将 MP4 或 Matroska 章节作为独立子曲目播放时，位置从章节起点算。在 [`media.getContainerInfo`](../api/media.md#章节) 里找到这一章并传入它的起点，连续的几章就会一直用同一个已加载的文件：

```ts
import { media, unwrap, MediaElementFollower } from 'foo-webview-sdk/bridge';

const follower = new MediaElementFollower(document.createElement('video'));

async function followTrack(path: string, subsong: number) {
    const info = unwrap(await media.getContainerInfo(path));
    const chapter = info.chapters?.find(item => item.subsong === subsong);
    await follower.setSource(`${path}|subsong:${subsong}`, { timelineOffset: chapter?.start ?? 0 });
    // 其他版本的章节对应别的子曲目
    return info.chapters?.filter(item => item.edition === chapter?.edition) ?? [];
}
```

```ts
import * as fb from 'foo-webview-sdk/bridge';

const path = 'E:\\Music\\clip.mp4';
const url = fb.unwrap(await fb.media.getStreamUrl(path)).url;
const container = fb.unwrap(await fb.media.getContainerInfo(path));
console.log(url, container.tracks);
```

### 内嵌字幕

`media.readSubtitleTrack(path, trackId)` 把一条文本字幕轨读成完整的 `srt`、`ass` 或 `vtt` 文件，时间以容器时间轴为准，交给解析外挂字幕的同一个解析器即可。Matroska 轨第一次读取时要扫描整个文件。支持的格式与限制见 [`media.readSubtitleTrack`](../api/media.md#media-readsubtitletrack)。

```ts
import * as fb from 'foo-webview-sdk/bridge';

const path = 'E:\\Video\\episode.mkv';
const info = fb.unwrap(await fb.media.getContainerInfo(path));
const track = info.tracks.find(item => item.type === 'subtitle');
if (track) {
    const subtitle = fb.unwrap(await fb.media.readSubtitleTrack(path, track.id));
    console.log(subtitle.format, subtitle.text.length);
}
```

### 进度条预览

`KeyframePreview` 把视频文件的关键帧做成进度条上的缩略图：用 `media.getKeyframes` 列出关键帧，经 `media.getStreamUrl` 地址读取，再用 WebCodecs 逐帧解码。`frameAt(seconds)` 返回该时刻及之前最近的关键帧时间和 JPEG 对象 URL。早于首帧时取首帧，没有关键帧时返回 `null`。新的调用会中止尚未完成的旧调用，指针每次移动都可以调用。`prefetch()` 在后台补齐缩略图，能软解时用软解；页面不可见时，或 `video` 选项的元素正以高于 1080 像素的画面播放时暂停。缓存淘汰缩略图或调用 `dispose()` 时撤销对应地址，拿到后应立即赋给元素。限制见 [`media.getKeyframes`](../api/media.md#media-getkeyframes)。

```ts
import * as fb from 'foo-webview-sdk/bridge';

const path = 'E:\\Video\\episode.mkv';
const video = document.querySelector('video')!;
const preview = new fb.KeyframePreview(path, { width: 256, video });
await preview.ready; // 轨道解不了时以 NOT_SUPPORTED 拒绝
preview.prefetch({ interval: 10 });

const image = document.querySelector('img')!;
const frame = await preview.frameAt(95);
if (frame) image.src = frame.url;

const index = fb.unwrap(await fb.media.getKeyframes(path));
console.log(index.codec, index.keyframes.length);
preview.dispose();
```
