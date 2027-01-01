# G. Rating and Audio Settings

[Register the components](./index.md) before running these examples. Each script runs independently after its HTML and selects the first matching element on the page.

## `<fb-rating>` {#fb-rating}

Interactive star rating component. Activating the currently selected star clears the rating to 0.

```html
<fb-rating max="5"></fb-rating>
```

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `max` | string | `'5'` | Number of stars displayed (observed). The host accepts ratings from 0 to 5, so clicking a higher star has no effect. |
| `readonly` | boolean | false | Disables click, keyboard, and hover-preview interactions when present (observed) |
| `value` | string | — | Read-only reflection of the current rating |

**CSS Parts:** `stars`, `star`

Each `star` part exposes `data-value` and `aria-checked`. Filled or previewed stars also receive `data-filled`.

**Events:**

```js
/** @type {import('foo-webview-sdk/components').FbRating | null} */
const el = document.querySelector('fb-rating');
if (!el) throw new Error('Missing <fb-rating>.');

el.addEventListener('fb-rating-change', e => {
  console.log('Rating:', e.detail.value, 'path:', e.detail.path);
});
```

## `<fb-output-selector>` {#fb-output-selector}

Audio output device dropdown selector component.

```html
<fb-output-selector></fb-output-selector>
```

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `device-name` | string | — | Selected device name (read-only). `fb-output-change` fires before the host confirms the change. |

**CSS Parts:** `select`

**Events:**

```js
/** @type {import('foo-webview-sdk/components').FbOutputSelector | null} */
const el = document.querySelector('fb-output-selector');
if (!el) throw new Error('Missing <fb-output-selector>.');

el.addEventListener('fb-output-change', e => {
  console.log('Output device:', e.detail.index, e.detail.name);
  console.log('outputId:', e.detail.outputId, 'deviceId:', e.detail.deviceId);
});
```

## `<fb-dsp-preset-selector>` {#fb-dsp-preset-selector}

DSP preset dropdown selector component.

```html
<fb-dsp-preset-selector></fb-dsp-preset-selector>
```

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `preset-name` | string | — | Selected preset name (read-only). `fb-dsp-change` fires before the host confirms the change. |

**CSS Parts:** `select`

**Events:**

```js
/** @type {import('foo-webview-sdk/components').FbDspPresetSelector | null} */
const el = document.querySelector('fb-dsp-preset-selector');
if (!el) throw new Error('Missing <fb-dsp-preset-selector>.');

el.addEventListener('fb-dsp-change', e => {
  console.log('DSP preset:', e.detail.index, e.detail.name);
});
```

## `<fb-replaygain-selector>` {#fb-replaygain-selector}

ReplayGain mode dropdown selector. `fb-replaygain-change` fires before the host confirms the change.

```html
<fb-replaygain-selector></fb-replaygain-selector>
```

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `mode` | string | — | Read-only reflection: `none`, `track`, `album`, or `auto` |

**CSS Parts:** `select`

**Events:**

```js
/** @type {import('foo-webview-sdk/components').FbReplaygainSelector | null} */
const el = document.querySelector('fb-replaygain-selector');
if (!el) throw new Error('Missing <fb-replaygain-selector>.');

el.addEventListener('fb-replaygain-change', e => {
  console.log('ReplayGain mode:', e.detail.mode);
});
```
