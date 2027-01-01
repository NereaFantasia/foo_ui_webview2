# A. 播放控制

请先[注册组件](./index.md)，再在对应的 HTML 后运行示例。每段脚本独立使用，默认选取页面中第一个匹配的组件。

## `<fb-play-button>` {#fb-play-button}

点击按钮可暂停或恢复播放。播放器已停止时，点击按钮会开始播放。

```html
<fb-play-button>
  <span slot="play-icon">▶</span>
  <span slot="pause-icon">⏸</span>
</fb-play-button>
```

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `playing` | boolean | — | 只读反映当前播放状态 |

**CSS Parts:** `button`  
**Slots:** `play-icon`（默认 ▶）、`pause-icon`（默认 ⏸）  
**ARIA:** `role="button"`，`aria-label` 在 `Play` 与 `Pause` 之间自动切换

**事件**

组件接入页面时先订阅 `playback:stateChanged`，再调用 `fb.player.getState()` 读取初始状态。初次读取收到的应答和每条状态通知都会触发事件，即使状态与上次相同。

| 状态 | 事件 | 显示的插槽 |
| --- | --- | --- |
| `playing` | `fb-play` | `pause-icon` |
| `paused` 或 `stopped` | `fb-pause` | `play-icon` |

初次读取返回 `success: false` 且没有 `state` 时，按钮显示 `play-icon` 并派发 `fb-pause`。如果 Promise 被拒绝，按钮保持当前显示，不派发事件。两种情况下，组件都会继续接收状态通知。

点击按钮会调用 `fb.player.toggle()`。调用成功或失败都不会直接触发这两个事件。需要区分暂停和停止时，请读取 `playback:stateChanged` 的 `state` 字段。

下例监听页面中已有的按钮。若要确保收到初次读取触发的事件，请在按钮接入页面前绑定监听器。

```js
/** @type {import('foo-webview-sdk/components').FbPlayButton | null} */
const el = document.querySelector('fb-play-button');
if (!el) throw new Error('找不到 <fb-play-button>');

el.addEventListener('fb-play', e => { /* 显示暂停图标 */ });
el.addEventListener('fb-pause', e => { /* 显示播放图标 */ });
```

## `<fb-stop-button>` {#fb-stop-button}

停止播放按钮，点击后停止当前曲目播放。

```html
<fb-stop-button>⏹</fb-stop-button>
```

**CSS Parts:** `button`  
**Slots:** 默认 slot（默认 ⏹）

**事件：**

```js
/** @type {import('foo-webview-sdk/components').FbStopButton | null} */
const el = document.querySelector('fb-stop-button');
if (!el) throw new Error('找不到 <fb-stop-button>');

el.addEventListener('fb-stop', e => { /* 停止 */ });
```

## `<fb-prev-button>` {#fb-prev-button}

请求播放上一首。命令成功后派发 `fb-prev`。

```html
<fb-prev-button>⏮</fb-prev-button>
```

**CSS Parts:** `button`  
**Slots:** 默认 slot（默认 ⏮）

**事件：**

```js
/** @type {import('foo-webview-sdk/components').FbPrevButton | null} */
const el = document.querySelector('fb-prev-button');
if (!el) throw new Error('找不到 <fb-prev-button>');

el.addEventListener('fb-prev', e => { /* 上一首 */ });
```

## `<fb-next-button>` {#fb-next-button}

请求播放下一首。命令成功后派发 `fb-next`。

```html
<fb-next-button>⏭</fb-next-button>
```

**CSS Parts:** `button`  
**Slots:** 默认 slot（默认 ⏭）

**事件：**

```js
/** @type {import('foo-webview-sdk/components').FbNextButton | null} */
const el = document.querySelector('fb-next-button');
if (!el) throw new Error('找不到 <fb-next-button>');

el.addEventListener('fb-next', e => { /* 下一首 */ });
```

## `<fb-shuffle-button>` {#fb-shuffle-button}

双态随机播放控制按钮。在非随机顺序下激活切换至曲目随机（order 4，`shuffle-tracks`）；在任一随机顺序（3–6）下激活则还原至默认顺序（order 0，`default`）。

```html
<fb-shuffle-button>🔀</fb-shuffle-button>
```

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `active` | boolean | — | 只读反映当前是否处于随机播放模式（适用于播放顺序 3–6） |

**CSS Parts:** `button`  
**Slots:** 默认 slot（默认 🔀）  
**ARIA:** `aria-pressed` 反映激活状态

**事件：**

```js
/** @type {import('foo-webview-sdk/components').FbShuffleButton | null} */
const el = document.querySelector('fb-shuffle-button');
if (!el) throw new Error('找不到 <fb-shuffle-button>');

el.addEventListener('fb-shuffle-toggle', e => {
  console.log(e.detail.active, e.detail.order);
});
```

## `<fb-repeat-button>` {#fb-repeat-button}

循环切换重复模式按钮：按顺序循环 `off` → `repeat-playlist` → `repeat-track` → `off`；当前处于随机播放时首次激活直接切换至 `repeat-playlist`。

```html
<fb-repeat-button>
  <span slot="off">🔁</span>
  <span slot="playlist">🔁</span>
  <span slot="track">🔂</span>
</fb-repeat-button>
```

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `mode` | `'off' \| 'playlist' \| 'track'` | `'off'` | 只读反映当前解析后的重复播放模式 |

**CSS Parts:** `button`  
**Slots:** `off`（默认 🔁）、`playlist`（默认 🔁）、`track`（默认 🔂）

**事件：**

```js
/** @type {import('foo-webview-sdk/components').FbRepeatButton | null} */
const el = document.querySelector('fb-repeat-button');
if (!el) throw new Error('找不到 <fb-repeat-button>');

el.addEventListener('fb-repeat-change', e => {
  console.log(e.detail.mode, e.detail.order);
});
```

## `<fb-stop-after-current>` {#fb-stop-after-current}

切换 foobar2000「播放完当前曲目后停止」设置的控制按钮。

```html
<fb-stop-after-current>⏏</fb-stop-after-current>
```

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `active` | boolean | — | 只读反映当前是否已开启该设置 |

**CSS Parts:** `button`  
**Slots:** 默认 slot（默认 ⏏）  
**ARIA:** `aria-pressed` 反映激活状态

**事件：**

```js
/** @type {import('foo-webview-sdk/components').FbStopAfterCurrent | null} */
const el = document.querySelector('fb-stop-after-current');
if (!el) throw new Error('找不到 <fb-stop-after-current>');

el.addEventListener('fb-stop-after-current-toggle', e => {
  console.log(e.detail.active);
});
```
