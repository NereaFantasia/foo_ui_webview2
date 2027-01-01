# `fb.tray` system tray

`fb.tray` controls the application-scoped tray icon, notifications, tray visibility behavior, and native or WebView-rendered context menus.

## appendMenuItems(items, position?)

Signature: `fb.tray.appendMenuItems(items: TrayMenuItem[], position?: TrayMenuPosition): Promise<TrayAppendMenuItemsResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `items` | `TrayMenuItem[]` | Yes | Items to append |
| `position` | `TrayMenuPosition` | No | Target zone; defaults to `'top'` |

Returns the `tray.appendMenuItems` result.

```javascript
const result = await fb.tray.appendMenuItems([{ id: 'settings', label: 'Settings' }]);
```

## clearMenuItems(position?)

Signature: `fb.tray.clearMenuItems(position?: TrayMenuPosition): Promise<TrayClearMenuItemsResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `position` | `TrayMenuPosition` | No | Zone to clear; omitted to clear all zones |

Returns the `tray.clearMenuItems` result.

```javascript
const result = await fb.tray.clearMenuItems();
```

## create(opts?)

Signature: `fb.tray.create(opts?: { icon?: string | null; tooltip?: string }): Promise<TrayCreateResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `opts` | `{ icon?: string \| null; tooltip?: string }` | No | Initial icon as raw Base64 `.ico` file bytes, plus tooltip |

Creates the tray icon, preserving any click action already set with `setClickAction`.

```javascript
const result = await fb.tray.create();
```

## destroy()

Signature: `fb.tray.destroy(): Promise<TrayDestroyResponse>`

Removes the tray icon, cancels pending clicks and restores the default action of every icon gesture.

```javascript
const result = await fb.tray.destroy();
```

## getMenuItems()

Signature: `fb.tray.getMenuItems(): Promise<TrayGetMenuItemsResponse>`

Returns user-defined items flattened in `top -> playback -> bottom` order. Runtime-injected playback/system items are excluded.

```javascript
const result = await fb.tray.getMenuItems();
```

## isVisible()

Signature: `fb.tray.isVisible(): Promise<TrayIsVisibleResponse>`

Returns whether the tray icon currently exists.

```javascript
const result = await fb.tray.isVisible();
```

## removeMenuItems(ids)

Signature: `fb.tray.removeMenuItems(ids: string[]): Promise<TrayRemoveMenuItemsResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `ids` | `string[]` | Yes | Item IDs to remove from all zones |

Returns the operation result and number of removed items.

```javascript
const result = await fb.tray.removeMenuItems(['settings']);
```

## setCloseToTray(enabled)

Signature: `fb.tray.setCloseToTray(enabled: boolean): Promise<TraySetCloseToTrayResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `enabled` | `boolean` | Yes | Hide to tray instead of quitting on close |

Returns the `tray.setCloseToTray` result.

```javascript
const result = await fb.tray.setCloseToTray(true);
```

## setContextMenu(items, config?)

Signature: `fb.tray.setContextMenu(items: TrayMenuItem[], config?: TrayMenuConfig): Promise<TraySetContextMenuResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `items` | `TrayMenuItem[]` | Yes | User-defined menu items |
| `config` | `TrayMenuConfig` | No | Zone, renderer, layout, styling, and behavior options |

Replaces items in the configured zone; the other zones remain intact.

```javascript
const result = await fb.tray.setContextMenu([
    { id: 'settings', label: 'Settings', shortcut: 'Ctrl+P' },
], { render: 'webview' });
```

On normal rows, including checkable rows and submenu parents, `shortcut` displays a hint
to the right of the label. It does not register the key. Style it with `.fb-shortcut` or
`[part="item-shortcut"]`. Native tray menus and rich controls ignore the hint.

Set `keepOpen: true` on a normal leaf to repeat its action without reopening the WebView tray menu. Each click, Enter or Space press runs the action and keeps the menu and its open submenus visible. The default is `false`. Native tray menus ignore this field. `menu.show` and `menu.popup` do not support it.

You can omit `type` or use `type: 'normal'`, including with `checked`. On a `checkbox`, separator, submenu parent or rich control, even `keepOpen: false` makes `setContextMenu`, `setMenuZones` or `appendMenuItems` fail with `INVALID_PARAMS` and leaves the existing menu unchanged. `getMenuItems()` preserves an explicit `false` and omits the field if you left it out.

Set `config.submenuSide` to `'left'` or `'right'` to prefer that side at every level of a WebView tray menu. Each submenu opens on the opposite side if it does not fit. The initial value `'auto'` lets the host choose. Both menu setters keep the current preference when you omit it. Native tray menus ignore it.

For sharper artwork on high-DPI displays, set `nowPlayingCoverSize` in physical pixels
(1–256, initially 64). Both menu setters keep the last size when you omit it.
Only the WebView menu fills an empty cover from the in-memory cache. It never enlarges a small image.
Import the menu types from `foo-webview-sdk` or `foo-webview-sdk/bridge`.

```ts
import type { TrayMenuConfig, TrayMenuItem } from 'foo-webview-sdk';

const items: TrayMenuItem[] = [{ type: 'nowplaying' }];
const config: TrayMenuConfig = {
    render: 'webview', autoNowPlaying: true, nowPlayingCoverSize: 160,
};
await fb.tray.setContextMenu(items, config);
```

## setIcon(icon?)

Signature: `fb.tray.setIcon(icon?: string | null): Promise<TraySetIconResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `icon` | `string \| null` | No | Raw Base64-encoded `.ico` file bytes without a prefix; omitted/null uses the main icon |

Returns the `tray.setIcon` result.

PNG, JPEG, SVG, Data URLs, and `base64:`-prefixed strings are not valid tray
icon payloads. Invalid values fall back to the foobar2000 main icon. The
separate `TrayMenuItem.icon` field is reserved and not rendered by either menu
backend; use `iconSvg` for WebView-rendered menu-item icons.

```javascript
const result = await fb.tray.setIcon();
```

## setMenuItemState(id, state)

Signature: `fb.tray.setMenuItemState(id: string, state: { checked?: boolean; enabled?: boolean }): Promise<TraySetMenuItemStateResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Item ID searched recursively across all zones |
| `state` | `{ checked?: boolean; enabled?: boolean }` | Yes | At least one field must be supplied |

`found` is `true` on success; an id no row has fails with `code: 'NOT_FOUND'`. The native menu reflects changes on the next open.

```javascript
const result = await fb.tray.setMenuItemState('settings', { enabled: false });
```

## setMenuZones(zones, config?)

Signature: `fb.tray.setMenuZones(zones: Omit<TraySetMenuZonesParams, 'config'>, config?: TrayMenuConfig): Promise<TraySetMenuZonesResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `zones` | `{ top?, playback?, bottom? }` | Yes | Items of each zone; a zone left out is cleared |
| `config` | `TrayMenuConfig` | No | Renderer, layout, styling, and behavior options; `customPosition` does not apply to this call |

Replaces all three zones in one step, so a menu opened meanwhile never shows a
partial update and the later of two quick calls is what remains. When an item
is rejected or a resource limit is exceeded, nothing changes, `config`
included.

```javascript
const result = await fb.tray.setMenuZones({
    top: [{ id: 'settings', label: 'Settings' }],
    bottom: [{ id: 'about', label: 'About' }],
});
```

## setMinimizeToTray(enabled)

Signature: `fb.tray.setMinimizeToTray(enabled: boolean): Promise<TraySetMinimizeToTrayResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `enabled` | `boolean` | Yes | Hide to tray instead of the taskbar on minimize |

Returns the `tray.setMinimizeToTray` result.

```javascript
const result = await fb.tray.setMinimizeToTray(true);
```

## setTooltip(tooltip)

Signature: `fb.tray.setTooltip(tooltip: string): Promise<TraySetTooltipResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `tooltip` | `string` | Yes | Tooltip text; text beyond 127 UTF-16 code units is cut off. An empty string clears it. |

Returns the `tray.setTooltip` result.

```javascript
const result = await fb.tray.setTooltip('foobar2000');
```

## showBalloon(opts)

Signature: `fb.tray.showBalloon(opts: { title: string; message: string; icon?: TrayShowBalloonParams['icon'] }): Promise<TrayShowBalloonResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `opts.title` | `string` | Yes | Notification title |
| `opts.message` | `string` | Yes | Notification body |
| `opts.icon` | `string` | No | `'info'` (default), `'warning'`, or `'error'` |

```javascript
await fb.tray.showBalloon({
  title: 'Playback',
  message: 'The playlist has finished.',
  icon: 'info',
});
```

## Layout guide (`layoutMode`)

`TrayMenuConfig.layoutMode` is **`'flat'` by default**. Zero-config WebView tray menus keep the legacy direct-child DOM (`#menu > .fb-item` / `.fb-sep`), so existing structure selectors do not need to migrate.

### Flat (default) — no DOM migration

```javascript
await fb.tray.setContextMenu(items, {
  render: 'webview',
  layoutMode: 'flat', // Omitting this keeps the current mode.
  css: `
    #menu { display: flex; flex-direction: column; gap: 2px; }
    .fb-item[data-zone="playback"] { opacity: 0.95; }
  `,
});
```

### Zones (opt-in) — top / playback / bottom containers

```javascript
const ver = await fb.config.getVersionInfo();
if (ver.success === false) throw new Error(ver.error);
const plugin = ver?.plugin?.version; // probe before opting into zones
const [major, minor] = (plugin ?? '').replace(/^v/, '').split('.').map(Number);
await fb.tray.setContextMenu(items, {
  render: 'webview',
  ...(major > 1 || (major === 1 && minor >= 10) ? { layoutMode: 'zones' } : {}),
  css: `
    .fb-zone[data-zone="top"] { display: flex; flex-direction: column; }
    .fb-zone[data-zone="playback"] { display: grid; gap: 4px; }
    .fb-zone[data-zone="bottom"] { display: flex; flex-direction: column; }
    .fb-item[data-item-id="volume"] { padding-inline: 12px; }
  `,
});
```

### Compatibility notes

- **Native** (`render: 'native'`) ignores `layoutMode`.
- **Older runtimes** ignore the unknown key (no crash) but do **not** create `.fb-zone` wrappers.
- **`menu.show` / `fb.menu.popup`** always use legacy direct-child DOM — they never inherit tray zones.
- Stable hooks: `.fb-menu[data-depth]`, `.fb-zone[data-zone]`, `.fb-item[data-item-id|data-kind|data-depth|data-zone]`. Prefer these over `:nth-child()`.
- `data-item-token` is an internal single-show identity — **not** a public CSS contract.
- This is an opt-in capability, not a claim of “full compatibility” with every historical theme selector.

## Rows that follow host state

The host reads playback state when the menu opens. WebView tray menus and their submenus keep updating while open, even when the main page is suspended. You don't need `keepOpen` to receive updates. Focus, open submenus, window size and position stay unchanged.

- Enable `config.autoNowPlaying` to keep empty `title`, `subtitle` and `cover` fields on a `nowplaying` row in sync with the current track. Nonempty values stay fixed. A placeholder appears while the cover loads or if the track has no cover. When playback stops, the automatic fields clear and an empty title falls back to `label`. While you drag a volume slider, the row updates only after you release it.
- Use `hostState` and `states` to change `label` and `iconSvg` with playback, mute or playback order. Omitted fields fall back to the row's original values. Use `data-state` to style the current state in CSS.
- Set `playbackOrder` on a leaf to switch to that order. The host checks the active order. For third-party orders, it clears all built-in check marks and removes `data-state` from rows following the order.
- Set `bind: 'volume'` on a slider to follow and adjust the volume. Dragging takes precedence until release. The slider is disabled while the output device controls the volume or `enabled` is `false`. Use `volumeScale` for the decibel mapping and `step` for the wheel and arrow keys.
- `playbackAction` also accepts `'toggle-mute'`, `'volume-up'` and `'volume-down'`.

Rows with `playbackAction`, `playbackOrder` or `bind` run natively and do not fire `tray:menuItemClicked`. Adding `hostState` alone leaves the row's action unchanged.

```ts
const play = { viewBox: '0 0 24 24', content: '<path d="M8 5v14l11-7z"/>' };
const pause = { viewBox: '0 0 24 24', content: '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>' };

await fb.tray.setMenuZones({
  top: [{ type: 'nowplaying', label: 'Stopped' }],
  playback: [
    { id: 'prev', label: 'Previous', playbackAction: 'previous', keepOpen: true },
    {
      id: 'playPause', label: 'Play', iconSvg: play, playbackAction: 'play-pause', keepOpen: true,
      hostState: 'playback', states: { playing: { label: 'Pause', iconSvg: pause } },
    },
    { id: 'next', label: 'Next', playbackAction: 'next', keepOpen: true },
  ],
  bottom: [
    { id: 'volume', type: 'slider', label: 'Volume', bind: 'volume', volumeScale: 'perceptual', step: 1 },
    {
      id: 'order', type: 'submenu', label: 'Playback order', hostState: 'playbackOrder',
      states: { random: { label: 'Random' } },
      submenu: [
        { id: 'order-default', label: 'Default', playbackOrder: 'default' },
        { id: 'order-random', label: 'Random', playbackOrder: 'random' },
      ],
    },
  ],
}, { render: 'webview', showPlaybackControls: false, autoNowPlaying: true });
```

Version 2.4.0 rejects `keepOpen` in this example. The whole call fails with `INVALID_PARAMS`.

## Slider orientation & accessibility

`TrayMenuItem.orientation` is **slider-only** (`'horizontal' | 'vertical'`). Default when omitted: horizontal. The SDK passes the field through as supplied and does **not** inject a default.

### Horizontal / vertical examples

```javascript
// Horizontal (default) — old runtime / native ignore unknown orientation safely
await fb.tray.setContextMenu([
  { id: 'vol', type: 'slider', label: 'Volume', min: 0, max: 100, value: 40 },
], { render: 'webview' });

// Vertical sliders require 1.10.0 or later.
const res = await fb.config.getVersionInfo();
if (res.success === false) throw new Error(res.error);
const { plugin } = res;
const [major, minor] = (plugin?.version ?? '').replace(/^v/, '').split('.').map(Number);
await fb.tray.setContextMenu([
  {
    id: 'vol',
    type: 'slider',
    label: 'Volume',
    min: 0,
    max: 100,
    value: 40,
    ...(major > 1 || (major === 1 && minor >= 10) ? { orientation: 'vertical' } : {}),
  },
], { render: 'webview' });
```

### Keyboard / ARIA / reduced motion

- Navigation mode: roving `tabindex` + real row focus; Up/Down/Home/End; Enter/Space activate; submenu Right/Enter open + focus, Left close + restore focus, Escape layer-by-layer.
- Editor mode (rating / slider / segmented): Enter or Right enters; focus moves to the internal control — `.fb-rating-control`, `.fb-slider-control`, or the selected `.fb-seg-btn`, all marked `data-fb-focusable="1"`; Escape/Enter returns to the row. In editor mode these three elements take DOM focus, so they are where the browser draws its default focus ring (`:focus-visible`). Neither the default nor the protected stylesheet styles that ring; in `cssReplace` mode, style or reset it on these three selectors rather than on `.fb-item`.
- Mouse wheel over a rating / slider / segmented row steps its value (scroll up = increase), matching the arrow keys. The row must be enabled, and a slider must be non-constant. While a *different* row is in editor mode the wheel is ignored and the menu scrolls as usual.
- Vertical slider: min bottom / max top; Up/Right increase; Down/Left decrease; Home=min; End=max.
- `checked: false` still marks a checkable item (`menuitemcheckbox`); omit `checked` for a normal item.
- Default enter/exit animations honor `prefers-reduced-motion: reduce` (disable transform/transition). Custom CSS should do the same; this is **not** in protected CSS and does not change the hide protocol / `closeAnimationMs`.
- Native backend ignores `orientation` (stepped submenu degrade). Older runtimes ignore the key and keep horizontal interaction.

## setClickAction(action, gesture?)

Signature: `fb.tray.setClickAction(action: TraySetClickActionParams['action'], gesture?: TraySetClickActionParams['gesture']): Promise<TraySetClickActionResponse>`

`toggleMainWindow` uses native window state: it hides a visible, non-minimized standalone main window, otherwise shows, restores and requests focus. With `followClick`, a double-click toggles once. Placement, maximized state and always-on-top are preserved, including while the page is suspended. Windows may still refuse foreground activation.

`gesture` selects which gesture the action applies to: `'click'` (the default, the left click), `'doubleClick'` or `'middleClick'`. Every gesture accepts `toggleMainWindow`, `showMainWindow` (show, restore and focus without ever hiding) and the playback actions of `playbackAction`. A double click defaults to `followClick`, which runs the click action once; a middle click defaults to `none`. While the double click is set to an action other than `followClick`, a native click action waits the system double-click interval so that a double click can replace it. Otherwise it runs at once.

This setting is process-wide and can precede `create()`. The latest successful caller wins; even a repeated setter cancels pending clicks. Repeated creation and Explorer recreation preserve it; `destroy()` restores the default of every gesture. Panel mode returns `PANEL_MODE_UNSUPPORTED`.

`tray:click` requires the `event` action for single clicks. A double-click emits `tray:doubleClick` when its own action is `event`, or when `followClick` inherits `event` from the single click. Right-click menu events are independent. Remove conflicting window commands from page listeners before enabling native actions. Change the settings between gestures because events already queued on the page still run.

Check for `tray.setClickAction` in `fb.system.listApis()` to discover host support.

```typescript
await fb.tray.setClickAction('toggleMainWindow');
await fb.tray.setClickAction('play-pause', 'middleClick');
await fb.tray.create();
```
