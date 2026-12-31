# Preferences API

A theme can read and save 18 global WebView2 UI preferences (v2.5.0+). Main windows, popups, Default UI panels and Columns UI panels share the same values. Omit `windowId`. If there is no window to update, the host saves the preference for the next window. For the SDK, see [`fb.prefs`](../sdk/prefs.md).

## prefs

### prefs.get

<!-- api-schema:begin prefs.get -->
Read the saved component preferences shared by all windows and panels. Temporary overrides are excluded.

This method takes no parameters.

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `values` | `PrefsValues` | Current saved values, including changes pending a restart. |
| `values.backdrop` | `"none" \| "mica" \| "mica-alt" \| "acrylic" \| "tabbed"` | Apply the default backdrop immediately to windows that inherit it. Available effects depend on Windows. |
| `values.language` | `"auto" \| "en" \| "zh"` | Use this language in new component dialogs. `auto` follows the Windows display language. Restart to update cached labels. |
| `values.rememberPosition` | `boolean` | Save and restore the main window position and size. Applies immediately. |
| `values.backgroundMode` | `boolean` | Keep WebView2 running when another user interface is active. Takes effect after a restart. |
| `values.restoreVisibility` | `boolean` | In background mode, restore the previous window visibility at the next startup. This setting alone requires no restart prompt. |
| `values.minimizeToTray` | `boolean` | Hide the main window in the tray on minimize. Applies immediately if the theme has created a tray icon. |
| `values.closeToTray` | `boolean` | Hide the main window in the tray on close. Applies immediately if the theme has created a tray icon. |
| `values.taskbarButtons` | `boolean` | Show the built-in playback controls on the taskbar thumbnail after a restart. Custom theme buttons are unaffected. |
| `values.taskbarProgress` | `boolean` | Show playback progress on the taskbar immediately when the track length is known. |
| `values.relayCtrl` | `boolean` | Forward Ctrl combinations to matching foobar2000 shortcuts from the next keypress while the page has focus. |
| `values.relayAlt` | `boolean` | Forward Alt combinations to matching foobar2000 shortcuts from the next keypress while the page has focus. |
| `values.relayWin` | `boolean` | Forward Windows key combinations to matching foobar2000 shortcuts from the next keypress while the page has focus. |
| `values.relayFKeys` | `boolean` | Forward F1–F24 and their combinations to foobar2000 from the next keypress while the page has focus. Reserved keys stay with the component. |
| `values.relayMedia` | `boolean` | Forward media keys to foobar2000 from the next keypress while the page has focus. Windows may also deliver the same command. |
| `values.relayBare` | `boolean` | Forward other keys such as Space and the arrow keys to foobar2000 from the next keypress, outside text fields. |
| `values.preheat` | `boolean` | Prepare the WebView2 environment at startup to shorten the wait for the first page. Takes effect after a restart. |
| `values.deepSuspend` | `boolean` | Suspend scripts while the main window is hidden unless a keep-alive policy applies. Checked when the window is next hidden or restored. |
| `values.zoomPercent` | `integer` | Set the default content zoom from 50% to 200% in steps of 25 percentage points. Applies immediately except in WebViews where the theme set the zoom. |
| `restartRequired` | `string[]` | All keys that still differ from their startup values and require a restart. Restoring a startup value removes its key. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

`restartRequired` compares saved values with those at startup. Only `language`, `backgroundMode`, `taskbarButtons` and `preheat` can appear. The host reads `restoreVisibility` at the next startup without prompting for a restart.

```js
const result = await fb2k.invoke('prefs.get');
if (result.success) console.log(result.values.zoomPercent, result.restartRequired);
```

### prefs.set

<!-- api-schema:begin prefs.set -->
Save only the supplied preferences. The host validates the entire request before writing and skips unchanged values.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `backdrop` | `"none" \| "mica" \| "mica-alt" \| "acrylic" \| "tabbed"` | No | Apply the default backdrop immediately to windows that inherit it. Available effects depend on Windows. |
| `language` | `"auto" \| "en" \| "zh"` | No | Use this language in new component dialogs. `auto` follows the Windows display language. Restart to update cached labels. |
| `rememberPosition` | `boolean` | No | Save and restore the main window position and size. Applies immediately. |
| `backgroundMode` | `boolean` | No | Keep WebView2 running when another user interface is active. Takes effect after a restart. |
| `restoreVisibility` | `boolean` | No | In background mode, restore the previous window visibility at the next startup. This setting alone requires no restart prompt. |
| `minimizeToTray` | `boolean` | No | Hide the main window in the tray on minimize. Applies immediately if the theme has created a tray icon. |
| `closeToTray` | `boolean` | No | Hide the main window in the tray on close. Applies immediately if the theme has created a tray icon. |
| `taskbarButtons` | `boolean` | No | Show the built-in playback controls on the taskbar thumbnail after a restart. Custom theme buttons are unaffected. |
| `taskbarProgress` | `boolean` | No | Show playback progress on the taskbar immediately when the track length is known. |
| `relayCtrl` | `boolean` | No | Forward Ctrl combinations to matching foobar2000 shortcuts from the next keypress while the page has focus. |
| `relayAlt` | `boolean` | No | Forward Alt combinations to matching foobar2000 shortcuts from the next keypress while the page has focus. |
| `relayWin` | `boolean` | No | Forward Windows key combinations to matching foobar2000 shortcuts from the next keypress while the page has focus. |
| `relayFKeys` | `boolean` | No | Forward F1–F24 and their combinations to foobar2000 from the next keypress while the page has focus. Reserved keys stay with the component. |
| `relayMedia` | `boolean` | No | Forward media keys to foobar2000 from the next keypress while the page has focus. Windows may also deliver the same command. |
| `relayBare` | `boolean` | No | Forward other keys such as Space and the arrow keys to foobar2000 from the next keypress, outside text fields. |
| `preheat` | `boolean` | No | Prepare the WebView2 environment at startup to shorten the wait for the first page. Takes effect after a restart. |
| `deepSuspend` | `boolean` | No | Suspend scripts while the main window is hidden unless a keep-alive policy applies. Checked when the window is next hidden or restored. |
| `zoomPercent` | `integer` | No | Set the default content zoom from 50% to 200% in steps of 25 percentage points. Applies immediately except in WebViews where the theme set the zoom. Between `50` and `200` inclusive. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `changed` | `string[]` | Keys changed by this call. An empty list means nothing was written. |
| `restartRequired` | `string[]` | All keys that still differ from their startup values and require a restart. Restoring a startup value removes its key. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

Pass the keys directly. As with other optional parameters, the host treats `null` as omitted. An empty object or a request that matches the saved values returns `changed: []`. When a saved value changes, every window and panel receives one [`prefs:changed`](./events.md#prefs-changed) event, including the caller. Applying changes in Preferences also triggers the event.

| Code | What happens |
| --- | --- |
| `INVALID_PARAMS` | An unknown key, wrong type, unsupported enum value or invalid zoom level prevents the entire write. |
| `OPERATION_FAILED` | The write stopped at `details.key`. The host keeps the keys in `details.written`, refreshes the affected windows and sends the change event for those keys. Read the saved values again before retrying. |

Use [`webview.setTemplate`](./webview.md#webview-settemplate) for the template and [`window.setDevServerConfig`](./window.md#window-setdevserverconfig) for the development server. Developer tools, remote debugging and its port, local network access, plain HTTP and invalid TLS certificates are outside `prefs`. Use [`misc.showPreferences`](./misc.md#misc-showpreferences) to open the appropriate preferences page.

```js
const result = await fb2k.invoke('prefs.set', { zoomPercent: 125 });
if (result.success === false) console.warn(result.code, result.details);
```
