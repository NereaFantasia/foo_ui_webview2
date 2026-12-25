# Taskbar API

Provides Windows taskbar integration, including thumbnail toolbars, progress display, overlay badges, and flashing.

## taskbar

### taskbar.flash

<!-- api-schema:begin taskbar.flash -->
Flash the taskbar button to draw attention. Without a standalone main window the call fails with `PANEL_MODE_UNSUPPORTED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `count` | `integer` | No | Number of flashes. At least `0`. Default: `3`. |
| `interval` | `integer` | No | Milliseconds between flashes; `0` uses the system cursor blink rate. At least `0`. Default: `0`. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
await fb2k.invoke('taskbar.flash', { count: 3 });
```

### taskbar.setOverlayIcon

<!-- api-schema:begin taskbar.setOverlayIcon -->
Draw a small overlay badge on the taskbar button, or clear it. Without a standalone main window the call fails with `PANEL_MODE_UNSUPPORTED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `icon` | `string \| null` | No | Overlay icon as raw Base64 of an `.ico` file, without a prefix. Empty, `null` or omitted clears the overlay. |
| `description` | `string` | No | Accessibility text for the overlay. Default: `""`. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

Save a valid `playing.ico` file in the foobar2000 profile folder. A binary read returns the Base64 string expected by `icon`.

```js
const file = await fb2k.invoke('file.read', { path: '%profile%\\playing.ico', encoding: 'binary' });
if (file.success === false) throw new Error(file.error);
if (!file.content) throw new Error('playing.ico is empty');

fb2k.on('playback:stateChanged', ({ state }) => {
    if (state === 'playing') {
        fb2k.invoke('taskbar.setOverlayIcon', { icon: file.content, description: 'Playing' });
    } else {
        fb2k.invoke('taskbar.setOverlayIcon', { icon: '' });
    }
});
```

### taskbar.setProgress

<!-- api-schema:begin taskbar.setProgress -->
Set the progress bar drawn on the taskbar button. Once a theme sets it, the plugin stops mirroring playback progress there until the next playback state change. Without a standalone main window the call fails with `PANEL_MODE_UNSUPPORTED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `state` | `"none" \| "indeterminate" \| "normal" \| "error" \| "paused"` | No | Progress bar state. `none` removes the bar. Default: `"none"`. |
| `value` | `number` | No | Fill fraction, meaningful for the `normal`, `error` and `paused` states. Between `0` and `1` inclusive. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
await fb2k.invoke('taskbar.setProgress', { state: 'normal', value: 0.42 });
```

### Taskbar progress states

| State | Visual appearance | Value usage | Description |
| --- | --- | --- | --- |
| `none` | No progress bar | Ignored | Resets and hides the taskbar progress indicator |
| `indeterminate` | Continuous marquee pulsing | Ignored | Indicates an ongoing task of undetermined length |
| `normal` | Green fill | `0.0` - `1.0` | Normal progress representation |
| `error` | Red fill | `0.0` - `1.0` | Error condition encountered |
| `paused` | Yellow fill | `0.0` - `1.0` | Paused playback or temporarily suspended operation |

### taskbar.setThumbnailButtons

<!-- api-schema:begin taskbar.setThumbnailButtons -->
Set the complete list of thumbnail buttons. Call again to replace the list, or use `taskbar.updateButton` to change one button. Without a standalone main window the call fails with `PANEL_MODE_UNSUPPORTED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `buttons` | `ThumbnailButton[]` | Yes | Buttons in display order. A list over the limit fails the whole call. At most 7 items. |
| `buttons[].id` | `string` | Yes | Identifier reported by `taskbar:buttonClicked` and used by `taskbar.updateButton`. Must not be empty. |
| `buttons[].icon` | `string \| null` | No | Button icon as raw Base64 of an `.ico` file, without a prefix. Empty, `null` or omitted uses the foobar2000 main icon. |
| `buttons[].tooltip` | `string` | No | Hover text. Default: `""`. |
| `buttons[].enabled` | `boolean` | No | Whether the button accepts clicks. Default: `true`. |
| `buttons[].visible` | `boolean` | No | Whether the button is shown. Default: `true`. |
| `buttons[].dismissOnClick` | `boolean` | No | Close the thumbnail preview after a click. Default: `false`. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

More than seven entries fails the whole call with `too many thumbnail buttons; Windows allows at most 7`; the list is never truncated. A missing `buttons`, a button without `id`, or an undeclared key is rejected with `INVALID_PARAMS`.

```js
await fb2k.invoke('taskbar.setThumbnailButtons', {
    buttons: [
        { id: 'prev', tooltip: 'Previous' },
        { id: 'pp', tooltip: 'Play / Pause' },
        { id: 'next', tooltip: 'Next' },
    ],
});
```

### taskbar.updateButton

<!-- api-schema:begin taskbar.updateButton -->
Update one thumbnail button by ID. To add or remove buttons, use `taskbar.setThumbnailButtons`. Without a standalone main window the call fails with `PANEL_MODE_UNSUPPORTED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Id of the button, as passed to `taskbar.setThumbnailButtons`. Must not be empty. |
| `icon` | `string \| null` | No | New icon as raw Base64 of an `.ico` file, without a prefix. Empty, `null` or omitted keeps the current icon. |
| `tooltip` | `string` | No | New hover text. Empty or omitted keeps the current text. Default: `""`. |
| `enabled` | `boolean` | No | Whether the button accepts clicks. Omitted keeps the current state. |
| `visible` | `boolean` | No | Whether the button is shown. Omitted keeps the current state. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

An empty or missing `id` is rejected with `INVALID_PARAMS`.

```js
await fb2k.invoke('taskbar.updateButton', { id: 'pp', tooltip: 'Pause' });
```

## Events

| Event | Payload | Description |
| --- | --- | --- |
| `taskbar:buttonClicked` | `{ id: string }` | Emitted when a thumbnail toolbar custom button is clicked |

## Runtime lifecycle, menu data, and events

`taskbar.setProgress` accepts `none`, `indeterminate`, `normal`, `error`, or
`paused`; any other `state`, or a `value` outside 0–1, is rejected with
`INVALID_PARAMS`. Thumbnail button activation broadcasts `taskbar:buttonClicked`
with `{ id }`.

The parts shared with `tray` (the standalone-window requirement, the thumbnail button limit, the `.ico` format of top-level `icon` fields, and an event-listener example) are in [Runtime lifecycle, menu data, and events](./tray.md#runtime-lifecycle-menu-data-and-events) on the Tray page.

## Contract supplements

<!-- phase3-supplement:taskbar.setProgress -->
### Contract supplement: `taskbar.setProgress`

| Parameter | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `state` | `string` | No | `none` | One of `none`, `indeterminate`, `normal`, `error`, `paused`; any other value is rejected with `INVALID_PARAMS`. |
| `value` | `number` | No | — | Fill fraction between 0 and 1 inclusive; other values are rejected with `INVALID_PARAMS`. |

#### Return value

Only the envelope: `{ success: true }` when the taskbar accepted the change. Even with valid parameters the call fails with `code: 'OPERATION_FAILED'` while the taskbar has not initialized its COM integration, and with `code: 'PANEL_MODE_UNSUPPORTED'` when called from a panel.

```js
// indeterminate ignores value
await fb2k.invoke('taskbar.setProgress', { state: 'indeterminate' });
```
