# fb.misc 杂项工具

`fb.misc` 汇聚 foobar2000 宿主环境控制与路径查询接口：包含安装目录、配置目录与组件目录获取，控制台、首选项与媒体库搜索原生窗口唤起，系统弹窗提示，以及宿主进程的重启与退出控制。

## exit()

签名：`fb.misc.exit(): Promise<MiscExitResponse>`

请求 foobar2000 宿主主进程正常退出。

```javascript
const res = await fb.misc.exit();
if (res.success === false) throw new Error(res.error);
```

## getComponentPath()

签名：`fb.misc.getComponentPath(): Promise<MiscGetComponentPathResponse>`

返回组件 DLL 文件所在目录的绝对路径，赋值于 `path` 字段。`value` 字段包含相同路径，作为向后兼容保留。

```javascript
const r = await fb.misc.getComponentPath();
if (r.success === false) throw new Error(r.error);
console.log(r.path); // 组件目录
```

## getFoobarPath()

签名：`fb.misc.getFoobarPath(): Promise<MiscGetFoobarPathResponse>`

返回 foobar2000 应用程序安装目录的绝对路径，赋值于 `path` 与 `value` 字段。

```javascript
const res = await fb.misc.getFoobarPath();
if (res.success === false) throw new Error(res.error);
const { path } = res;
```

## getProfilePath()

签名：`fb.misc.getProfilePath(): Promise<MiscGetProfilePathResponse>`

返回 foobar2000 用户配置目录（Profile 目录，存放配置文件与用户组件）的绝对路径，赋值于 `path` 与 `value` 字段。

```javascript
const res = await fb.misc.getProfilePath();
if (res.success === false) throw new Error(res.error);
const { path } = res;
```

## restart()

签名：`fb.misc.restart(): Promise<MiscRestartResponse>`

请求 foobar2000 宿主主进程重启。

```javascript
await fb.misc.restart();
```

## showConsole()

签名：`fb.misc.showConsole(): Promise<MiscShowConsoleResponse>`

打开 foobar2000 原生控制台窗口。若需向控制台输出日志文本，请使用 [fb.console](./console.md)。

```javascript
await fb.misc.showConsole();
```

## showLibrarySearch(query?)

签名：`fb.misc.showLibrarySearch(query?: string): Promise<MiscShowLibrarySearchResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `query` | `string` | 否 | 预填充至媒体库搜索输入框的查询表达式；空字符串或省略时显示空白搜索框 |

打开 foobar2000 媒体库搜索原生窗口。响应对象中的 `query` 字段记录窗口初始化时应用的实际查询表达式。

```javascript
await fb.misc.showLibrarySearch('artist IS Beatles');
```

## showPopupMessage(message, title?)

签名：`fb.misc.showPopupMessage(message: string, title?: string): Promise<MiscShowPopupMessageResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `message` | `string` | 是 | 对话框正文内容；不可为空字符串 |
| `title` | `string` | 否 | 对话框标题栏文本；空字符串或省略时缺省为 `"Message"` |

弹出 foobar2000 原生消息提示对话框。该方法在对话框成功创建弹出后立即返回，不阻塞等待用户关闭；若 `message` 为空字符串，操作以 `INVALID_PARAMS` 错误拒绝。

```javascript
await fb.misc.showPopupMessage('操作完成', '提示');
```

## showPreferences(options?) {#showpreferences}

签名：`fb.misc.showPreferences(options?: MiscShowPreferencesParams): Promise<MiscShowPreferencesResponse>`

不传参数时执行 foobar2000 的标准首选项命令。可以直接将 `fb.misc.showPreferences` 用作点击回调。

要打开指定页面（v2.5.0+），传入含花括号的 `guid`。可用 [`fb.config.getPreferencesPages()`](./config.md#getpreferencespages) 列出已注册的页与分支，或从 [`fb.config.getPreferencesStandardGuids()`](./config.md#getpreferencesstandardguids) 取得“播放”“输出”等内置页面的标识。GUID 格式错误时返回 `INVALID_PARAMS`，未注册时返回 `NOT_FOUND`。

调用成功表示宿主已收到打开请求，无需等用户关闭对话框。分支只用于组织子页，foobar2000 可能不会显示它。需要定位到具体设置时，请选择 `isBranch` 不为 `true` 的页面。

```javascript
await fb.misc.showPreferences();
```

### 组件首选项页 GUID {#component-preference-pages}

以下 GUID 标识首选项页。切换显示语言后仍可使用同一 GUID。

| 页 | GUID |
| --- | --- |
| 总览（WebView2 UI） | `{B7E8F3A1-4C5D-2E9F-8A1B-6C7D8E9F0A2B}` |
| 窗口 | `{6B183CC5-7F46-49AD-A382-9D2087C5C64E}` |
| 性能 | `{660F36C1-92C8-4792-9140-2B8D46E38DEF}` |
| 开发者 | `{4D357687-5AB8-4CEE-8942-6DCFA6669ABA}` |

```js
fb.unwrap(await fb.misc.showPreferences({
    guid: '{660F36C1-92C8-4792-9140-2B8D46E38DEF}',
}));
```
