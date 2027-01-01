# C. Track Information

[Register the components](./index.md) before running these examples. Each script runs independently after its HTML and selects the first matching element on the page.

## `<fb-track-text>` {#fb-track-text}

General-purpose track text display. It replaces the legacy `fb-title`, `fb-artist`, and `fb-album` elements; use a built-in field or a Title Formatting expression.

```html
<fb-track-text field="title"></fb-track-text>
```

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `field` | string | `'title'` | Field to display (observed) |
| `tf` | string | — | Title Formatting expression; takes precedence over `field` (observed) |
| `placeholder` | string | — | Text shown when a read returns no value or fails (observed). Stopping alone does not refresh the text. |

**CSS Parts:** `text`

## `<fb-cover-art>` {#fb-cover-art}

Cover-art display. With `use-fb2k`, the component calls `getFb2kUrl()` first but accepts only `data:` URLs. For a `fb2k://` URL it still calls `artwork.getCurrent()`. Missing artwork or a rejected request shows the placeholder. Only an image load error fires `fb-cover-error`.

```html
<fb-cover-art use-fb2k>
  <span slot="placeholder">🎵</span>
</fb-cover-art>
```

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `type` | string | `'front'` | Artwork type: `front`, `back`, `disc`, `icon`, or `artist` (observed) |
| `use-fb2k` | boolean | false | Tries the SDK URL-helper lookup before the standard artwork request (observed) |
| `loaded` | boolean | — | Read-only reflection of successful image loading |
| `src` | string | — | Read-only reflection of the current non-data image source |

**CSS Parts:** `container`, `image`  
**Slots:** `placeholder`

**Events:**

```js
/** @type {import('foo-webview-sdk/components').FbCoverArt | null} */
const el = document.querySelector('fb-cover-art');
if (!el) throw new Error('Missing <fb-cover-art>.');

el.addEventListener('fb-cover-load', e => { /* artwork loaded */ });
el.addEventListener('fb-cover-error', e => { /* artwork failed to load */ });
```

## `<fb-time-current>` {#fb-time-current}

Current playback time, formatted as `m:ss` or `h:mm:ss`.

```html
<fb-time-current></fb-time-current>
```

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `seconds` | string | — | Read-only current position in whole seconds |

**CSS Parts:** `text`

## `<fb-time-total>` {#fb-time-total}

Total track duration.

```html
<fb-time-total></fb-time-total>
```

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `seconds` | string | — | Read-only total duration in whole seconds |

**CSS Parts:** `text`

## `<fb-time-remaining>` {#fb-time-remaining}

Remaining playback time, shown with a `-` prefix. The three time components retain their last values on stop.

```html
<fb-time-remaining></fb-time-remaining>
```

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `seconds` | string | — | Read-only remaining time in whole seconds |

**CSS Parts:** `text`

## `<fb-tech-info>` {#fb-tech-info}

Technical track information. With `field="all"`, the output is formatted like `FLAC | 1411 kbps | 44.1 kHz | Stereo`.

```html
<fb-tech-info field="all"></fb-tech-info>
```

| Attribute | Type | Default | Description |
| --- | --- | --- | --- |
| `field` | string | `'all'` | Display field: `all`, `codec`, `bitrate`, `samplerate`, or `channels` (observed) |

**CSS Parts:** `text`
