# Tray API

Provides Windows system tray integration, including icon management, context menus, balloon notifications, and minimize/close-to-tray behaviors.

## tray

### tray.appendMenuItems

<!-- api-schema:begin tray.appendMenuItems -->
Append items to one menu zone using the validation rules of `setContextMenu`. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `items` | `TrayMenuItem[]` | Yes | Rows to append. |
| `items[].id` | `string` | No | Identifier reported by `tray:menuItemClicked`; omit for separators. The exact ids `_sys_show` and `_sys_exit` are the native show-main-window and exit rows, which keep the caller's label and skip the matching built-in injection. |
| `items[].label` | `string` | No | Display text. |
| `items[].shortcut` | `string` | No | Shortcut hint to the right of the label on a normal WebView menu row, including checkable rows and submenu parents. The text does not register a key binding. Native tray menus, separators and rich controls ignore it. |
| `items[].type` | `"normal" \| "separator" \| "checkbox" \| "submenu" \| "nowplaying" \| "rating" \| "slider" \| "segmented"` | No | Row kind. `checkbox` is an older spelling of a checkable `normal` row; a checkmark is otherwise driven by `checked`. Default: `"normal"`. |
| `items[].enabled` | `boolean` | No | Whether the row can be clicked. Default: `true`. |
| `items[].visible` | `boolean` | No | Whether the row is shown. Default: `true`. |
| `items[].checked` | `boolean` | No | Checkmark state. Giving the key, `false` included, makes the row checkable: the `webview` backend maps it to `menuitemcheckbox` and `getMenuItems` reports the key back. Omitted, the row is not checkable. |
| `items[].keepOpen` | `boolean` | No | Keep the WebView tray menu and its open submenus visible after each activation. The action still runs each time. Defaults to `false`. Only valid on a `normal` leaf, including one with `checked`. Any other placement fails the call with `INVALID_PARAMS`. Native menus ignore this field. |
| `items[].icon` | `string` | No | Reserved; neither backend draws it. Use `iconSvg` for a row icon. |
| `items[].iconSvg` | `TrayIconSvg` | No | Icon drawn before the label by the `webview` backend. When any row of a menu level has a renderable icon, every `normal` and `submenu` row of that level reserves the icon column. |
| `items[].iconSvg.viewBox` | `string` | Yes | The SVG `viewBox` attribute. |
| `items[].iconSvg.content` | `string` | Yes | The SVG inner markup. |
| `items[].cover` | `string` | No | Cover for a `nowplaying` row in a WebView menu. Accepts an image data URL, an HTTP or HTTPS URL, or a Base64-encoded JPEG. Leave empty with `config.autoNowPlaying` enabled to use the current track's front cover from the in-memory cache. A placeholder appears while loading or if no cover is available. |
| `items[].title` | `string` | No | First line of a `nowplaying` row. Leave empty with `config.autoNowPlaying` enabled to show the current track title. Falls back to `label` when no title is available. |
| `items[].subtitle` | `string` | No | Second line of a `nowplaying` row. Leave empty with `config.autoNowPlaying` enabled to show the current artist when available. |
| `items[].value` | `integer` | No | Current value: stars `0` to `max` for `rating`, a value within `min` to `max` for `slider` (clamped), the selected index for `segmented`. Reported back only for those kinds. |
| `items[].min` | `integer` | No | `slider` range minimum; swapped with `max` when larger. |
| `items[].max` | `integer` | No | `slider` range maximum, or the number of `rating` stars: `1` to `10`, `5` when omitted. A star count outside that range fails the whole call. |
| `items[].step` | `integer` | No | `slider` step for the mouse wheel and the arrow keys; a twentieth of the range when omitted, and the whole range when larger. The native backend offers the stops `min`, `min + step`, … up to `max` when there are at most 21 of them, and five stops otherwise. Giving it on another kind fails the whole call. At least `1`. |
| `items[].orientation` | `"horizontal" \| "vertical"` | No | `slider` axis (`webview` only); horizontal when omitted. Vertical puts `min` at the bottom. |
| `items[].segments` | `TraySegment[]` | No | `segmented` options, one row of mutually exclusive choices; `value` is the selected index. Picking one reports `{ id, value }` and keeps the menu open. |
| `items[].segments[].label` | `string` | No | Text of the segment, shown when it has no icon. |
| `items[].segments[].iconSvg` | `TrayIconSvg` | No | Icon of the segment, preferred over the label. |
| `items[].segments[].iconSvg.viewBox` | `string` | Yes | The SVG `viewBox` attribute. |
| `items[].segments[].iconSvg.content` | `string` | Yes | The SVG inner markup. |
| `items[].segments[].enabled` | `boolean` | No | `false` greys the segment out so it cannot be picked. Default: `true`. |
| `items[].submenu` | `TrayMenuItem[]` | No | Child rows of a `submenu` row. |
| `items[].playbackAction` | `"play-pause" \| "previous" \| "next" \| "stop" \| "toggle-mute" \| "volume-up" \| "volume-down"` | No | A playback command the plugin runs natively when the row is picked, so it keeps working while the page is suspended. Such a row does not fire `tray:menuItemClicked`. Allowed on a `normal` leaf only, and not together with `playbackOrder`; any other placement fails the whole call. |
| `items[].playbackOrder` | `"default" \| "repeat-playlist" \| "repeat-track" \| "random" \| "shuffle-tracks" \| "shuffle-albums" \| "shuffle-folders"` | No | Select this playback order natively without firing `tray:menuItemClicked`. The active order overrides `checked` when the menu opens. WebView menus keep the check marks in sync while open. A third-party order leaves all built-in orders unchecked. Only valid on a `normal` leaf. Any other placement fails the whole call. |
| `items[].hostState` | `"playback" \| "mute" \| "playbackOrder"` | No | Choose the state that determines the row's appearance in `states`. The host reads it when the menu opens and updates WebView menus while open, even when the main page is suspended. Allowed on `normal`, `checkbox` and `submenu` rows. |
| `items[].states` | `Record<string, TrayStateLook>` | No | Appearance per state of `hostState`: `playing`, `paused` and `stopped` for `playback`; `muted` and `unmuted` for `mute`; the order names of `playbackOrder` for `playbackOrder`. A state without an entry, or a third-party playback order, keeps the row's own `label` and `iconSvg`. The `webview` backend also writes the current state name to the row's `data-state` attribute and removes it for third-party orders. A key outside the state set, or `states` without `hostState`, fails the whole call. |
| `items[].bind` | `"volume"` | No | Bind a `slider` to playback volume. The host fills `value` when the menu opens and keeps WebView sliders in sync except during a drag. Releasing the slider applies its final position. Adjustments set the volume directly without firing `tray:menuItemClicked`. Omit `min` and `max` or set them to `0` and `100`. The slider is disabled while the output device controls the volume or `enabled` is `false`. |
| `items[].volumeScale` | `"linear" \| "db" \| "perceptual"` | No | How a bound volume slider maps its position `p` (0 to 100) to decibels; position `0` is always muted (−100 dB). `linear` (the default): 20·log10(p / 100), the scale of `playback.setVolume`. `db`: p − 100. `perceptual`: 50·log10(0.0099·p + 0.01). Giving it without `bind` fails the whole call. |
| `position` | `"top" \| "playback" \| "bottom"` | No | Zone to append to. Default: `"top"`. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
await fb2k.invoke('tray.appendMenuItems', {
    items: [
        { id: 'rescan', label: 'Rescan library' },
        { type: 'separator' },
    ],
    position: 'bottom',
});
```

### tray.clearMenuItems

<!-- api-schema:begin tray.clearMenuItems -->
Clear custom items from one menu zone. Omit `position` to clear all three zones. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `position` | `"top" \| "playback" \| "bottom"` | No | Zone to clear; every zone when omitted. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
// clear one zone
await fb2k.invoke('tray.clearMenuItems', { position: 'top' });

// clear all zones
await fb2k.invoke('tray.clearMenuItems');
```

### tray.create

<!-- api-schema:begin tray.create -->
Create the tray icon to receive input or display notifications. Repeated calls preserve the actions configured with `setClickAction`. Without a standalone main window the call fails with `PANEL_MODE_UNSUPPORTED`. The call also fails if the shell refuses to register the icon.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `icon` | `string` | No | Icon to show. |
| `tooltip` | `string` | No | Hover text. Default: `"foobar2000"`. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
await fb2k.invoke('tray.create', { tooltip: 'foobar2000' });
```

Call `tray.create` during frontend initialization to register the icon before receiving clicks or displaying notifications. `setClickAction` can be configured before creation. Without an icon, `setIcon`, `setTooltip` and `showBalloon` fail, and `tray.isVisible` returns `false`.

### tray.destroy

<!-- api-schema:begin tray.destroy -->
Remove the icon, cancel pending clicks and reset every gesture to its default action. If the main window is hidden in the tray, the host restores it. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.

This method takes no parameters.

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
const result = await fb2k.invoke('tray.destroy');
```

### tray.getMenuItems

<!-- api-schema:begin tray.getMenuItems -->
List stored custom items in `top`, `playback`, `bottom` order as a single array. The list excludes items added at runtime by `showPlaybackControls` and `showSystemItems`. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.

This method takes no parameters.

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `items` | `TrayMenuItem[]` | The stored user rows. |
| `items[].id` | `string` | Identifier reported by `tray:menuItemClicked`; omit for separators. The exact ids `_sys_show` and `_sys_exit` are the native show-main-window and exit rows, which keep the caller's label and skip the matching built-in injection. |
| `items[].label` | `string` | Display text. |
| `items[].shortcut` | `string` | Shortcut hint to the right of the label on a normal WebView menu row, including checkable rows and submenu parents. The text does not register a key binding. Native tray menus, separators and rich controls ignore it. |
| `items[].type` | `"normal" \| "separator" \| "checkbox" \| "submenu" \| "nowplaying" \| "rating" \| "slider" \| "segmented"` | Row kind. `checkbox` is an older spelling of a checkable `normal` row; a checkmark is otherwise driven by `checked`. |
| `items[].enabled` | `boolean` | Whether the row can be clicked. |
| `items[].visible` | `boolean` | Whether the row is shown. |
| `items[].checked` | `boolean` | Checkmark state. Giving the key, `false` included, makes the row checkable: the `webview` backend maps it to `menuitemcheckbox` and `getMenuItems` reports the key back. Omitted, the row is not checkable. |
| `items[].keepOpen` | `boolean` | Keep the WebView tray menu and its open submenus visible after each activation. The action still runs each time. Defaults to `false`. Only valid on a `normal` leaf, including one with `checked`. Any other placement fails the call with `INVALID_PARAMS`. Native menus ignore this field. |
| `items[].icon` | `string` | Reserved; neither backend draws it. Use `iconSvg` for a row icon. |
| `items[].iconSvg` | `TrayIconSvg` | Icon drawn before the label by the `webview` backend. When any row of a menu level has a renderable icon, every `normal` and `submenu` row of that level reserves the icon column. |
| `items[].iconSvg.viewBox` | `string` | The SVG `viewBox` attribute. |
| `items[].iconSvg.content` | `string` | The SVG inner markup. |
| `items[].cover` | `string` | Cover for a `nowplaying` row in a WebView menu. Accepts an image data URL, an HTTP or HTTPS URL, or a Base64-encoded JPEG. Leave empty with `config.autoNowPlaying` enabled to use the current track's front cover from the in-memory cache. A placeholder appears while loading or if no cover is available. |
| `items[].title` | `string` | First line of a `nowplaying` row. Leave empty with `config.autoNowPlaying` enabled to show the current track title. Falls back to `label` when no title is available. |
| `items[].subtitle` | `string` | Second line of a `nowplaying` row. Leave empty with `config.autoNowPlaying` enabled to show the current artist when available. |
| `items[].value` | `integer` | Current value: stars `0` to `max` for `rating`, a value within `min` to `max` for `slider` (clamped), the selected index for `segmented`. Reported back only for those kinds. |
| `items[].min` | `integer` | `slider` range minimum; swapped with `max` when larger. |
| `items[].max` | `integer` | `slider` range maximum, or the number of `rating` stars: `1` to `10`, `5` when omitted. A star count outside that range fails the whole call. |
| `items[].step` | `integer` | `slider` step for the mouse wheel and the arrow keys; a twentieth of the range when omitted, and the whole range when larger. The native backend offers the stops `min`, `min + step`, … up to `max` when there are at most 21 of them, and five stops otherwise. Giving it on another kind fails the whole call. |
| `items[].orientation` | `"horizontal" \| "vertical"` | `slider` axis (`webview` only); horizontal when omitted. Vertical puts `min` at the bottom. |
| `items[].segments` | `TraySegment[]` | `segmented` options, one row of mutually exclusive choices; `value` is the selected index. Picking one reports `{ id, value }` and keeps the menu open. |
| `items[].segments[].label` | `string` | Text of the segment, shown when it has no icon. |
| `items[].segments[].iconSvg` | `TrayIconSvg` | Icon of the segment, preferred over the label. |
| `items[].segments[].iconSvg.viewBox` | `string` | The SVG `viewBox` attribute. |
| `items[].segments[].iconSvg.content` | `string` | The SVG inner markup. |
| `items[].segments[].enabled` | `boolean` | `false` greys the segment out so it cannot be picked. |
| `items[].submenu` | `TrayMenuItem[]` | Child rows of a `submenu` row. |
| `items[].playbackAction` | `"play-pause" \| "previous" \| "next" \| "stop" \| "toggle-mute" \| "volume-up" \| "volume-down"` | A playback command the plugin runs natively when the row is picked, so it keeps working while the page is suspended. Such a row does not fire `tray:menuItemClicked`. Allowed on a `normal` leaf only, and not together with `playbackOrder`; any other placement fails the whole call. |
| `items[].playbackOrder` | `"default" \| "repeat-playlist" \| "repeat-track" \| "random" \| "shuffle-tracks" \| "shuffle-albums" \| "shuffle-folders"` | Select this playback order natively without firing `tray:menuItemClicked`. The active order overrides `checked` when the menu opens. WebView menus keep the check marks in sync while open. A third-party order leaves all built-in orders unchecked. Only valid on a `normal` leaf. Any other placement fails the whole call. |
| `items[].hostState` | `"playback" \| "mute" \| "playbackOrder"` | Choose the state that determines the row's appearance in `states`. The host reads it when the menu opens and updates WebView menus while open, even when the main page is suspended. Allowed on `normal`, `checkbox` and `submenu` rows. |
| `items[].states` | `Record<string, TrayStateLook>` | Appearance per state of `hostState`: `playing`, `paused` and `stopped` for `playback`; `muted` and `unmuted` for `mute`; the order names of `playbackOrder` for `playbackOrder`. A state without an entry, or a third-party playback order, keeps the row's own `label` and `iconSvg`. The `webview` backend also writes the current state name to the row's `data-state` attribute and removes it for third-party orders. A key outside the state set, or `states` without `hostState`, fails the whole call. |
| `items[].bind` | `"volume"` | Bind a `slider` to playback volume. The host fills `value` when the menu opens and keeps WebView sliders in sync except during a drag. Releasing the slider applies its final position. Adjustments set the volume directly without firing `tray:menuItemClicked`. Omit `min` and `max` or set them to `0` and `100`. The slider is disabled while the output device controls the volume or `enabled` is `false`. |
| `items[].volumeScale` | `"linear" \| "db" \| "perceptual"` | How a bound volume slider maps its position `p` (0 to 100) to decibels; position `0` is always muted (−100 dB). `linear` (the default): 20·log10(p / 100), the scale of `playback.setVolume`. `db`: p − 100. `perceptual`: 50·log10(0.0099·p + 0.01). Giving it without `bind` fails the whole call. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
const result = await fb2k.invoke('tray.getMenuItems');
```

### tray.isVisible

<!-- api-schema:begin tray.isVisible -->
Check whether the tray icon exists. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.

This method takes no parameters.

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `visible` | `boolean` | Whether the icon exists. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
const result = await fb2k.invoke('tray.isVisible');
```

### tray.removeMenuItems

<!-- api-schema:begin tray.removeMenuItems -->
Remove items with the given IDs from all zones, including submenus. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `ids` | `string[]` | Yes | Ids of the rows to remove. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `removed` | `integer` | Number of rows removed; less than the number of ids when some did not exist. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

`removed` reports how many rows were actually removed, which is not necessarily the number of ids passed.

```js
const res = await fb2k.invoke('tray.removeMenuItems', { ids: ['rescan'] });
if (res.success === false) throw new Error(res.error);
const { removed } = res;
```

### tray.setCloseToTray

<!-- api-schema:begin tray.setCloseToTray -->
Hide the main window in the tray when closed. Without a tray icon the window minimizes to the taskbar. Call this after `tray.create`, which restores the preference setting. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `enabled` | `boolean` | Yes | `true` hides to the tray. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
await fb2k.invoke('tray.setCloseToTray', { enabled: true });
```

### tray.setContextMenu

<!-- api-schema:begin tray.setContextMenu -->
Replace the custom items in one menu zone. `config.customPosition` defaults to `top`. Other zones are unchanged. An invalid item or a resource limit violation prevents the entire update. Selecting a custom item emits `tray:menuItemClicked` unless it declares `playbackAction`, `playbackOrder` or `bind`. These items and the built-in playback and system items run natively without emitting the event. Use `setMenuZones` to replace all zones at once. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `items` | `TrayMenuItem[]` | Yes | The rows of the zone. |
| `items[].id` | `string` | No | Identifier reported by `tray:menuItemClicked`; omit for separators. The exact ids `_sys_show` and `_sys_exit` are the native show-main-window and exit rows, which keep the caller's label and skip the matching built-in injection. |
| `items[].label` | `string` | No | Display text. |
| `items[].shortcut` | `string` | No | Shortcut hint to the right of the label on a normal WebView menu row, including checkable rows and submenu parents. The text does not register a key binding. Native tray menus, separators and rich controls ignore it. |
| `items[].type` | `"normal" \| "separator" \| "checkbox" \| "submenu" \| "nowplaying" \| "rating" \| "slider" \| "segmented"` | No | Row kind. `checkbox` is an older spelling of a checkable `normal` row; a checkmark is otherwise driven by `checked`. Default: `"normal"`. |
| `items[].enabled` | `boolean` | No | Whether the row can be clicked. Default: `true`. |
| `items[].visible` | `boolean` | No | Whether the row is shown. Default: `true`. |
| `items[].checked` | `boolean` | No | Checkmark state. Giving the key, `false` included, makes the row checkable: the `webview` backend maps it to `menuitemcheckbox` and `getMenuItems` reports the key back. Omitted, the row is not checkable. |
| `items[].keepOpen` | `boolean` | No | Keep the WebView tray menu and its open submenus visible after each activation. The action still runs each time. Defaults to `false`. Only valid on a `normal` leaf, including one with `checked`. Any other placement fails the call with `INVALID_PARAMS`. Native menus ignore this field. |
| `items[].icon` | `string` | No | Reserved; neither backend draws it. Use `iconSvg` for a row icon. |
| `items[].iconSvg` | `TrayIconSvg` | No | Icon drawn before the label by the `webview` backend. When any row of a menu level has a renderable icon, every `normal` and `submenu` row of that level reserves the icon column. |
| `items[].iconSvg.viewBox` | `string` | Yes | The SVG `viewBox` attribute. |
| `items[].iconSvg.content` | `string` | Yes | The SVG inner markup. |
| `items[].cover` | `string` | No | Cover for a `nowplaying` row in a WebView menu. Accepts an image data URL, an HTTP or HTTPS URL, or a Base64-encoded JPEG. Leave empty with `config.autoNowPlaying` enabled to use the current track's front cover from the in-memory cache. A placeholder appears while loading or if no cover is available. |
| `items[].title` | `string` | No | First line of a `nowplaying` row. Leave empty with `config.autoNowPlaying` enabled to show the current track title. Falls back to `label` when no title is available. |
| `items[].subtitle` | `string` | No | Second line of a `nowplaying` row. Leave empty with `config.autoNowPlaying` enabled to show the current artist when available. |
| `items[].value` | `integer` | No | Current value: stars `0` to `max` for `rating`, a value within `min` to `max` for `slider` (clamped), the selected index for `segmented`. Reported back only for those kinds. |
| `items[].min` | `integer` | No | `slider` range minimum; swapped with `max` when larger. |
| `items[].max` | `integer` | No | `slider` range maximum, or the number of `rating` stars: `1` to `10`, `5` when omitted. A star count outside that range fails the whole call. |
| `items[].step` | `integer` | No | `slider` step for the mouse wheel and the arrow keys; a twentieth of the range when omitted, and the whole range when larger. The native backend offers the stops `min`, `min + step`, … up to `max` when there are at most 21 of them, and five stops otherwise. Giving it on another kind fails the whole call. At least `1`. |
| `items[].orientation` | `"horizontal" \| "vertical"` | No | `slider` axis (`webview` only); horizontal when omitted. Vertical puts `min` at the bottom. |
| `items[].segments` | `TraySegment[]` | No | `segmented` options, one row of mutually exclusive choices; `value` is the selected index. Picking one reports `{ id, value }` and keeps the menu open. |
| `items[].segments[].label` | `string` | No | Text of the segment, shown when it has no icon. |
| `items[].segments[].iconSvg` | `TrayIconSvg` | No | Icon of the segment, preferred over the label. |
| `items[].segments[].iconSvg.viewBox` | `string` | Yes | The SVG `viewBox` attribute. |
| `items[].segments[].iconSvg.content` | `string` | Yes | The SVG inner markup. |
| `items[].segments[].enabled` | `boolean` | No | `false` greys the segment out so it cannot be picked. Default: `true`. |
| `items[].submenu` | `TrayMenuItem[]` | No | Child rows of a `submenu` row. |
| `items[].playbackAction` | `"play-pause" \| "previous" \| "next" \| "stop" \| "toggle-mute" \| "volume-up" \| "volume-down"` | No | A playback command the plugin runs natively when the row is picked, so it keeps working while the page is suspended. Such a row does not fire `tray:menuItemClicked`. Allowed on a `normal` leaf only, and not together with `playbackOrder`; any other placement fails the whole call. |
| `items[].playbackOrder` | `"default" \| "repeat-playlist" \| "repeat-track" \| "random" \| "shuffle-tracks" \| "shuffle-albums" \| "shuffle-folders"` | No | Select this playback order natively without firing `tray:menuItemClicked`. The active order overrides `checked` when the menu opens. WebView menus keep the check marks in sync while open. A third-party order leaves all built-in orders unchecked. Only valid on a `normal` leaf. Any other placement fails the whole call. |
| `items[].hostState` | `"playback" \| "mute" \| "playbackOrder"` | No | Choose the state that determines the row's appearance in `states`. The host reads it when the menu opens and updates WebView menus while open, even when the main page is suspended. Allowed on `normal`, `checkbox` and `submenu` rows. |
| `items[].states` | `Record<string, TrayStateLook>` | No | Appearance per state of `hostState`: `playing`, `paused` and `stopped` for `playback`; `muted` and `unmuted` for `mute`; the order names of `playbackOrder` for `playbackOrder`. A state without an entry, or a third-party playback order, keeps the row's own `label` and `iconSvg`. The `webview` backend also writes the current state name to the row's `data-state` attribute and removes it for third-party orders. A key outside the state set, or `states` without `hostState`, fails the whole call. |
| `items[].bind` | `"volume"` | No | Bind a `slider` to playback volume. The host fills `value` when the menu opens and keeps WebView sliders in sync except during a drag. Releasing the slider applies its final position. Adjustments set the volume directly without firing `tray:menuItemClicked`. Omit `min` and `max` or set them to `0` and `100`. The slider is disabled while the output device controls the volume or `enabled` is `false`. |
| `items[].volumeScale` | `"linear" \| "db" \| "perceptual"` | No | How a bound volume slider maps its position `p` (0 to 100) to decibels; position `0` is always muted (−100 dB). `linear` (the default): 20·log10(p / 100), the scale of `playback.setVolume`. `db`: p − 100. `perceptual`: 50·log10(0.0099·p + 0.01). Giving it without `bind` fails the whole call. |
| `config` | `TrayMenuConfig` | No | Menu-wide options to change. |
| `config.showPlaybackControls` | `boolean` | No | Inject the built-in previous, play/pause, next and stop rows into the `playback` zone. |
| `config.showSystemItems` | `boolean` | No | Inject the native show-main-window and exit rows into the `bottom` zone; both keep working while the page is suspended. |
| `config.customPosition` | `"top" \| "playback" \| "bottom"` | No | The zone `setContextMenu` writes its rows into. |
| `config.render` | `"native" \| "webview"` | No | Menu backend: the Win32 menu, or the self-drawn WebView2 overlay that renders the rich row kinds and the styling options below. |
| `config.autoNowPlaying` | `boolean` | No | Fill empty `title`, `subtitle` and `cover` fields on `nowplaying` rows from the current track. WebView menus keep these fields in sync while open and clear them when playback stops. Nonempty values stay fixed. Native menus fill only the text when they open. Off by default. |
| `config.nowPlayingCoverSize` | `integer` | No | Longest edge in physical pixels for covers supplied by `autoNowPlaying` in the WebView menu. Initially 64. Omit to keep the current size. Smaller images are never enlarged. Between `1` and `256` inclusive. |
| `config.submenuSide` | `"auto" \| "left" \| "right"` | No | Preferred side for all `webview` submenus. Each submenu opens on the other side if it does not fit. Initially `auto` lets the host choose. Omit to keep the current setting. Native menus ignore this option. |
| `config.css` | `string` | No | Stylesheet injected into the `webview` menu on every opening, on top of the built-in styles; target the menu's stable class names (`.fb-menu`, `.fb-item`, `.fb-sep`, ...). |
| `config.cssReplace` | `boolean` | No | `true` disables the built-in styles so only `css` and the protected structural layer apply (`webview` only). |
| `config.backdrop` | `"acrylic" \| "mica" \| "mica-alt" \| "none"` | No | DWM backdrop of the `webview` menu, the same vocabulary as the windows. It snaps in and out with the window and cannot fade with CSS. |
| `config.backdropDarkMode` | `boolean` | No | Dark tint for the backdrop (`webview` only); `false` follows a light theme. |
| `config.closeAnimationMs` | `integer` | No | Milliseconds the `webview` menu plays its exit transition (`#menu.out`) before hiding on a user close; clamped to `0` to `1000`, `0` hides at once. |
| `config.layoutMode` | `"flat" \| "zones"` | No | DOM layout of the `webview` menu: `flat` keeps rows as direct children of the root, `zones` wraps each non-empty zone in `.fb-zone[data-zone]`. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

`items[].icon` is a reserved compatibility field and is not rendered by either
the native or WebView menu backend. For WebView-rendered item icons, use
`items[].iconSvg`; the native backend is text-only.

With `config.autoNowPlaying` enabled, leave any of `title`, `subtitle` and `cover` empty on a
`type: 'nowplaying'` row to follow the current track. Each nonempty value stays fixed.
The host uses `%title%` (or the filename) and `[%artist%]`. WebView menus update the text
on track changes, tag edits and streaming title changes. When playback stops, the host
clears the automatic fields. An empty title falls back to `label`, and an empty subtitle is hidden.
Native menus fill only the text when they open.

With `render: 'webview'`, the host reads the front cover from memory only. A cached cover
appears when the menu opens. On a track change, a placeholder replaces the previous
cover until the new one loads. If there is no cover, the placeholder remains.

`config.nowPlayingCoverSize` sets the longest edge in physical pixels (integer
1–256, initially 64). Both menu setters keep the current size when you omit it.
For a 76 CSS pixel square at 200% display scaling, use at least 152 pixels.
This setting changes the image resolution. CSS still controls the displayed size.

The host never enlarges the original. Images that fit both the chosen size and
256 KiB retain their original bytes. Larger images are encoded as JPEG, reducing
the dimensions only when necessary. If conversion fails, the original is used.
The final image must fit 256 KiB before Base64 encoding or the cover is omitted.

```js
await fb2k.invoke('tray.setContextMenu', {
    items: [
        { id: 'rescan', label: 'Rescan library' },
        { type: 'separator' },
        { id: 'settings', label: 'Settings', enabled: false },
    ],
    config: { showSystemItems: true },
});
```

### tray.setIcon

<!-- api-schema:begin tray.setIcon -->
Replace the image of an existing tray icon. Create the icon with `tray.create` first. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `icon` | `string` | No | Icon to show. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
// icoBase64: raw Base64-encoded .ico file bytes
await fb2k.invoke('tray.setIcon', { icon: icoBase64 });
```

::: warning Top-Level Icon Format
Top-level `icon` parameters in `taskbar.*` and `tray.create` / `tray.setIcon` are not generic image inputs; they accept only raw Base64-encoded `.ico` file bytes. PNG, JPEG, SVG, Data URLs, and `base64:` wire strings will not parse as expected. On failure, taskbar buttons fall back to default icons, overlays are cleared, and the tray icon falls back to the main foobar2000 icon.
:::

### tray.setMenuItemState

<!-- api-schema:begin tray.setMenuItemState -->
Update `checked` or `enabled` by item ID across all zones and submenus. Setting `checked`, even to `false`, makes the item checkable. Changes appear the next time the menu opens. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Id of the row. Must not be empty. |
| `checked` | `boolean` | No | New checkmark state. |
| `enabled` | `boolean` | No | New enabled state. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `found` | `boolean` | Whether a row with the id existed; `true` on success. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

An empty or missing `id` fails with `id required`, and omitting both `checked` and `enabled` fails with `at least one of checked/enabled required`. `found` reports whether a row with that id existed.

```js
await fb2k.invoke('tray.setMenuItemState', { id: 'settings', enabled: true });
```

### tray.setMenuZones

<!-- api-schema:begin tray.setMenuZones -->
Replace all three menu zones at once. Omitted zones are cleared. Items and `config` follow the rules of `setContextMenu`. If any item is invalid or exceeds a resource limit, the menu and its configuration stay unchanged. Use this call for a complete update to avoid displaying a partial menu or duplicating rows when separate clear and append calls overlap. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `top` | `TrayMenuItem[]` | No | Rows of the `top` zone; omitted clears the zone. |
| `top[].id` | `string` | No | Identifier reported by `tray:menuItemClicked`; omit for separators. The exact ids `_sys_show` and `_sys_exit` are the native show-main-window and exit rows, which keep the caller's label and skip the matching built-in injection. |
| `top[].label` | `string` | No | Display text. |
| `top[].shortcut` | `string` | No | Shortcut hint to the right of the label on a normal WebView menu row, including checkable rows and submenu parents. The text does not register a key binding. Native tray menus, separators and rich controls ignore it. |
| `top[].type` | `"normal" \| "separator" \| "checkbox" \| "submenu" \| "nowplaying" \| "rating" \| "slider" \| "segmented"` | No | Row kind. `checkbox` is an older spelling of a checkable `normal` row; a checkmark is otherwise driven by `checked`. Default: `"normal"`. |
| `top[].enabled` | `boolean` | No | Whether the row can be clicked. Default: `true`. |
| `top[].visible` | `boolean` | No | Whether the row is shown. Default: `true`. |
| `top[].checked` | `boolean` | No | Checkmark state. Giving the key, `false` included, makes the row checkable: the `webview` backend maps it to `menuitemcheckbox` and `getMenuItems` reports the key back. Omitted, the row is not checkable. |
| `top[].keepOpen` | `boolean` | No | Keep the WebView tray menu and its open submenus visible after each activation. The action still runs each time. Defaults to `false`. Only valid on a `normal` leaf, including one with `checked`. Any other placement fails the call with `INVALID_PARAMS`. Native menus ignore this field. |
| `top[].icon` | `string` | No | Reserved; neither backend draws it. Use `iconSvg` for a row icon. |
| `top[].iconSvg` | `TrayIconSvg` | No | Icon drawn before the label by the `webview` backend. When any row of a menu level has a renderable icon, every `normal` and `submenu` row of that level reserves the icon column. |
| `top[].iconSvg.viewBox` | `string` | Yes | The SVG `viewBox` attribute. |
| `top[].iconSvg.content` | `string` | Yes | The SVG inner markup. |
| `top[].cover` | `string` | No | Cover for a `nowplaying` row in a WebView menu. Accepts an image data URL, an HTTP or HTTPS URL, or a Base64-encoded JPEG. Leave empty with `config.autoNowPlaying` enabled to use the current track's front cover from the in-memory cache. A placeholder appears while loading or if no cover is available. |
| `top[].title` | `string` | No | First line of a `nowplaying` row. Leave empty with `config.autoNowPlaying` enabled to show the current track title. Falls back to `label` when no title is available. |
| `top[].subtitle` | `string` | No | Second line of a `nowplaying` row. Leave empty with `config.autoNowPlaying` enabled to show the current artist when available. |
| `top[].value` | `integer` | No | Current value: stars `0` to `max` for `rating`, a value within `min` to `max` for `slider` (clamped), the selected index for `segmented`. Reported back only for those kinds. |
| `top[].min` | `integer` | No | `slider` range minimum; swapped with `max` when larger. |
| `top[].max` | `integer` | No | `slider` range maximum, or the number of `rating` stars: `1` to `10`, `5` when omitted. A star count outside that range fails the whole call. |
| `top[].step` | `integer` | No | `slider` step for the mouse wheel and the arrow keys; a twentieth of the range when omitted, and the whole range when larger. The native backend offers the stops `min`, `min + step`, … up to `max` when there are at most 21 of them, and five stops otherwise. Giving it on another kind fails the whole call. At least `1`. |
| `top[].orientation` | `"horizontal" \| "vertical"` | No | `slider` axis (`webview` only); horizontal when omitted. Vertical puts `min` at the bottom. |
| `top[].segments` | `TraySegment[]` | No | `segmented` options, one row of mutually exclusive choices; `value` is the selected index. Picking one reports `{ id, value }` and keeps the menu open. |
| `top[].segments[].label` | `string` | No | Text of the segment, shown when it has no icon. |
| `top[].segments[].iconSvg` | `TrayIconSvg` | No | Icon of the segment, preferred over the label. |
| `top[].segments[].iconSvg.viewBox` | `string` | Yes | The SVG `viewBox` attribute. |
| `top[].segments[].iconSvg.content` | `string` | Yes | The SVG inner markup. |
| `top[].segments[].enabled` | `boolean` | No | `false` greys the segment out so it cannot be picked. Default: `true`. |
| `top[].submenu` | `TrayMenuItem[]` | No | Child rows of a `submenu` row. |
| `top[].playbackAction` | `"play-pause" \| "previous" \| "next" \| "stop" \| "toggle-mute" \| "volume-up" \| "volume-down"` | No | A playback command the plugin runs natively when the row is picked, so it keeps working while the page is suspended. Such a row does not fire `tray:menuItemClicked`. Allowed on a `normal` leaf only, and not together with `playbackOrder`; any other placement fails the whole call. |
| `top[].playbackOrder` | `"default" \| "repeat-playlist" \| "repeat-track" \| "random" \| "shuffle-tracks" \| "shuffle-albums" \| "shuffle-folders"` | No | Select this playback order natively without firing `tray:menuItemClicked`. The active order overrides `checked` when the menu opens. WebView menus keep the check marks in sync while open. A third-party order leaves all built-in orders unchecked. Only valid on a `normal` leaf. Any other placement fails the whole call. |
| `top[].hostState` | `"playback" \| "mute" \| "playbackOrder"` | No | Choose the state that determines the row's appearance in `states`. The host reads it when the menu opens and updates WebView menus while open, even when the main page is suspended. Allowed on `normal`, `checkbox` and `submenu` rows. |
| `top[].states` | `Record<string, TrayStateLook>` | No | Appearance per state of `hostState`: `playing`, `paused` and `stopped` for `playback`; `muted` and `unmuted` for `mute`; the order names of `playbackOrder` for `playbackOrder`. A state without an entry, or a third-party playback order, keeps the row's own `label` and `iconSvg`. The `webview` backend also writes the current state name to the row's `data-state` attribute and removes it for third-party orders. A key outside the state set, or `states` without `hostState`, fails the whole call. |
| `top[].bind` | `"volume"` | No | Bind a `slider` to playback volume. The host fills `value` when the menu opens and keeps WebView sliders in sync except during a drag. Releasing the slider applies its final position. Adjustments set the volume directly without firing `tray:menuItemClicked`. Omit `min` and `max` or set them to `0` and `100`. The slider is disabled while the output device controls the volume or `enabled` is `false`. |
| `top[].volumeScale` | `"linear" \| "db" \| "perceptual"` | No | How a bound volume slider maps its position `p` (0 to 100) to decibels; position `0` is always muted (−100 dB). `linear` (the default): 20·log10(p / 100), the scale of `playback.setVolume`. `db`: p − 100. `perceptual`: 50·log10(0.0099·p + 0.01). Giving it without `bind` fails the whole call. |
| `playback` | `TrayMenuItem[]` | No | Rows of the `playback` zone; omitted clears the zone. The rows `config.showPlaybackControls` injects are not stored in the zone, so clearing it leaves them in place. |
| `playback[].id` | `string` | No | Identifier reported by `tray:menuItemClicked`; omit for separators. The exact ids `_sys_show` and `_sys_exit` are the native show-main-window and exit rows, which keep the caller's label and skip the matching built-in injection. |
| `playback[].label` | `string` | No | Display text. |
| `playback[].shortcut` | `string` | No | Shortcut hint to the right of the label on a normal WebView menu row, including checkable rows and submenu parents. The text does not register a key binding. Native tray menus, separators and rich controls ignore it. |
| `playback[].type` | `"normal" \| "separator" \| "checkbox" \| "submenu" \| "nowplaying" \| "rating" \| "slider" \| "segmented"` | No | Row kind. `checkbox` is an older spelling of a checkable `normal` row; a checkmark is otherwise driven by `checked`. Default: `"normal"`. |
| `playback[].enabled` | `boolean` | No | Whether the row can be clicked. Default: `true`. |
| `playback[].visible` | `boolean` | No | Whether the row is shown. Default: `true`. |
| `playback[].checked` | `boolean` | No | Checkmark state. Giving the key, `false` included, makes the row checkable: the `webview` backend maps it to `menuitemcheckbox` and `getMenuItems` reports the key back. Omitted, the row is not checkable. |
| `playback[].keepOpen` | `boolean` | No | Keep the WebView tray menu and its open submenus visible after each activation. The action still runs each time. Defaults to `false`. Only valid on a `normal` leaf, including one with `checked`. Any other placement fails the call with `INVALID_PARAMS`. Native menus ignore this field. |
| `playback[].icon` | `string` | No | Reserved; neither backend draws it. Use `iconSvg` for a row icon. |
| `playback[].iconSvg` | `TrayIconSvg` | No | Icon drawn before the label by the `webview` backend. When any row of a menu level has a renderable icon, every `normal` and `submenu` row of that level reserves the icon column. |
| `playback[].iconSvg.viewBox` | `string` | Yes | The SVG `viewBox` attribute. |
| `playback[].iconSvg.content` | `string` | Yes | The SVG inner markup. |
| `playback[].cover` | `string` | No | Cover for a `nowplaying` row in a WebView menu. Accepts an image data URL, an HTTP or HTTPS URL, or a Base64-encoded JPEG. Leave empty with `config.autoNowPlaying` enabled to use the current track's front cover from the in-memory cache. A placeholder appears while loading or if no cover is available. |
| `playback[].title` | `string` | No | First line of a `nowplaying` row. Leave empty with `config.autoNowPlaying` enabled to show the current track title. Falls back to `label` when no title is available. |
| `playback[].subtitle` | `string` | No | Second line of a `nowplaying` row. Leave empty with `config.autoNowPlaying` enabled to show the current artist when available. |
| `playback[].value` | `integer` | No | Current value: stars `0` to `max` for `rating`, a value within `min` to `max` for `slider` (clamped), the selected index for `segmented`. Reported back only for those kinds. |
| `playback[].min` | `integer` | No | `slider` range minimum; swapped with `max` when larger. |
| `playback[].max` | `integer` | No | `slider` range maximum, or the number of `rating` stars: `1` to `10`, `5` when omitted. A star count outside that range fails the whole call. |
| `playback[].step` | `integer` | No | `slider` step for the mouse wheel and the arrow keys; a twentieth of the range when omitted, and the whole range when larger. The native backend offers the stops `min`, `min + step`, … up to `max` when there are at most 21 of them, and five stops otherwise. Giving it on another kind fails the whole call. At least `1`. |
| `playback[].orientation` | `"horizontal" \| "vertical"` | No | `slider` axis (`webview` only); horizontal when omitted. Vertical puts `min` at the bottom. |
| `playback[].segments` | `TraySegment[]` | No | `segmented` options, one row of mutually exclusive choices; `value` is the selected index. Picking one reports `{ id, value }` and keeps the menu open. |
| `playback[].segments[].label` | `string` | No | Text of the segment, shown when it has no icon. |
| `playback[].segments[].iconSvg` | `TrayIconSvg` | No | Icon of the segment, preferred over the label. |
| `playback[].segments[].iconSvg.viewBox` | `string` | Yes | The SVG `viewBox` attribute. |
| `playback[].segments[].iconSvg.content` | `string` | Yes | The SVG inner markup. |
| `playback[].segments[].enabled` | `boolean` | No | `false` greys the segment out so it cannot be picked. Default: `true`. |
| `playback[].submenu` | `TrayMenuItem[]` | No | Child rows of a `submenu` row. |
| `playback[].playbackAction` | `"play-pause" \| "previous" \| "next" \| "stop" \| "toggle-mute" \| "volume-up" \| "volume-down"` | No | A playback command the plugin runs natively when the row is picked, so it keeps working while the page is suspended. Such a row does not fire `tray:menuItemClicked`. Allowed on a `normal` leaf only, and not together with `playbackOrder`; any other placement fails the whole call. |
| `playback[].playbackOrder` | `"default" \| "repeat-playlist" \| "repeat-track" \| "random" \| "shuffle-tracks" \| "shuffle-albums" \| "shuffle-folders"` | No | Select this playback order natively without firing `tray:menuItemClicked`. The active order overrides `checked` when the menu opens. WebView menus keep the check marks in sync while open. A third-party order leaves all built-in orders unchecked. Only valid on a `normal` leaf. Any other placement fails the whole call. |
| `playback[].hostState` | `"playback" \| "mute" \| "playbackOrder"` | No | Choose the state that determines the row's appearance in `states`. The host reads it when the menu opens and updates WebView menus while open, even when the main page is suspended. Allowed on `normal`, `checkbox` and `submenu` rows. |
| `playback[].states` | `Record<string, TrayStateLook>` | No | Appearance per state of `hostState`: `playing`, `paused` and `stopped` for `playback`; `muted` and `unmuted` for `mute`; the order names of `playbackOrder` for `playbackOrder`. A state without an entry, or a third-party playback order, keeps the row's own `label` and `iconSvg`. The `webview` backend also writes the current state name to the row's `data-state` attribute and removes it for third-party orders. A key outside the state set, or `states` without `hostState`, fails the whole call. |
| `playback[].bind` | `"volume"` | No | Bind a `slider` to playback volume. The host fills `value` when the menu opens and keeps WebView sliders in sync except during a drag. Releasing the slider applies its final position. Adjustments set the volume directly without firing `tray:menuItemClicked`. Omit `min` and `max` or set them to `0` and `100`. The slider is disabled while the output device controls the volume or `enabled` is `false`. |
| `playback[].volumeScale` | `"linear" \| "db" \| "perceptual"` | No | How a bound volume slider maps its position `p` (0 to 100) to decibels; position `0` is always muted (−100 dB). `linear` (the default): 20·log10(p / 100), the scale of `playback.setVolume`. `db`: p − 100. `perceptual`: 50·log10(0.0099·p + 0.01). Giving it without `bind` fails the whole call. |
| `bottom` | `TrayMenuItem[]` | No | Rows of the `bottom` zone; omitted clears the zone. The rows `config.showSystemItems` injects are not stored in the zone, so clearing it leaves them in place. |
| `bottom[].id` | `string` | No | Identifier reported by `tray:menuItemClicked`; omit for separators. The exact ids `_sys_show` and `_sys_exit` are the native show-main-window and exit rows, which keep the caller's label and skip the matching built-in injection. |
| `bottom[].label` | `string` | No | Display text. |
| `bottom[].shortcut` | `string` | No | Shortcut hint to the right of the label on a normal WebView menu row, including checkable rows and submenu parents. The text does not register a key binding. Native tray menus, separators and rich controls ignore it. |
| `bottom[].type` | `"normal" \| "separator" \| "checkbox" \| "submenu" \| "nowplaying" \| "rating" \| "slider" \| "segmented"` | No | Row kind. `checkbox` is an older spelling of a checkable `normal` row; a checkmark is otherwise driven by `checked`. Default: `"normal"`. |
| `bottom[].enabled` | `boolean` | No | Whether the row can be clicked. Default: `true`. |
| `bottom[].visible` | `boolean` | No | Whether the row is shown. Default: `true`. |
| `bottom[].checked` | `boolean` | No | Checkmark state. Giving the key, `false` included, makes the row checkable: the `webview` backend maps it to `menuitemcheckbox` and `getMenuItems` reports the key back. Omitted, the row is not checkable. |
| `bottom[].keepOpen` | `boolean` | No | Keep the WebView tray menu and its open submenus visible after each activation. The action still runs each time. Defaults to `false`. Only valid on a `normal` leaf, including one with `checked`. Any other placement fails the call with `INVALID_PARAMS`. Native menus ignore this field. |
| `bottom[].icon` | `string` | No | Reserved; neither backend draws it. Use `iconSvg` for a row icon. |
| `bottom[].iconSvg` | `TrayIconSvg` | No | Icon drawn before the label by the `webview` backend. When any row of a menu level has a renderable icon, every `normal` and `submenu` row of that level reserves the icon column. |
| `bottom[].iconSvg.viewBox` | `string` | Yes | The SVG `viewBox` attribute. |
| `bottom[].iconSvg.content` | `string` | Yes | The SVG inner markup. |
| `bottom[].cover` | `string` | No | Cover for a `nowplaying` row in a WebView menu. Accepts an image data URL, an HTTP or HTTPS URL, or a Base64-encoded JPEG. Leave empty with `config.autoNowPlaying` enabled to use the current track's front cover from the in-memory cache. A placeholder appears while loading or if no cover is available. |
| `bottom[].title` | `string` | No | First line of a `nowplaying` row. Leave empty with `config.autoNowPlaying` enabled to show the current track title. Falls back to `label` when no title is available. |
| `bottom[].subtitle` | `string` | No | Second line of a `nowplaying` row. Leave empty with `config.autoNowPlaying` enabled to show the current artist when available. |
| `bottom[].value` | `integer` | No | Current value: stars `0` to `max` for `rating`, a value within `min` to `max` for `slider` (clamped), the selected index for `segmented`. Reported back only for those kinds. |
| `bottom[].min` | `integer` | No | `slider` range minimum; swapped with `max` when larger. |
| `bottom[].max` | `integer` | No | `slider` range maximum, or the number of `rating` stars: `1` to `10`, `5` when omitted. A star count outside that range fails the whole call. |
| `bottom[].step` | `integer` | No | `slider` step for the mouse wheel and the arrow keys; a twentieth of the range when omitted, and the whole range when larger. The native backend offers the stops `min`, `min + step`, … up to `max` when there are at most 21 of them, and five stops otherwise. Giving it on another kind fails the whole call. At least `1`. |
| `bottom[].orientation` | `"horizontal" \| "vertical"` | No | `slider` axis (`webview` only); horizontal when omitted. Vertical puts `min` at the bottom. |
| `bottom[].segments` | `TraySegment[]` | No | `segmented` options, one row of mutually exclusive choices; `value` is the selected index. Picking one reports `{ id, value }` and keeps the menu open. |
| `bottom[].segments[].label` | `string` | No | Text of the segment, shown when it has no icon. |
| `bottom[].segments[].iconSvg` | `TrayIconSvg` | No | Icon of the segment, preferred over the label. |
| `bottom[].segments[].iconSvg.viewBox` | `string` | Yes | The SVG `viewBox` attribute. |
| `bottom[].segments[].iconSvg.content` | `string` | Yes | The SVG inner markup. |
| `bottom[].segments[].enabled` | `boolean` | No | `false` greys the segment out so it cannot be picked. Default: `true`. |
| `bottom[].submenu` | `TrayMenuItem[]` | No | Child rows of a `submenu` row. |
| `bottom[].playbackAction` | `"play-pause" \| "previous" \| "next" \| "stop" \| "toggle-mute" \| "volume-up" \| "volume-down"` | No | A playback command the plugin runs natively when the row is picked, so it keeps working while the page is suspended. Such a row does not fire `tray:menuItemClicked`. Allowed on a `normal` leaf only, and not together with `playbackOrder`; any other placement fails the whole call. |
| `bottom[].playbackOrder` | `"default" \| "repeat-playlist" \| "repeat-track" \| "random" \| "shuffle-tracks" \| "shuffle-albums" \| "shuffle-folders"` | No | Select this playback order natively without firing `tray:menuItemClicked`. The active order overrides `checked` when the menu opens. WebView menus keep the check marks in sync while open. A third-party order leaves all built-in orders unchecked. Only valid on a `normal` leaf. Any other placement fails the whole call. |
| `bottom[].hostState` | `"playback" \| "mute" \| "playbackOrder"` | No | Choose the state that determines the row's appearance in `states`. The host reads it when the menu opens and updates WebView menus while open, even when the main page is suspended. Allowed on `normal`, `checkbox` and `submenu` rows. |
| `bottom[].states` | `Record<string, TrayStateLook>` | No | Appearance per state of `hostState`: `playing`, `paused` and `stopped` for `playback`; `muted` and `unmuted` for `mute`; the order names of `playbackOrder` for `playbackOrder`. A state without an entry, or a third-party playback order, keeps the row's own `label` and `iconSvg`. The `webview` backend also writes the current state name to the row's `data-state` attribute and removes it for third-party orders. A key outside the state set, or `states` without `hostState`, fails the whole call. |
| `bottom[].bind` | `"volume"` | No | Bind a `slider` to playback volume. The host fills `value` when the menu opens and keeps WebView sliders in sync except during a drag. Releasing the slider applies its final position. Adjustments set the volume directly without firing `tray:menuItemClicked`. Omit `min` and `max` or set them to `0` and `100`. The slider is disabled while the output device controls the volume or `enabled` is `false`. |
| `bottom[].volumeScale` | `"linear" \| "db" \| "perceptual"` | No | How a bound volume slider maps its position `p` (0 to 100) to decibels; position `0` is always muted (−100 dB). `linear` (the default): 20·log10(p / 100), the scale of `playback.setVolume`. `db`: p − 100. `perceptual`: 50·log10(0.0099·p + 0.01). Giving it without `bind` fails the whole call. |
| `config` | `TrayMenuConfig` | No | Menu-wide options to change. `customPosition` is stored for later `setContextMenu` calls and does not affect this one. |
| `config.showPlaybackControls` | `boolean` | No | Inject the built-in previous, play/pause, next and stop rows into the `playback` zone. |
| `config.showSystemItems` | `boolean` | No | Inject the native show-main-window and exit rows into the `bottom` zone; both keep working while the page is suspended. |
| `config.customPosition` | `"top" \| "playback" \| "bottom"` | No | The zone `setContextMenu` writes its rows into. |
| `config.render` | `"native" \| "webview"` | No | Menu backend: the Win32 menu, or the self-drawn WebView2 overlay that renders the rich row kinds and the styling options below. |
| `config.autoNowPlaying` | `boolean` | No | Fill empty `title`, `subtitle` and `cover` fields on `nowplaying` rows from the current track. WebView menus keep these fields in sync while open and clear them when playback stops. Nonempty values stay fixed. Native menus fill only the text when they open. Off by default. |
| `config.nowPlayingCoverSize` | `integer` | No | Longest edge in physical pixels for covers supplied by `autoNowPlaying` in the WebView menu. Initially 64. Omit to keep the current size. Smaller images are never enlarged. Between `1` and `256` inclusive. |
| `config.submenuSide` | `"auto" \| "left" \| "right"` | No | Preferred side for all `webview` submenus. Each submenu opens on the other side if it does not fit. Initially `auto` lets the host choose. Omit to keep the current setting. Native menus ignore this option. |
| `config.css` | `string` | No | Stylesheet injected into the `webview` menu on every opening, on top of the built-in styles; target the menu's stable class names (`.fb-menu`, `.fb-item`, `.fb-sep`, ...). |
| `config.cssReplace` | `boolean` | No | `true` disables the built-in styles so only `css` and the protected structural layer apply (`webview` only). |
| `config.backdrop` | `"acrylic" \| "mica" \| "mica-alt" \| "none"` | No | DWM backdrop of the `webview` menu, the same vocabulary as the windows. It snaps in and out with the window and cannot fade with CSS. |
| `config.backdropDarkMode` | `boolean` | No | Dark tint for the backdrop (`webview` only); `false` follows a light theme. |
| `config.closeAnimationMs` | `integer` | No | Milliseconds the `webview` menu plays its exit transition (`#menu.out`) before hiding on a user close; clamped to `0` to `1000`, `0` hides at once. |
| `config.layoutMode` | `"flat" \| "zones"` | No | DOM layout of the `webview` menu: `flat` keeps rows as direct children of the root, `zones` wraps each non-empty zone in `.fb-zone[data-zone]`. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

A right-click always shows either the complete previous menu or the complete new
one: the host applies the whole replacement in a single step on the main thread,
which also builds the menu. Calls from the same page run in the order they were
sent, so when several updates are sent in succession, the last one takes effect.

```js
await fb2k.invoke('tray.setMenuZones', {
    top: [
        { id: 'nowplaying', type: 'nowplaying', title: 'Song', subtitle: 'Artist' },
        { type: 'separator' },
    ],
    bottom: [{ id: 'settings', label: 'Settings' }],
    config: { showPlaybackControls: true },
});
```

### tray.setMinimizeToTray

<!-- api-schema:begin tray.setMinimizeToTray -->
Hide the main window in the tray when minimized. Without a tray icon the window minimizes normally. Call this after `tray.create`, which restores the preference setting. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `enabled` | `boolean` | Yes | `true` hides to the tray. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
await fb2k.invoke('tray.setMinimizeToTray', { enabled: true });
```

### tray.setTooltip

<!-- api-schema:begin tray.setTooltip -->
Set the tooltip of an existing tray icon. Create the icon with `tray.create` first. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `tooltip` | `string` | No | Hover text; empty clears it. Default: `""`. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
await fb2k.invoke('tray.setTooltip', { tooltip: 'Artist - Title' });
```

### tray.showBalloon

<!-- api-schema:begin tray.showBalloon -->
Show a balloon notification from an existing tray icon. Create the icon with `tray.create` first. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `title` | `string` | No | Notification title. Default: `""`. |
| `message` | `string` | No | Notification body. Default: `""`. |
| `icon` | `"info" \| "warning" \| "error"` | No | Icon shown in the balloon. Default: `"info"`. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
await fb2k.invoke('tray.showBalloon', { title: 'Now Playing', message: 'Artist - Title' });
```

## Runtime lifecycle, menu data, and events

The `taskbar.*` and `tray.*` families require a standalone main window. In a
panel, `taskbar.*` and `tray.*` calls fail with `code: 'PANEL_MODE_UNSUPPORTED'`. Create the icon with `tray.create` before relying on tray visibility, callbacks, or menu
operations. Windows accepts no more than seven thumbnail buttons; a thumbnail
install can also fail before the taskbar initializes its COM integration.

Tray menus are configured by `tray.setContextMenu` and can subsequently be
updated with `tray.appendMenuItems`, `tray.removeMenuItems`,
`tray.clearMenuItems`, and `tray.setMenuItemState`. To replace the whole menu,
call `tray.setMenuZones` once rather than chaining those calls, so a menu opened
in between never shows a partial update. `tray:menuItemClicked`
normally contains `{ id }`; rating, slider, and segmented controls also supply
`value`. Items executed natively by the plugin do **not** fire this event: the
built-in `showPlaybackControls` / `showSystemItems` injections and any item
declaring `playbackAction` run their command directly. The icon events are
`tray:click` with `{ button, x, y }`, `tray:doubleClick` with `{ x, y }`, and
`tray:beforeContextMenu` with `{ x, y }`. The last event is asynchronous:
changes made by a handler affect a later menu opening rather than the menu
already being constructed.

The menu may use `data:image/...` cover data and optional webview rendering.
For the webview renderer, the configured stylesheet can contain declarations
such as `display:flex`, `flex-direction:column`, and `background:rgba(...)`.
The tray click event for ordinary user items is `tray:menuItemClicked`; it does
not substitute the unrelated `menu:select` or `menu:dismiss` events. Items that
the plugin executes natively — the built-in injections and any item declaring
`playbackAction` — do not emit `tray:menuItemClicked`.

#### Reserved system items

`showSystemItems` (default `true`) injects two natively-executed items into the
bottom zone, in this order:

| Id | Label | Action |
| --- | --- | --- |
| `_sys_show` | Show Main Window | Restores and foregrounds the main window, preserving its maximized / normal placement. |
| `_sys_exit` | Exit foobar2000 | Quits the application, bypassing `setCloseToTray`. |

Both run natively and therefore do **not** fire `tray:menuItemClicked`. When the
user has turned on deep suspend, page scripts stop while the main window is
hidden to the tray, so a `tray:menuItemClicked` handler could not bring the
window back.

To render your own row instead of the injected one, use the exact,
case-sensitive id `_sys_show` (or `_sys_exit`). It receives the same native
route, your `label` / `icon` are preserved, and the matching injection is
skipped. Lookalike ids such as `_sys_show_alt` or `_SYS_SHOW` stay ordinary user
items and do not suppress the injection.

Promotion is keyed on the exact id only, never on `type`, so a
`type: 'nowplaying'` card carrying `id: '_sys_show'` also routes natively —
clicking the cover restores the main window. That works under
`render: 'webview'` only: the native backend draws `nowplaying` as a
non-clickable header line, so there is nothing to click and no route fires.

Top-level taskbar and tray icon fields are not generic image inputs. Non-empty
values must be raw Base64-encoded `.ico` file bytes, without a Data URL header
or `base64:` marker. PNG, JPEG, SVG, and Data URL payloads are not decoded by
the ICO loader. Invalid taskbar button icons may fall back to a default icon;
an invalid overlay may behave like a cleared icon; invalid tray icons fall back
to the foobar2000 main icon.

```js
fb2k.on('taskbar:buttonClicked', ({ id }) => console.log(id));
fb2k.on('tray:click', ({ button, x, y }) => console.log(button, x, y));
fb2k.on('tray:doubleClick', ({ x, y }) => console.log(x, y));
fb2k.on('tray:beforeContextMenu', ({ x, y }) => console.log(x, y));
fb2k.on('tray:menuItemClicked', ({ id, value }) => console.log(id, value));
fb2k.on('playback:stateChanged', () => {});
fb2k.on('playback:time', () => {});
fb2k.on('playback:trackChanged', () => {});
```

## Contract supplements

The sections below close public-contract findings from the strict parameter audit without replacing existing explanations.

<!-- contract-supplement:tray.playbackAction -->
### Contract supplement: `items[].playbackAction`

`playbackAction` runs a playback command in the host. It accepts `'play-pause'`,
`'previous'`, `'next'`, `'stop'`, `'toggle-mute'`, `'volume-up'` or `'volume-down'`
on a `type: 'normal'` leaf.

| Aspect | Behavior |
| --- | --- |
| Execution | Translated at composition time to the matching built-in command and run natively by the plugin. |
| Background reliability | Works while the window is minimized, hidden to the tray, or the session is locked, including while the page is deep-suspended. |
| Event | The command runs without firing `tray:menuItemClicked`. |
| Appearance | The row keeps its original label and icon unless you supply a matching appearance in `hostState` and `states`. |
| Validation | Fail-loud: an unknown token, or a declaration on a separator / submenu / rich control, rejects the whole `setContextMenu` / `appendMenuItems` call with `INVALID_PARAMS`. |
| `'exit'` / `'show-main-window'` | Not accepted — the system actions stay the reserved `_sys_exit` / `_sys_show` items. |
| Scope | Tray menus only; no effect on `menu.show`. |
| Round-trip | `getMenuItems()` echoes the declared `playbackAction`. |

Without this field, a user item that forwards `tray:menuItemClicked` to
`playback.*` depends on the main WebView's JavaScript and will not run while the
page is deep-suspended. Use `playbackAction` (or the
built-in `showPlaybackControls` items) for background-reliable tray playback
control. This mirrors the declarative native action pattern of Electron
`MenuItem.role` and Tauri `PredefinedMenuItem`.

The built-in `showPlaybackControls` items are stateless: their labels are fixed
(`Play / Pause`, `Previous Track`, `Next Track`, `Stop`, localized to the
plugin's UI language but never to the playback state) and they carry no icon.
To reflect playback state in a label or icon, turn `showPlaybackControls` off
and declare your own `playbackAction` items with `hostState: 'playback'` and
`states`, as shown below.

With `render: 'webview'`, set `keepOpen: true` on a `normal` leaf to run its action
on every click, Enter or Space press while keeping the menu and its open submenus
visible. Other leaves still close the menu by default. Native tray menus ignore `keepOpen`.
`menu.show` and `menu.popup` do not support it.

While the WebView tray menu is open, the host updates bound labels, icons,
`data-state`, playback order check marks and volume sliders, even when the main
page is suspended. This works with or without `keepOpen`. Updates preserve focus,
open submenus and window bounds. With `autoNowPlaying` enabled, the same applies
to the automatic fields on `nowplaying` rows. While you drag a volume slider,
the menu defers these updates until you release it.

```js
// Custom appearance + background-reliable native playback:
await fb2k.invoke('tray.setContextMenu', {
    items: [
        { type: 'nowplaying', label: 'Stopped' },
        { id: 'prev', label: '⏮', playbackAction: 'previous', keepOpen: true },
        {
            id: 'pp', label: '▶', playbackAction: 'play-pause', keepOpen: true,
            hostState: 'playback', states: { playing: { label: '⏸' } },
        },
        { id: 'next', label: '⏭', playbackAction: 'next', keepOpen: true },
    ],
    config: { showPlaybackControls: false, render: 'webview', autoNowPlaying: true },
});
```

## tray.setClickAction

<!-- api-schema:begin tray.setClickAction -->
Set the process-wide action for a tray gesture, even before `create`. The default gesture is a left click (`click`) and its default action is `event`. Native actions run without page scripts and emit no click event for that gesture. `toggleMainWindow` hides a visible, non-minimized window and otherwise shows it. `showMainWindow` only shows it. Both restore a minimized window when showing it and request focus, which Windows may decline. Playback actions match `TrayMenuItem.playbackAction`. Each call cancels pending clicks. The latest successful setting survives shell recreation until `destroy` resets all gestures. Remove conflicting window commands from page listeners before switching to native actions. Events already queued on the page still run. Requires the standalone main window. Otherwise the call fails with `PANEL_MODE_UNSUPPORTED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `action` | `"event" \| "followClick" \| "none" \| "toggleMainWindow" \| "showMainWindow" \| "play-pause" \| "previous" \| "next" \| "stop" \| "toggle-mute" \| "volume-up" \| "volume-down"` | Yes | The action of the gesture. Every gesture accepts `toggleMainWindow`, `showMainWindow` and the playback actions. `click` also accepts `event`; `doubleClick` accepts `event` and `followClick`, its default, which runs the click action once (or sends `tray:doubleClick` while the click action is `event`); `middleClick` accepts `none`, its default. Any other combination fails with `INVALID_PARAMS`. While `doubleClick` is set to an action other than `followClick`, a native `click` action waits the system double-click interval so that a double click can replace it. Otherwise it runs at once. |
| `gesture` | `"click" \| "doubleClick" \| "middleClick"` | No | The icon gesture: the left click, the left double click or the middle click. Default: `"click"`. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

Existing themes keep click events by default. New themes should remove window commands from their old click handlers during initialization, then select native mode. The minimize-to-tray and close-to-tray settings are unaffected.

```js
await fb2k.invoke('tray.setClickAction', { action: 'toggleMainWindow' });
await fb2k.invoke('tray.setClickAction', { action: 'play-pause', gesture: 'middleClick' });
```

### Tray events

| Event | Payload | Description |
| --- | --- | --- |
| `tray:click` | `{ button: number, x: number, y: number }` | Tray icon was clicked (`button`: 0 for left mouse button) |
| `tray:doubleClick` | `{ x: number, y: number }` | Tray icon was double-clicked |
| `tray:menuItemClicked` | `{ id: string, value?: number }` | Fires on each activation of a custom item, including repeated selections with `keepOpen: true`, or when a control changes value. Built-in items and items with `playbackAction`, `playbackOrder` or `bind` do **not** emit this event |
| `tray:beforeContextMenu` | `{ x: number, y: number }` | Asynchronous notification before context menu displays; item mutations inside the handler apply to subsequent popups |

```javascript
fb2k.on('tray:click', ({ button, x, y }) => console.log(button, x, y));
fb2k.on('tray:doubleClick', ({ x, y }) => console.log(x, y));
fb2k.on('tray:beforeContextMenu', ({ x, y }) => console.log(x, y));
fb2k.on('tray:menuItemClicked', ({ id, value }) => console.log(id, value));
```
