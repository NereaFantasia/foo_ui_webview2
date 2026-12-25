# Panel API

Provides configuration inspection, runtime attribute updates, and lifecycle events for Default UI (DUI) and Columns UI (CUI) panels.

## panel

### panel.getConfig

<!-- api-schema:begin panel.getConfig -->
Report the configuration of the calling panel. A panel configuration exists only for a DUI element or a CUI panel; on a standalone window the call fails.

This method takes no parameters.

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `config` | `PanelConfig` | The configuration. |
| `config.panelName` | `string` | Display name of the panel. |
| `config.templateName` | `string` | Name of the page template the panel loads. |
| `config.edgeStyle` | `integer` | Edge style of the panel frame: `0` none, `1` sunken, `2` grey. |
| `config.urlOverride` | `string` | URL loaded instead of the template; empty when none. |
| `config.transparentBackground` | `boolean` | Whether the panel renders with a transparent background. |
| `config.grabFocus` | `boolean` | Whether a click gives the panel keyboard focus. |
| `config.enableDragDrop` | `boolean` | Whether files can be dropped onto the panel. |
| `config.enableDevTools` | `boolean` | Whether the developer tools are enabled. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
const result = await fb2k.invoke('panel.getConfig');
```

### panel.setConfig

<!-- api-schema:begin panel.setConfig -->
Change the calling panel's configuration. Only the keys below can be set from a page; omitted keys keep their value. The other fields change only through the panel's dialog. The change is saved with the panel's configuration, as a change made in the dialog is.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `panelName` | `string` | No | Display name of the panel. |
| `transparentBackground` | `boolean` | No | Whether the panel renders with a transparent background. |
| `grabFocus` | `boolean` | No | Whether a click gives the panel keyboard focus. |
| `enableDragDrop` | `boolean` | No | Whether files can be dropped onto the panel. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `changed` | `boolean` | Whether anything changed. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
await fb2k.invoke('panel.setConfig', { grabFocus: true });
```

::: warning Security and Permission Constraints
`enableDevTools`, `urlOverride`, and `templateName` govern template loading and debugging security. They can only be modified manually through the panel configuration dialog and cannot be dynamically overridden via API.
:::

### panel.getColours

<!-- api-schema:begin panel.getColours -->
Report the current colours of the host that holds the calling panel. On a standalone window the call fails with `NOT_FOUND`. `ui:coloursChanged` carries the same data when the colours change.

This method takes no parameters.

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `host` | `"dui" \| "cui"` | `dui` for a Default UI element, `cui` for a Columns UI panel. |
| `darkMode` | `boolean` | Whether the host's dark mode is on. Always `false` on Columns UI before 2.0. |
| `colours` | [HostColours](../reference/types.md#hostcolours) | The colours, each as `#RRGGBB`. Columns UI panels report the global colours. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
const res = await fb2k.invoke('panel.getColours');
if (res.success) {
  document.documentElement.style.setProperty('--host-text', res.colours.text);
}
fb2k.on('ui:coloursChanged', ({ colours }) => {
  document.documentElement.style.setProperty('--host-text', colours.text);
});
```

## Owner-family behavior and limits

- `panel.setConfig` changes only its documented panel fields.
