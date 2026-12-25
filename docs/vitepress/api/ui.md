# UI API

The `ui` namespace provides methods for displaying native popup menus, balloon notifications, context menus, and theme toast events.

## ui

### ui.getModules

<!-- api-schema:begin ui.getModules -->
Experimental API; it may change in future releases.

List the registered user interface modules, such as the Default User Interface, Columns UI and this plugin.

This method takes no parameters.

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `modules` | `UiModule[]` | Registered modules, in the order foobar2000 lists them. |
| `modules[].guid` | `string` | Module GUID in braces, the value `setModule` takes. |
| `modules[].name` | `string` | Name the module reports. |
| `modules[].current` | `boolean` | Whether foobar2000 loads this module at startup. Every entry is `false` when the host cannot read foobar2000's module setting. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
const result = await fb2k.invoke('ui.getModules');
if (result.success === false) throw new Error(result.error);
const current = result.modules.find((m) => m.current);
```

### ui.hideNotification

<!-- api-schema:begin ui.hideNotification -->
Hide the balloon shown by `showNotification`; nothing to do when none was shown.

This method takes no parameters.

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
const result = await fb2k.invoke('ui.hideNotification');
```

### ui.setModule

<!-- api-schema:begin ui.setModule -->
Experimental API; it may change in future releases.

Make `guid` the user interface module that foobar2000 loads at startup, then restart foobar2000; the response is sent before the restart. Selecting the module that is already selected changes nothing and returns `restarting: false`. Fails without changing anything with `INVALID_PARAMS` for a malformed GUID, `NOT_FOUND` when no registered module has it, and `NOT_SUPPORTED` when the host cannot read foobar2000's module setting. Fails with `OPERATION_FAILED` when foobar2000 does not run the restart; the module then loads at the next start.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `guid` | `string` | Yes | GUID of a registered module, as listed by `getModules`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `restarting` | `boolean` | `false` when the module was already selected and nothing changed. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

The restart closes the page. To switch back to this plugin, use View > WebView2 UI > User interface module, which other user interface modules also show in their menu bar, or the foobar2000 preferences.

```js
// Default User Interface
await fb2k.invoke('ui.setModule', { guid: '{6EBCE8DE-A55C-4E09-9EFE-A8B6A66D69FD}' });
```

### ui.showContextMenu

<!-- api-schema:begin ui.showContextMenu -->
Open the main window's context menu. The menu opens at the pointer if either coordinate is missing, nonpositive or more than 50 physical pixels from the pointer on that axis.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `x` | `integer` | No | Horizontal screen coordinate in physical pixels. Default: `-1`. |
| `y` | `integer` | No | Vertical screen coordinate in physical pixels. Default: `-1`. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

A right-click that the page does not handle opens this menu as well: a script the host adds to every page listens for `contextmenu` on `document` and calls this method unless the event was canceled with `preventDefault()`. To keep the menu out of an area, call `preventDefault()` on an element in that area or in the capture phase. Bubble-phase listeners on `document` and `window` run after the host's script and have no effect.

```js
// No native menu when right-clicking the playlist area
document.getElementById('playlist')?.addEventListener('contextmenu', (e) => e.preventDefault());

// No native menu anywhere on the page; the page's own contextmenu handlers still run
document.addEventListener('contextmenu', (e) => e.preventDefault(), { capture: true });
```

```js
// Omit x and y to open at the current cursor position
await fb2k.invoke('ui.showContextMenu');
```

::: tip Automatic Coordinate Correction
When supplied coordinates deviate by more than 50 pixels from the physical cursor position, the host automatically snaps to the current system cursor position, ensuring accurate positioning across multi-monitor setups and high-DPI scaling.
:::

### ui.showCustomMenu

<!-- api-schema:begin ui.showCustomMenu -->
Show a native popup menu at the system cursor position and wait for the choice. The chosen row is reported as `selectedId` and also announced to the calling window as `ui:menuItemClicked` with `{ id, label }`; dismissing the menu reports `selectedId: null`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `items` | `UiMenuItem[]` | Yes | The rows. |
| `items[].id` | `string` | No | Identifier reported as `selectedId` and in `ui:menuItemClicked`. |
| `items[].label` | `string` | No | Display text. |
| `items[].type` | `string` | No | `separator` draws a separator; any other value is an ordinary row. Default: `"item"`. |
| `items[].enabled` | `boolean` | No | Whether the row can be picked. Default: `true`. |
| `items[].checked` | `boolean` | No | Whether the row shows a checkmark. Default: `false`. |
| `items[].shortcut` | `string` | No | Shortcut hint drawn right-aligned after the label. |
| `items[].submenu` | `UiMenuItem[]` | No | Child rows; a row with this key opens a submenu instead of being picked. |
| `x` | `integer` | No | Accepted for compatibility; the menu opens at the system cursor. Default: `0`. |
| `y` | `integer` | No | Accepted for compatibility; the menu opens at the system cursor. Default: `0`. |
| `w` | `integer` | No | With `h`, the size of a rectangle below the cursor the menu must not cover; the menu then opens below it. Default: `0`. |
| `h` | `integer` | No | See `w`. Default: `0`. |
| `suppressDefault` | `boolean` | No | Accepted for compatibility; has no effect. Default: `false`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `selectedId` | `string \| null` | Id of the chosen row; `null` when the menu was dismissed. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

Use `selectedId` for the choice from this menu. If you also need the label, subscribe to `ui:menuItemClicked` before opening the menu.

```js
const off = fb2k.on('ui:menuItemClicked', ({ id, label }) => {
    console.log(id, label);
});
const res = await fb2k.invoke('ui.showCustomMenu', {
    items: [
        { id: 'play', label: 'Play' },
        { type: 'separator' },
        { id: 'remove', label: 'Remove', enabled: false },
    ],
}).finally(off);
if (res.success === false) throw new Error(res.error);
const { selectedId } = res;
if (selectedId === 'play') await fb2k.invoke('playback.play');
```

### ui.showNotification

<!-- api-schema:begin ui.showNotification -->
Show a Windows balloon notification from the plugin's notification icon, creating the icon on first use. At least one of `title` and `body` must be given.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `title` | `string` | No | Notification title. Default: `""`. |
| `body` | `string` | No | Notification body. Default: `""`. |
| `silent` | `boolean` | No | `true` shows it without the notification sound. Default: `false`. |
| `timeout` | `integer` | No | Display time in milliseconds, as a hint to the shell. Default: `5000`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `id` | `integer` | Sequence number of the notification, from `1`. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
await fb2k.invoke('ui.showNotification', {
    title: 'Now Playing',
    body: 'Daft Punk - Digital Love',
});
```

### ui.showToast

<!-- api-schema:begin ui.showToast -->
Ask the calling window's page to show a toast: nothing is painted natively, the payload is delivered to that window as `ui:toast` with `{ message, duration, type, position }`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `message` | `string` | Yes | Toast text. Must not be empty. |
| `duration` | `integer` | No | Display time in milliseconds. Default: `3000`. |
| `type` | `"info" \| "success" \| "warning" \| "error"` | No | Toast kind, passed through to the page. Default: `"info"`. |
| `position` | `string` | No | Screen corner, passed through to the page. Default: `"bottom-right"`. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
fb2k.on('ui:toast', ({ message, type, position, duration }) => {
    const toast = document.createElement('output');
    toast.textContent = message;
    toast.dataset.type = type;
    toast.dataset.position = position;
    document.body.append(toast);
    setTimeout(() => toast.remove(), duration);
});

await fb2k.invoke('ui.showToast', { message: 'Playlist saved', type: 'success' });
```

::: tip Frontend Rendering Model
`ui.showToast` does not draw UI natively in C++. Instead, it dispatches a `ui:toast` event directed to the calling window; the frontend listens for this event and renders the toast using the active theme's UI component for consistent visuals.
:::

## Interaction delivery and limitations

`ui.showCustomMenu` uses the current cursor position for native placement and routes `ui:menuItemClicked` to the calling window. A dismissed menu returns a successful result with `selectedId: null`. `ui.showToast` paints no native UI: it dispatches `ui:toast` to the caller so that the active theme controls presentation.
