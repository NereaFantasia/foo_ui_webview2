# 首选项 API

主题可以直接读写 WebView2 UI 的 18 项全局设置（v2.5.0+）。主窗口、弹窗、DUI 和 CUI 面板都能调用，无需传入 `windowId`。没有对应窗口时，宿主仍保存设置，窗口创建后再读取。使用 SDK 的主题可参阅 [`fb.prefs`](../sdk/prefs.md)。

## prefs

### prefs.get

<!-- api-schema:begin prefs.get -->
读取所有窗口和面板共用的组件首选项。结果只含保存值，不含临时设置

无参数。

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `values` | `PrefsValues` | 当前保存值，包含等待重启生效的改动 |
| `values.backdrop` | `"none" \| "mica" \| "mica-alt" \| "acrylic" \| "tabbed"` | 立即更新沿用默认背景的窗口。可用效果取决于 Windows 版本 |
| `values.language` | `"auto" \| "en" \| "zh"` | 新打开的组件对话框使用此语言。`auto` 跟随 Windows 显示语言。已缓存的名称在重启后更新 |
| `values.rememberPosition` | `boolean` | 记住主窗口的位置和大小，供下次打开时恢复。立即生效 |
| `values.backgroundMode` | `boolean` | 使用其他用户界面时仍运行 WebView2。重启后生效 |
| `values.restoreVisibility` | `boolean` | 启用后台模式时，下次启动恢复后台窗口上次的显示或隐藏状态。单独修改此项不提示重启 |
| `values.minimizeToTray` | `boolean` | 最小化时将主窗口隐藏到托盘。主题已创建托盘图标时立即生效 |
| `values.closeToTray` | `boolean` | 关闭时将主窗口隐藏到托盘。主题已创建托盘图标时立即生效 |
| `values.taskbarButtons` | `boolean` | 重启后在任务栏缩略图上显示内置播放按钮。主题自定义的按钮不受影响 |
| `values.taskbarProgress` | `boolean` | 曲目时长已知时，在任务栏按钮上显示播放进度。立即生效 |
| `values.relayCtrl` | `boolean` | 页面有焦点时，将 Ctrl 组合键转发给匹配的 foobar2000 快捷键。从下次按键起生效 |
| `values.relayAlt` | `boolean` | 页面有焦点时，将 Alt 组合键转发给匹配的 foobar2000 快捷键。从下次按键起生效 |
| `values.relayWin` | `boolean` | 页面有焦点时，将 Win 组合键转发给匹配的 foobar2000 快捷键。从下次按键起生效 |
| `values.relayFKeys` | `boolean` | 页面有焦点时，将 F1 至 F24 及其组合键转发给 foobar2000，组件保留的按键除外。从下次按键起生效 |
| `values.relayMedia` | `boolean` | 页面有焦点时，将媒体键转发给 foobar2000。从下次按键起生效。Windows 也可能发送同一命令，导致重复执行 |
| `values.relayBare` | `boolean` | 在文本框外，将空格、方向键等其他按键转发给 foobar2000。从下次按键起生效 |
| `values.preheat` | `boolean` | 启动时预先创建 WebView2 环境，缩短首次打开页面的等待时间。重启后生效 |
| `values.deepSuspend` | `boolean` | 主窗口隐藏时暂停页面脚本，保活期间除外。下次隐藏或恢复窗口时读取 |
| `values.zoomPercent` | `integer` | 默认内容缩放比例为 50% 至 200%，每档相差 25 个百分点。立即生效，主题已单独设置缩放的 WebView 除外 |
| `restartRequired` | `string[]` | 所有与启动值不同且需要重启的键。改回启动值后移除对应的键 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

`restartRequired` 以本次启动时的值为准。只有 `language`、`backgroundMode`、`taskbarButtons`、`preheat` 可能列入其中。`restoreVisibility` 在下次启动时读取，单独修改它不会提示重启。

```js
const result = await fb2k.invoke('prefs.get');
if (result.success) console.log(result.values.zoomPercent, result.restartRequired);
```

### prefs.set

<!-- api-schema:begin prefs.set -->
只保存传入的设置。宿主在写入前校验整批参数，跳过与保存值相同的项

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `backdrop` | `"none" \| "mica" \| "mica-alt" \| "acrylic" \| "tabbed"` | 否 | 立即更新沿用默认背景的窗口。可用效果取决于 Windows 版本 |
| `language` | `"auto" \| "en" \| "zh"` | 否 | 新打开的组件对话框使用此语言。`auto` 跟随 Windows 显示语言。已缓存的名称在重启后更新 |
| `rememberPosition` | `boolean` | 否 | 记住主窗口的位置和大小，供下次打开时恢复。立即生效 |
| `backgroundMode` | `boolean` | 否 | 使用其他用户界面时仍运行 WebView2。重启后生效 |
| `restoreVisibility` | `boolean` | 否 | 启用后台模式时，下次启动恢复后台窗口上次的显示或隐藏状态。单独修改此项不提示重启 |
| `minimizeToTray` | `boolean` | 否 | 最小化时将主窗口隐藏到托盘。主题已创建托盘图标时立即生效 |
| `closeToTray` | `boolean` | 否 | 关闭时将主窗口隐藏到托盘。主题已创建托盘图标时立即生效 |
| `taskbarButtons` | `boolean` | 否 | 重启后在任务栏缩略图上显示内置播放按钮。主题自定义的按钮不受影响 |
| `taskbarProgress` | `boolean` | 否 | 曲目时长已知时，在任务栏按钮上显示播放进度。立即生效 |
| `relayCtrl` | `boolean` | 否 | 页面有焦点时，将 Ctrl 组合键转发给匹配的 foobar2000 快捷键。从下次按键起生效 |
| `relayAlt` | `boolean` | 否 | 页面有焦点时，将 Alt 组合键转发给匹配的 foobar2000 快捷键。从下次按键起生效 |
| `relayWin` | `boolean` | 否 | 页面有焦点时，将 Win 组合键转发给匹配的 foobar2000 快捷键。从下次按键起生效 |
| `relayFKeys` | `boolean` | 否 | 页面有焦点时，将 F1 至 F24 及其组合键转发给 foobar2000，组件保留的按键除外。从下次按键起生效 |
| `relayMedia` | `boolean` | 否 | 页面有焦点时，将媒体键转发给 foobar2000。从下次按键起生效。Windows 也可能发送同一命令，导致重复执行 |
| `relayBare` | `boolean` | 否 | 在文本框外，将空格、方向键等其他按键转发给 foobar2000。从下次按键起生效 |
| `preheat` | `boolean` | 否 | 启动时预先创建 WebView2 环境，缩短首次打开页面的等待时间。重启后生效 |
| `deepSuspend` | `boolean` | 否 | 主窗口隐藏时暂停页面脚本，保活期间除外。下次隐藏或恢复窗口时读取 |
| `zoomPercent` | `integer` | 否 | 默认内容缩放比例为 50% 至 200%，每档相差 25 个百分点。立即生效，主题已单独设置缩放的 WebView 除外。取值 `50` 到 `200`（含端点）。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `changed` | `string[]` | 本次调用实际更改的键。空数组表示没有写入任何设置 |
| `restartRequired` | `string[]` | 所有与启动值不同且需要重启的键。改回启动值后移除对应的键 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

直接传入要修改的键。与其他可选参数一样，`null` 表示省略该键。传入空对象或重复保存相同值时，均返回 `changed: []`。保存值发生变化时，所有窗口和面板各收到一次 [`prefs:changed`](./events.md#prefs-changed)，包括发起调用的页面。首选项页的“应用”也会触发此事件。

| 错误码 | 处理方式 |
| --- | --- |
| `INVALID_PARAMS` | 键未声明、类型或枚举值错误，或缩放档位无效。整批设置均未写入。 |
| `OPERATION_FAILED` | 写入在 `details.key` 处中断。`details.written` 列出的项已经保存，照常刷新并通知。重新读取保存值后再试。 |

模板和开发服务器分别使用 [`webview.setTemplate`](./webview.md#webview-settemplate) 和 [`window.setDevServerConfig`](./window.md#window-setdevserverconfig)。开发者工具、远程调试开关和端口、本地网络访问、明文 HTTP 与无效 TLS 证书均不属于 `prefs`。可用 [`misc.showPreferences`](./misc.md#misc-showpreferences) 打开相应的首选项页。

```js
const result = await fb2k.invoke('prefs.set', { zoomPercent: 125 });
if (result.success === false) console.warn(result.code, result.details);
```
