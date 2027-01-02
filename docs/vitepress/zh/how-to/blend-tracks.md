# 把两首歌混在一起

让上一首的尾音慢慢减弱，同时让下一首的开头逐渐响起。下面的主题代码会为歌单里每一对合适的曲目做 4 秒过渡。第一首 A 长 3 分钟时，从第 176 秒开始混入 B。4 秒后继续播放 B 的原声，已经听过的开头不会再播一次。

这是实验性功能。如需普通的交叉淡化，请在 foobar2000 的 DSP 管理器中启用交叉渐变器（Crossfader）。用下面的代码控制混音时，请先关闭交叉渐变器，否则播放器会以 `incompatible-chain` 拒绝提交。foobar2000 自带的“跳过静音区域”可以保持启用。它也会缩短混音片段中的长静音。

## 先试三首歌 {#try-it}

1. 选三首来自不同专辑的本地双声道歌曲，每首至少 12 秒，采样率相同（例如都是 44.1 kHz）。按想听的顺序放进同一个播放列表。确认播放队列为空，且没有活动的 `jitQueue` 或 `jitSession`，再选择“默认”播放顺序，关闭“播完当前后停止”和交叉渐变器。
2. 在主题的 `index.html` 旁建一个 `sdk` 文件夹，按[加载 SDK](./load-sdk.md#不用打包工具)的说明把 `bridge.global.js` 放进去。在 `</body>` 前加下面两行。已经加载过这个脚本的页面只加第二行。只在一个窗口运行示例。
3. 在 `index.html` 旁新建 `blend.js`，把完整的 JavaScript 代码复制进去。先[启用开发者工具](./dev-server.md#打开开发者工具)，重新加载主题后按 F12，切到控制台，**再从播放列表中播放第一首**。脚本在每首歌开始时收到通知。

```html
<script src="./sdk/bridge.global.js"></script>
<script type="module" src="./blend.js"></script>
```

```js
const seconds = 4;

async function readClip(track, start, end) {
    const pcm = await fb.audio.decodePcm(track.handle, { start, end, replayGain: true });
    try {
        return pcm.toAudioBuffer();
    } finally {
        pcm.release();
    }
}

function mix(tail, head) {
    const context = new OfflineAudioContext(2, tail.length, tail.sampleRate);

    function fade(buffer, start, end) {
        const source = context.createBufferSource();
        source.buffer = buffer;
        const volume = context.createGain();
        volume.gain.setValueAtTime(start, 0);
        volume.gain.linearRampToValueAtTime(end, tail.duration);
        source.connect(volume).connect(context.destination);
        source.start();
    }

    fade(tail, 1, 0);
    fade(head, 0, 1);
    return context.startRendering();
}

async function blendNext(track) {
    if (!track.playlistGuid || track.index == null) return;
    if (fb.unwrap(await fb.player.getOrder()).orderName !== 'default') return;
    if (fb.unwrap(await fb.player.getStopAfterCurrent()).enabled) return;
    if (fb.unwrap(await fb.queue.getCount()).hasItems) return;

    const page = fb.unwrap(await fb.playlist.getTracks(track.playlistGuid, track.index, 2));
    const [a, b] = page.tracks;
    if (!b || a.handle !== track.handle) return;
    if (a.album && a.album === b.album && a.albumArtist === b.albumArtist) return;
    for (const song of [a, b]) {
        if (!/^file(?:-relative)?:\/\//i.test(song.path) || song.duration < 3 * seconds) return;
    }

    const leaveAt = a.duration - seconds;
    const tail = await readClip(a, leaveAt, a.duration);
    const head = await readClip(b, 0, seconds);
    if (tail.numberOfChannels !== 2 || head.numberOfChannels !== 2) {
        console.warn(`Skipping ${tail.numberOfChannels} → ${head.numberOfChannels} channels. Both tracks must be stereo.`);
        return;
    }
    if (tail.sampleRate !== head.sampleRate) {
        console.warn(`Skipping ${tail.sampleRate} Hz → ${head.sampleRate} Hz. Choose tracks with the same sample rate.`);
        return;
    }

    const buffer = await mix(tail, head);
    const splice = await fb.audio.createSplice(buffer, {
        from: { path: a.handle, leaveAt },
        to: { path: b.handle, enterAt: seconds },
    });
    const pair = `${a.index + 1} → ${b.index + 1}`;
    console.log(pair, splice.state);
    const { warnings } = await splice.finished;
    console.log(pair, splice.state, warnings);
}

function report(error) {
    console.warn(error.reason ?? error.code ?? error.name, error.message ?? error.error);
}

let previous = fb.audio.getSplice().then(splice => splice?.finished).catch(report);
fb.on('playback:trackChanged', track => {
    previous = previous.then(() => blendNext(track)).catch(report);
});
```

看到 `1 → 2 pending` 表示播放器已接受第一段过渡。看到 `1 → 2 finished []` 表示已经接回第二首，两个接缝都没有警告。随后应看到 `2 → 3 pending` 和 `2 → 3 finished []`。最后一首没有下一首，脚本会让它自然播完。

没有看到 `pending` 时，在控制台输入 `typeof window.fb?.audio?.createSplice`。如果结果是 `"undefined"`，检查脚本路径并更新主题里的 SDK。如果结果是 `"function"`，核对下面的[跳过条件](#when-to-skip)，再从第一首重新播放。提示找不到 `audio.getSpliceState` 或 `audio.beginSplice` 时，需要更新 foobar2000 里的 WebView2 UI 组件。

## 从两段原声到一次过渡 {#how-it-works}

1. **取两段音频。** `readClip` 只读 A 的最后 4 秒和 B 的前 4 秒。`track.handle` 也能选中 CUE 文件里的指定曲目。播放时 foobar2000 会按回放增益设置调整音量，所以两次 [`decodePcm`](../sdk/audio.md#decodepcm-path-options) 都传 `replayGain: true`，避免混音时音量突然改变。`toAudioBuffer()` 复制出可编辑的音频，`finally` 里的 `release()` 随即释放原缓冲。
2. **在页面里混音。** `OfflineAudioContext` 只计算结果，不会从网页另播一份声音。它沿用 A 尾段的声道数、长度和采样率。`fade` 把两段声音同时放在开头，让 A 的音量从 1 降到 0，让 B 从 0 升到 1。想换一种淡入淡出曲线，只需改 `mix`。
3. **提前提交。** [`createSplice`](../sdk/audio.md#createsplice) 告诉播放器从 A 的 `leaveAt` 秒开始播混好的片段，播完从 B 的 `enterAt` 秒继续。默认在片段中点切换曲名。播放器会提前解码，等到听见结尾再提交就可能收到 `too-late`。
4. **等片段播完。** 界面显示 B 时，过渡可能还剩 2 秒。`previous` 让脚本等到 A → B 的 `finished` 完成后再处理 B 的换曲通知。重载页面时，[`getSplice()`](../sdk/audio.md#getsplice) 能找回还在进行的过渡。即使这次过渡失败，`catch` 也会记录原因，下一首仍能继续尝试。

## 哪些歌保留原样 {#when-to-skip}

不适合混音时，跳过这次提交即可让 foobar2000 照常播放。

- **按顺序听专辑。** 两首歌之间可能本来就有连续的声音。为保留原来的衔接，示例遇到相同的非空专辑名和相同的专辑艺术家就跳过。
- **任一首短于过渡时长的 3 倍。** 过渡太长会盖过歌曲本身。把 `seconds` 改成 6 时，每首至少要有 18 秒。
- **实际采样率不同或不是双声道。** 示例遇到这些曲目就跳过。使用 foobar2000 的“默认”输出（共享模式）时，采样率不同的两首也能混合：解码 B 的片段时传入 `sampleRate: tail.sampleRate`，再为 `createSplice` 设置 [`allowRateChange: true`](../sdk/audio.md#createsplice)。两首仍须为双声道。
- **下一首不确定。** 队列有曲目时，队首就是下一首，与播放顺序无关。队列为空时，须关闭“播放跟随光标”，并使用“默认”或“列表循环”。默认顺序取下一行。列表循环还可以从最后一行接到第一行，但列表至少要有两行。启用“播完当前后停止”时请跳过过渡。示例只处理队列为空的默认顺序。
- **数据尚未就绪的在线曲目。** 本地与在线曲目可以混排，两首都须时长已知且可跳转。过渡期间，播放器要快速读完 A 的剩余部分，再打开 B 并读取开头。提交前，在音源服务端缓存 A 从 `leaveAt` 到结尾的部分，B 则从开头缓存到 `enterAt` 之后。确认播放器可以立即按范围读取这两段音频。否则声音可能中断。实测输出缓冲为 1 秒时，B 的首次响应延迟 800 毫秒就使播放位置停滞约 250 毫秒。无法确认缓存状态时，等两首都下载完成再提交。示例只处理本地文件。
- **DSD 来源。** DSF、DFF 和 SACD ISO 都不支持过渡，即使转成 PCM 也要跳过混音，照常逐首播放。DVD-Audio ISO 尚未实测。

片段上限为 64 MiB，一次只能排一个过渡。播放期间，“使用中的 DSP”里会出现 `WebView2 UI transitions`，停止播放后消失。遇到其他提示可查 [SpliceError 原因表](../sdk/audio.md#spliceerror)。

## 听众在过渡中操作时 {#controls}

播放器开始处理混音时，过渡就算开始了，可能比听到混音略早。下表假设 A 到 B 的过渡已经准备好。若还在准备时跳转，提交会以 `seek` 失败。

| 操作 | 过渡开始前 | 过渡开始后 |
| --- | --- | --- |
| 把 C 插到队首 | 取消过渡，A 播完接 C，原因是 `next-changed` | 先接回 B，B 播完再播 C。如果播放器还没取走 B，队列中会看到 B 排在 C 前面 |
| 按下一首 | 立即切歌 | 如果播放器已把 B 排到队首，就从头播放 B，队列其余项不变 |
| 按上一首或点播 | 立即切歌 | 立即切歌，撤回播放器为过渡预排的 B |
| 停止播放 | 立即停止 | 立即停止 |
| 拖动进度条 | 仍在切入点之前就保留过渡，跳到切入点或更后面则以 `seek` 中止 | 界面还在 A 时，跳回切入点之前可以重新过渡。跳到切入点或更后面，或在界面已切到 B 时跳转，过渡中止，从目标位置播放 |
| 暂停再恢复 | 继续等待切入 | 继续播放片段 |

如果用户再次移走播放器排到队首的 B，播放器会在换曲点淡出，从实际下一首的开头播放。要试着取消过渡，在看到 `pending` 后到同一窗口的控制台运行下面的代码。`true` 表示取消成功，`finished` 会以 `AbortError` 拒绝。已经切入时返回 `false`，片段继续播放。

```js
const splice = await fb.audio.getSplice();
if (splice) console.log(await splice.cancel());
```

播放次数按曲内位置计算。换曲点早于 A 全长的三分之一时，A 不计次。如果接回 B 时已经过了 B 的第 60 秒，B 很快就会计一次。
