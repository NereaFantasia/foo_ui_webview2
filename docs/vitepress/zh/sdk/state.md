# fb.state 响应式状态

`fb.state` 记录 SDK 收到的最新播放事件，初始值为各字段的默认值。若页面加载时已有曲目在播放，可调用 `fb.player.getState()` 和 `fb.player.getCurrentTrack()` 初始化界面。

## 属性

| 属性 | 类型 | 说明 |
| --- | --- | --- |
| volume | number | 最近一次事件报告的音量（0–100），初始为 `0`。用 `fb.player.getVolume()` 读取当前值 |
| isPlaying | boolean | `trackChanged` 先将其设为 `true`，即使起播时已暂停。随后的 `stateChanged` 仅在 `playing` 时将其设为 `true` |
| currentTrack | `TrackInfo \| null` | 最近一次曲目切换事件报告的曲目。初始值为 `null`，停止播放后保留 |
| position | number | 播放位置，单位为秒。所有窗口隐藏时，宿主跳过时间更新。 |

## 自动更新机制

`fb.state` 通过监听以下事件自动更新：

| 事件 | 更新字段 |
| --- | --- |
| playback:stateChanged | isPlaying、position |
| playback:trackChanged | currentTrack、isPlaying = true |
| playback:stopped | isPlaying = false、position = 0 |
| playback:volumeChanged | volume |
| playback:time | position |

## 使用示例

### 基本读取

```javascript
console.log(fb.state.isPlaying);     // true
console.log(fb.state.volume);        // 80
console.log(fb.state.position);      // 42.5
console.log(fb.state.currentTrack);  // {title, artist, album, ...}
```

### 定时器轮询 UI 更新

```javascript
setInterval(() => {
    document.getElementById('playing').textContent = fb.state.isPlaying ? '▶' : '⏸';
    document.getElementById('position').textContent = Math.floor(fb.state.position) + 's';
}, 500);
```

### 结合事件使用

```javascript
// state 自动更新，事件回调可以直接读取 state
fb.on('playback:trackChanged', () => {
    const track = fb.state.currentTrack;
    document.title = `${track.title} - ${track.artist}`;
});
```

::: tip 状态监听建议
`fb.state` 是简单的状态快照，不是 Proxy 响应式对象。如需精确状态变化通知，请使用 `fb.on()` 订阅事件。如需精确的实时值，请使用 `fb.player.getState()` / `fb.player.getPosition()` 等 API。
:::

::: warning 与 SMP 兼容层的区别
`fb.state` 仅跟踪 4 个基本字段。如需完整的缓存状态（播放列表、配置等），请使用 SMP 兼容层的 `window.smp.cache`，详见 [SMP 兼容层](/zh/reference/smp-compat)。
:::
