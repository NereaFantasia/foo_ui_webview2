# F. Lyrics and Visualization

[Register the components](./index.md) before running these examples. Each script runs independently after its HTML.

## `<fb-lyrics-panel>` {#fb-lyrics-panel}

Lyrics panel displaying synchronized LRC or plain-text lyrics. Synchronized lines highlight in real time, and clicking a timestamped line seeks playback. For plain text the component uses the zero-based line number as seconds for both highlighting and seeking.

```html
<fb-lyrics-panel></fb-lyrics-panel>
```

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `source` | string | `'any'` | `embedded`, `file` or `any`. Other values use `any`. |
| `scroll` | string | `'smooth'` | Uses smooth scrolling for the exact value `smooth`; otherwise uses automatic scrolling |
| `has-lyrics` | boolean | — | Read-only reflection of whether lyrics were rendered |
| `current-line` | string | — | Read-only zero-based active-line index, or `-1` |

**CSS Parts:** `container`, `line`

Each `line` part receives one of the `past`, `current`, or `future` CSS classes.

**Events:**

```js
/** @type {import('foo-webview-sdk/components').FbLyricsPanel | null} */
const el = document.querySelector('fb-lyrics-panel');
if (!el) throw new Error('Missing <fb-lyrics-panel>.');

el.addEventListener('fb-lyrics-loaded', e => {
  console.log('Lyrics loaded:', e.detail.lineCount, 'synced:', e.detail.synced);
});
el.addEventListener('fb-lyrics-seek', e => {
  console.log('Lyrics seek:', e.detail.time);
});
el.addEventListener('fb-lyrics-line-change', e => {
  console.log('Current line:', e.detail.index, e.detail.text, e.detail.time);
});
```

## `<fb-spectrum-visualizer>` {#fb-spectrum-visualizer}

Real-time spectrum visualization component with device-pixel-ratio scaling and `ResizeObserver` support. In `mode="raw"`, the element emits band data via custom events instead of rendering to canvas. Each instance maintains an independent host subscription and renders its own frames, allowing multiple visualizers with different band counts on a single page.

```html
<fb-spectrum-visualizer bands="64" fps="30" mode="bars"></fb-spectrum-visualizer>
```

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `bands` | string | `'64'` | Requested band count |
| `fps` | string | `'30'` | Host spectrum-stream rate |
| `mode` | `'raw' \| 'bars' \| 'wave'` | `'bars'` | Rendering mode |
| `fft-size` | string | automatic | Omitted values and values below 256 use `max(256, bands × 2)`. The result is rounded up to a power of two and capped at 65536 |
| `dpr` | string | `devicePixelRatio` | Pixel-ratio override; lower values such as `dpr="1"` reduce canvas cost |
| `fall-speed` | string | `'0.28'` | Fall interpolation coefficient strictly between 0 and 1 (observed) |
| `rise-speed` | string | `'0.65'` | Rise interpolation coefficient strictly between 0 and 1 (observed) |

**CSS Parts:** `canvas`

**JavaScript API:**

```js
/** @type {import('foo-webview-sdk/components').FbSpectrumVisualizer | null} */
const el = document.querySelector('fb-spectrum-visualizer');
if (!el) throw new Error('Missing <fb-spectrum-visualizer>.');

const ctx = el.getContext(); // CanvasRenderingContext2D or null
```

**Events:**

The component reads `mode` when it connects. Set `mode="raw"` before inserting it to receive spectrum data.

```js
/** @type {import('foo-webview-sdk/components').FbSpectrumVisualizer} */
const el = document.createElement('fb-spectrum-visualizer');
el.setAttribute('mode', 'raw');

el.addEventListener('fb-spectrum-data', e => {
  console.log('Spectrum data:', e.detail.bands); // Float32Array
});
document.body.append(el);
```

## `<fb-waveform>` {#fb-waveform}

Full-track waveform overview component. Clicking the canvas seeks playback, and an interactive cursor tracks playback progress.

When the playing track changes or the element disconnects while decoding is in progress, the component cancels the host request to free decoder worker slots. Window listeners for `audio:fullWaveformFailed` receive cancellation events with `code: "CANCELLED"`.

```html
<fb-waveform resolution="200"></fb-waveform>
```

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `src` | string | current track | A nonempty path at connection disables track following, cursor updates and click-to-seek |
| `resolution` | string | `'200'` | Requested waveform sample count |
| `mode` | `'peak' \| 'rms'` | `'rms'` | Host-side sampling method |
| `cue-index` | string | — | Optional CUE sheet subsong index |
| `normalize` | `'adaptive' \| 'gamma' \| 'histogram'` | `'adaptive'` | Visual normalization mode (observed) |
| `gamma` | string | `'1.5'` | Gamma exponent in the range $(0, 2]$; observed and used by `normalize="gamma"` |
| `status` | `'pending' \| 'ready' \| 'failed'` | — | Read-only generation state |
| `progress` | string | — | Read-only cursor ratio from 0 to 1 |
| `error` | string | — | On rejection, the `error` text or `Unknown error`. A resolved failure sets only `status`. |

**CSS Parts:** `canvas`, `cursor`

**Events:**

```js
/** @type {import('foo-webview-sdk/components').FbWaveform | null} */
const el = document.querySelector('fb-waveform');
if (!el) throw new Error('Missing <fb-waveform>.');

el.addEventListener('fb-seek', e => {
  console.log('Waveform seek:', e.detail.position, e.detail.progress);
});
```
