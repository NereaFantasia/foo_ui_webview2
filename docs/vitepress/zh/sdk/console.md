# fb.console 控制台

`fb.console` 读写 foobar2000 控制台的消息，与浏览器的全局 `console` 无关。

`log`、`warn` 和 `error` 会给消息加上各自的前缀。拼接后的消息为空时，以 `INVALID_PARAMS` 失败。`message` 之后的值依次接在同一行，用空格隔开：字符串照原样，其他 JSON 值（数字、布尔、`null`、数组、对象）写成 JSON 文本，与浏览器控制台一样。这时 SDK 把全部内容作为宿主的 `args` 发出，因为宿主只在没有 `message` 时才读 `args`。

## read(options?)

签名：`fb.console.read(options?: ConsoleReadParams): Promise<ConsoleReadResponse>`

从旧到新读取最近 1000 行。foobar2000 和其他组件写入的消息可能包含本机路径或网址。一次写入超过 300 行时，foobar2000 只提供最后 300 行。

传入 `{ after: lastSeq }` 可以补读新行。`after` 大于当前 `lastSeq` 时返回全部保留的行。清空控制台后，历史记录为空，序号继续递增，直到重启 foobar2000。各字段的含义和判断缺行的方法见 [`console.read`](../api/console.md#console-read)。

## onLines(handler)

签名：`fb.console.onLines(handler: (data: ConsoleLinesPayload) => void): () => void`

订阅 [`console:lines`](../api/events.md#console-lines)，返回取消订阅的函数。首次调用 `read()` 后，宿主才开始向所有窗口发送事件。宿主收集 100 毫秒内写入的新行，每批最多 200 行。页面从挂起状态恢复后会按顺序收到事件。

不要在事件处理函数中再写入 foobar2000 控制台，页面自身写入的消息也会触发事件。同时使用读取结果和事件时，可按 `seq` 去重。

```javascript
const initial = await fb.console.read();
if (initial.success === false) throw new Error(initial.error);
let lastSeq = initial.lastSeq;
const off = fb.console.onLines(({ lines }) => {
    for (const line of lines) {
        if (line.seq <= lastSeq) continue;
        document.getElementById('latest')?.replaceChildren(line.text);
        lastSeq = line.seq;
    }
});
window.addEventListener('pagehide', off, { once: true });
```

## error(message, ...args)

签名：`fb.console.error(message: string, ...args: NonNullable<ConsoleErrorParams['args']>): Promise<ConsoleErrorResponse>`

写一行错误级消息，前缀 `[WebView][ERROR]`。

```javascript
await fb.console.error('Artwork loading failed');
```

## log(message, ...args)

签名：`fb.console.log(message: string, ...args: NonNullable<ConsoleLogParams['args']>): Promise<ConsoleLogResponse>`

写一行普通消息，前缀 `[WebView]`。

```javascript
await fb.console.log('Theme initialized');

// 写出：[WebView] Loaded 42 tracks {"view":"albums"}
const r = await fb.console.log('Loaded', 42, 'tracks', { view: 'albums' });
if (r.success === false) {
    console.warn('console.log failed:', r.error);
}
```

## warn(message, ...args)

签名：`fb.console.warn(message: string, ...args: NonNullable<ConsoleWarnParams['args']>): Promise<ConsoleWarnResponse>`

写一行警告级消息，前缀 `[WebView][WARN]`。

```javascript
await fb.console.warn('Using fallback artwork');
await fb.console.warn('Cover missing for', 'C:\\Music\\a.flac');
```
