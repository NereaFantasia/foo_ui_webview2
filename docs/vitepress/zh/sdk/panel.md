# fb.panel 面板配置

`fb.panel` 读取和修改当前 WebView 面板的配置。

## getConfig()

签名：`fb.panel.getConfig(): Promise<PanelGetConfigResponse>`

响应的 `config` 字段是 `PanelConfig`（也以 `PanelConfigShape` 导出），含 `panelName`、`templateName`、`edgeStyle`、`urlOverride`、`transparentBackground`、`grabFocus`、`enableDragDrop` 与 `enableDevTools`。独立窗口没有面板，调用以 `code: 'NOT_FOUND'` 失败。

```javascript
const res = await fb.panel.getConfig();
if (res.success === false) throw new Error(res.error);
const { config } = res;
```

## setConfig(options)

签名：`fb.panel.setConfig(options: PanelSetConfigParams): Promise<PanelSetConfigResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `options.panelName` | `string` | 否 | 面板显示名 |
| `options.transparentBackground` | `boolean` | 否 | 面板是否透明背景 |
| `options.grabFocus` | `boolean` | 否 | 面板获得焦点时是否接管选区并发送焦点事件 |
| `options.enableDragDrop` | `boolean` | 否 | 是否允许拖放到面板 |

页面只能改这四个键，省略的键保持原值；`PanelConfig` 的其余字段只能经面板的设置对话框修改。响应里的 `changed` 表示是否真有字段改动。

```javascript
const result = await fb.panel.setConfig({
	panelName: 'Library',
	transparentBackground: true,
	enableDragDrop: true,
});
```

## getColours()

签名：`fb.panel.getColours(): Promise<PanelGetColoursResponse>`

获取面板所在 Default UI 或 Columns UI 宿主的当前配色。返回 `host`（`'dui'` 或 `'cui'`）、`darkMode` 与 `colours`。`colours` 是 `HostColours`，各值都是 `#RRGGBB` 字符串。`text`、`background` 与 `selectionBackground` 始终存在，其余键只在一种宿主上存在，见 [HostColours](../reference/types.md#hostcolours)。在独立窗口中调用以 `code: 'NOT_FOUND'` 失败。

宿主的配色或深色模式变更时，`ui:coloursChanged` 的载荷是变更后的配色，字段与返回值相同。

```javascript
const apply = ({ colours }) => {
	document.documentElement.style.setProperty('--host-text', colours.text);
	document.documentElement.style.setProperty('--host-bg', colours.background);
};
const res = await fb.panel.getColours();
if (res.success) apply(res);
fb.on('ui:coloursChanged', apply);
```

## 事件

面板生命周期与配置变化使用 `panel:*` 事件族，并通过 `fb.on()` 订阅：

- `panel:configChanged` — `PanelConfigChangedPayload`
- `panel:focus` 与 `panel:blur` — 仅在启用 `grabFocus` 时发送，载荷为空对象 `{}`
- `panel:initialized` — WebView 就绪时发送一次 `{ mode, panelMode, windowId }`，可能早于订阅，启动时请调用 `fb.ui.getMode()`
- `panel:visibilityChanged` — 仅 Default UI 面板发送 `{ visible }`

```javascript
const off = fb.on('panel:configChanged', (config) => {
	console.log(config.panelName, config.transparentBackground);
});

off();
```
