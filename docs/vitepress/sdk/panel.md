# fb.panel Panel Configuration

`fb.panel` reads and updates configuration for the current WebView panel.

## getConfig()

Signature: `fb.panel.getConfig(): Promise<PanelGetConfigResponse>`

The response's `config` field is a `PanelConfig` (also exported as `PanelConfigShape`) with `panelName`, `templateName`, `edgeStyle`, `urlOverride`, `transparentBackground`, `grabFocus`, `enableDragDrop`, and `enableDevTools`. On a standalone window, which has no panel, the call fails with `code: 'NOT_FOUND'`.

```javascript
const res = await fb.panel.getConfig();
if (res.success === false) throw new Error(res.error);
const { config } = res;
```

## setConfig(options)

Signature: `fb.panel.setConfig(options: PanelSetConfigParams): Promise<PanelSetConfigResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `options.panelName` | `string` | No | Panel name |
| `options.transparentBackground` | `boolean` | No | Whether the panel background is transparent |
| `options.grabFocus` | `boolean` | No | Acquire the selection holder and send focus events when the panel gains focus |
| `options.enableDragDrop` | `boolean` | No | Whether drag-and-drop is enabled |

Only these four keys can be set from a page; omitted keys keep their value, and the other `PanelConfig` fields change only through the panel's settings dialog. The response's `changed` tells whether any field actually changed.

```javascript
const result = await fb.panel.setConfig({
	panelName: 'Library',
	transparentBackground: true,
	enableDragDrop: true,
});
```

## getColours()

Signature: `fb.panel.getColours(): Promise<PanelGetColoursResponse>`

Reports the current colours of the Default UI or Columns UI host that holds the panel. The response has `host` (`'dui'` or `'cui'`), `darkMode`, and `colours`, a `HostColours` whose values are `#RRGGBB` strings. `text`, `background`, and `selectionBackground` are always present; the other keys exist on only one host, as [HostColours](../reference/types.md#hostcolours) lists. On a standalone window the call fails with `code: 'NOT_FOUND'`.

When the host's colours or dark mode change, `ui:coloursChanged` delivers the new scheme with the same fields.

```javascript
const apply = ({ colours }) => {
	document.documentElement.style.setProperty('--host-text', colours.text);
	document.documentElement.style.setProperty('--host-bg', colours.background);
};
const res = await fb.panel.getColours();
if (res.success) apply(res);
fb.on('ui:coloursChanged', apply);
```

## Events

Panel lifecycle and configuration changes use the `panel:*` event family. Subscribe through `fb.on()`:

- `panel:configChanged` — `PanelConfigChangedPayload`
- `panel:focus` and `panel:blur` — empty payload `{}`, only with `grabFocus` enabled
- `panel:initialized` — `{ mode, panelMode, windowId }` once the WebView is ready. This can precede subscription, so read `fb.ui.getMode()` at startup.
- `panel:visibilityChanged` — `{ visible }` in Default UI only

```javascript
const off = fb.on('panel:configChanged', (config) => {
	console.log(config.panelName, config.transparentBackground);
});

off();
```
