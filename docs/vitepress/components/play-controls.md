# A. Playback Controls

[Register the components](./index.md) before running these examples. Each script runs independently after its HTML and selects the first matching element on the page.

## `<fb-play-button>` {#fb-play-button}

The button pauses or resumes playback. When playback is stopped, it starts playback.

```html
<fb-play-button>
  <span slot="play-icon">▶</span>
  <span slot="pause-icon">⏸</span>
</fb-play-button>
```

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `playing` | boolean | — | Read-only reflection of the playing state |

**CSS Parts:** `button`  
**Slots:** `play-icon` (default: ▶), `pause-icon` (default: ⏸)  
**ARIA:** `role="button"`; `aria-label` changes between `Play` and `Pause`

**Events**

On connection the button subscribes to `playback:stateChanged` and calls `fb.player.getState()`. The initial response and each notification trigger an event, even when the state repeats.

| State | Event | Visible slot |
| --- | --- | --- |
| `playing` | `fb-play` | `pause-icon` |
| `paused` or `stopped` | `fb-pause` | `play-icon` |

If the initial read resolves with `success: false` and no `state`, the button shows `play-icon` and emits `fb-pause`. If the promise rejects, the button keeps its current display and emits nothing. In either case, it continues to receive state notifications.

Clicking the button calls `fb.player.toggle()`. Neither success nor failure of that call directly triggers an event. To distinguish a pause from a stop, read `state` from `playback:stateChanged`.

This example listens to a button already on the page. To catch the initial response, attach listeners before inserting the button.

```js
/** @type {import('foo-webview-sdk/components').FbPlayButton | null} */
const el = document.querySelector('fb-play-button');
if (!el) throw new Error('Missing <fb-play-button>.');

el.addEventListener('fb-play', e => { /* pause icon visible */ });
el.addEventListener('fb-pause', e => { /* play icon visible */ });
```

## `<fb-stop-button>` {#fb-stop-button}

Stops playback.

```html
<fb-stop-button>⏹</fb-stop-button>
```

**CSS Parts:** `button`
**Slots:** default slot (default: ⏹)

**Events:**

```js
/** @type {import('foo-webview-sdk/components').FbStopButton | null} */
const el = document.querySelector('fb-stop-button');
if (!el) throw new Error('Missing <fb-stop-button>.');

el.addEventListener('fb-stop', e => { /* playback stopped */ });
```

## `<fb-prev-button>` {#fb-prev-button}

Requests the previous track. `fb-prev` fires when the command succeeds.

```html
<fb-prev-button>⏮</fb-prev-button>
```

**CSS Parts:** `button`
**Slots:** default slot (default: ⏮)

**Events:**

```js
/** @type {import('foo-webview-sdk/components').FbPrevButton | null} */
const el = document.querySelector('fb-prev-button');
if (!el) throw new Error('Missing <fb-prev-button>.');

el.addEventListener('fb-prev', e => { /* previous track requested */ });
```

## `<fb-next-button>` {#fb-next-button}

Requests the next track. `fb-next` fires when the command succeeds.

```html
<fb-next-button>⏭</fb-next-button>
```

**CSS Parts:** `button`
**Slots:** default slot (default: ⏭)

**Events:**

```js
/** @type {import('foo-webview-sdk/components').FbNextButton | null} */
const el = document.querySelector('fb-next-button');
if (!el) throw new Error('Missing <fb-next-button>.');

el.addEventListener('fb-next', e => { /* next track requested */ });
```

## `<fb-shuffle-button>` {#fb-shuffle-button}

Two-state shuffle control. Activating it from any non-shuffle order selects `shuffle-tracks` (order 4); activating it from any shuffle order (3–6) selects `default` (order 0).

```html
<fb-shuffle-button>🔀</fb-shuffle-button>
```

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `active` | boolean | — | Read-only reflection; present for playback orders 3–6 |

**CSS Parts:** `button`
**Slots:** default slot (default: 🔀)
**ARIA:** `aria-pressed` reflects the active state

**Events:**

```js
/** @type {import('foo-webview-sdk/components').FbShuffleButton | null} */
const el = document.querySelector('fb-shuffle-button');
if (!el) throw new Error('Missing <fb-shuffle-button>.');

el.addEventListener('fb-shuffle-toggle', e => {
  console.log(e.detail.active, e.detail.order);
});
```

## `<fb-repeat-button>` {#fb-repeat-button}

Cycles through `off` → `repeat-playlist` → `repeat-track` → `off`. If the current order is random or a shuffle order, the first activation selects `repeat-playlist`.

```html
<fb-repeat-button>
  <span slot="off">🔁</span>
  <span slot="playlist">🔁</span>
  <span slot="track">🔂</span>
</fb-repeat-button>
```

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `mode` | `'off' \| 'playlist' \| 'track'` | `'off'` | Read-only reflection of the resolved repeat mode |

**CSS Parts:** `button`
**Slots:** `off` (default: 🔁), `playlist` (default: 🔁), `track` (default: 🔂)

**Events:**

```js
/** @type {import('foo-webview-sdk/components').FbRepeatButton | null} */
const el = document.querySelector('fb-repeat-button');
if (!el) throw new Error('Missing <fb-repeat-button>.');

el.addEventListener('fb-repeat-change', e => {
  console.log(e.detail.mode, e.detail.order);
});
```

## `<fb-stop-after-current>` {#fb-stop-after-current}

Toggles the foobar2000 “stop after current track” setting.

```html
<fb-stop-after-current>⏏</fb-stop-after-current>
```

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `active` | boolean | — | Read-only reflection of whether the setting is enabled |

**CSS Parts:** `button`
**Slots:** default slot (default: ⏏)
**ARIA:** `aria-pressed` reflects the active state

**Events:**

```js
/** @type {import('foo-webview-sdk/components').FbStopAfterCurrent | null} */
const el = document.querySelector('fb-stop-after-current');
if (!el) throw new Error('Missing <fb-stop-after-current>.');

el.addEventListener('fb-stop-after-current-toggle', e => {
  console.log(e.detail.active);
});
```
