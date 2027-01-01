# fb.http HTTP 请求

`fb.http` 由宿主进程发出请求，因此不受 WebView2 的 CORS 规则限制。只允许 `http` 和 `https` URL；请求本地或私有网络地址会以 `PERMISSION_DENIED` 失败，除非宿主的高级设置允许。`fetch()` 还可访问经 `requestLocalAccess()` 授权的环回端点。

## fetch(input, init?)

需要 2.4.0 或更高版本的组件和 [SDK](../how-to/load-sdk.md)。

签名：`fb.http.fetch(input: RequestInfo | URL, init?: HttpFetchInit): Promise<Response>`

宿主发送请求，SDK 返回原生 `Response`。流式响应收到响应头后即可通过 `response.body` 逐步读取内容。此方法可用作 OpenAI 等 SDK 的 `fetch` 选项。

在主题项目中运行 `npm install openai`。下例使用 [凭据 API](./credential.md#create-options) 保存在 `deepseek` 下的 `apiKey`。只在可信主题中使用用户自己提供的密钥。

```javascript @ts-nocheck
import OpenAI from 'openai';
import fb from 'foo-webview-sdk';

const saved = fb.unwrap(await fb.credential.get('deepseek'));
const apiKey = saved.fields?.apiKey;
if (!apiKey) throw new Error('请先保存 DeepSeek API 密钥');
const client = new OpenAI({
  apiKey,
  baseURL: 'https://api.deepseek.com',
  fetch: fb.http.fetch,
  dangerouslyAllowBrowser: true,
});
```

自己读取流：

```javascript
const response = await fb.http.fetch('https://api.example.com/v1/stream', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ stream: true }),
  fb2k: { idleTimeout: 600000 },
});
const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
for (;;) {
  const { value, done } = await reader.read();
  if (done) break;
  console.log(value);
}
```

与浏览器 `fetch` 的区别：

- 只允许 `http` 和 `https` URL。除非宿主高级设置允许本地网络，访问本机、私有网段与 `100.64.0.0/10` 的请求会失败。本机上的服务可经 [`requestLocalAccess()`](#requestlocalaccess-origin-reason) 获准。
- 除 `CONNECT`、`TRACE`、`TRACK` 以外，任何方法 token 都能发送，例如 WebDAV 的 `PROPFIND`。`PATCH` 与 `GET` 等标准方法一样转成大写。
- 请求体可以是字符串、`ArrayBuffer`、类型化数组、`Blob`、`URLSearchParams` 或 `FormData`。`ReadableStream` 请求体以 `TypeError` 拒绝。要发送文件而不读进页面，用 `init.fb2k.bodyFile`。
- `Cookie`、`User-Agent` 等请求头按给出的值发送。跨源重定向去掉 `Authorization`、`Proxy-Authorization`、`Cookie` 与 `Host`，从 HTTPS 重定向到 HTTP 一律拒绝。
- `response.headers.get('set-cookie')` 为 `null`，Cookie 用 `response.headers.getSetCookie()` 读取。
- `mode`、`credentials`、`cache`、`integrity`、`keepalive` 与 `referrer` 被忽略。`credentials` 管的是浏览器 Cookie，与 HTTP 认证无关。
- 宿主不向服务器自动发送当前 Windows 用户的凭据。

网络错误为 `TypeError`，其 `cause` 是带 `error` 与 `code` 的 `http:fetchEnd` 载荷。`init.signal` 触发时，SDK 取消请求，错误为信号的中止原因。失败或取消发生在 `fetch()` 兑现前，Promise 会拒绝，兑现后则在读取响应体时报错。页面导航或关闭时，宿主同样取消请求。

`init.fb2k` 放宿主选项。超时单位为毫秒，0 或负数表示不限。

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `connectTimeout` | `30000` | 每一跳从解析、连接到开始发送请求的时限 |
| `idleTimeout` | `300000` | 两次进展之间的时限，例如等待响应或等待下一段响应体 |
| `totalTimeout` | `0` | 整个请求的时限，包括排队等待的时间 |
| `maxBytes` | `104857600` | 可接受的响应体上限，单位字节 |
| `insecureTls` | `false` | 宿主设置同时允许时，接受无效证书 |
| `username` | | HTTP 认证的用户名 |
| `password` | | `username` 对应的密码 |
| `bodyFile` | | 作为请求体发送的文件 |
| `saveTo` | | 2xx 响应体写入的文件 |
| `onProgress` | | 发送 `bodyFile` 或写入 `saveTo` 期间调用，参数为 `{ phase, bytes, total }` |

给出 `username` 时，服务器返回要求 Negotiate、NTLM、Digest 或 Basic 认证的 401，宿主按此顺序择一应答一次并重发请求。再次返回 401，或者重定向到其他来源之后返回 401，都作为响应兑现。密码请存进 [`fb.credential`](./credential.md)，不要写在页面代码里。

`bodyFile` 与 `saveTo` 在磁盘与网络之间直接传输文件内容。使用 `bodyFile` 发送文件时，请在 `headers` 中设置 `Content-Type`。

`HEAD` 不接受 `saveTo`。指定 `saveTo` 后，宿主将 2xx 响应写入 `<saveTo>.part`，保存成功后才替换目标文件。用 `await response.arrayBuffer()` 等待保存完成，返回的缓冲区为空。状态码为 204 或 205 时，`response.body` 为 null，`fetch()` 本身会等待保存完成，保存失败时以 `TypeError` 拒绝。非 2xx 响应仍可照常读取。各项限制见 [`http.fetch`](../api/http.md#http-fetch)。

```javascript
const response = await fb.http.fetch('https://dav.example.com/music/album.flac', {
  fb2k: {
    saveTo: 'C:\\Music\\album.flac',
    onProgress: ({ bytes, total }) => console.log(bytes, total),
  },
});
if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
await response.arrayBuffer(); // 文件就位后兑现
```

## requestLocalAccess(origin, reason)

签名：`fb.http.requestLocalAccess(origin: string, reason: string): Promise<HttpRequestLocalAccessResponse>`

请用户允许本页面经 `fetch()` 访问本机上的服务，例如本地 AI 模型。端点已获准时立即兑现；否则宿主弹出对话框，以页面的原话显示 `reason`，用户作答后兑现 `granted`。获准的端点按模板名保存，开发服务器和 URL 页面则按来源共享，用户可在 首选项 > 显示 > WebView2 UI 中撤销。拒绝不会被记住。

`origin` 按页面请求地址的写法给出：`http://localhost:11434` 与 `http://127.0.0.1:11434` 是两个端点。

```javascript
const res = await fb.http.requestLocalAccess('http://127.0.0.1:11434', '与本机运行的 AI 模型对话');
if (res.success && res.granted) {
  const reply = await fb.http.fetch('http://127.0.0.1:11434/api/tags');
  console.log(await reply.json());
}
```

## get(url, options?)

签名：`fb.http.get(url: string, options?: HttpRequestOptions): Promise<HttpResponse | HttpBinaryResponse>`

派发 GET 请求。宿主默认异步执行请求，因此当前响应通常是 `{ success, requestId, async: true }`，最终响应通过 `http:response` 发出。传入 `{ async: false }` 可直接取得完整响应，也可以使用 `request()` 等待事件驱动结果。

```javascript
const response = await fb.http.get('https://api.example.com/data', { async: false });
```

## post(url, body?, options?)

签名：`fb.http.post(url: string, body?: JsonValue, options?: HttpRequestOptions): Promise<HttpResponse | HttpBinaryResponse>`

派发 POST 请求；字符串原样发送，对象和数组序列化为 JSON，其他值按空请求体发送。

```javascript
const receipt = await fb.http.post('https://api.example.com/submit', { title: 'test' });
if (receipt.success === false) throw new Error(receipt.error);
```

## put(url, body?, options?)

签名：`fb.http.put(url: string, body?: JsonValue, options?: HttpRequestOptions): Promise<HttpResponse | HttpBinaryResponse>`

发出 PUT 请求，请求体与选项的语义同 `post()`。

```javascript
await fb.http.put('https://api.example.com/items/42', { title: '新标题' });
```

## delete(url, body?, options?)

签名：`fb.http.delete(url: string, body?: JsonValue, options?: HttpRequestOptions): Promise<HttpResponse | HttpBinaryResponse>`

发出 DELETE 请求。可选的请求体是第二个位置参数。

```javascript
await fb.http.delete('https://api.example.com/items/42');
```

## patch(url, body?, options?)

签名：`fb.http.patch(url: string, body?: JsonValue, options?: HttpRequestOptions): Promise<HttpResponse | HttpBinaryResponse>`

发出 PATCH 请求，请求体与选项的语义同 `post()`。

```javascript
await fb.http.patch('https://api.example.com/items/42', { title: '新标题' });
```

## head(url, options?)

签名：`fb.http.head(url: string, options?: Omit<HttpRequestOptions, 'responseType'>): Promise<HttpHeadResponse>`

派发 HEAD 请求。与 `get()` 类似，请求默认异步执行；指定 `{ async: false }` 可直接获取完整响应，否则响应通过 `http:response` 事件送达。同步响应可能包含解析后的便利字段 `contentLength`。

```javascript
const res = await fb.http.head('https://example.com/file.zip', { async: false });
if (res.success === false) throw new Error(res.error);
console.log(res.status, res.contentLength);
```

## request(url, options?)

签名：`fb.http.request(url: string, options?: HttpRequestOptions): Promise<HttpGetSuccess | HttpBinarySuccess>`

::: warning 已弃用
请改用 [`fetch()`](#fetch-input-init)，它支持所有请求方法，并以流的形式读取响应体。`request()` 在 2.x 内照常可用。
:::

发起事件驱动的 GET 请求，等到对应的 `http:response` 事件到达后兑现；宿主同步返回的应答同样可以处理。`options.timeout` 只限制宿主上每个网络阶段的时长。收到异步回执后，SDK 等待事件的超时时长为 `options.timeout` 加 5000 毫秒，默认 35 秒。要自行设定这个上限，传 `options.signal`，例如为大响应或慢响应传 `AbortSignal.timeout(300000)`：此时不再使用客户端超时，信号触发时 SDK 取消宿主上的请求，并以信号的原因拒绝（2.3.0+）。SDK 在每条完成路径上都会移除事件监听并清除超时。

与其他方法不同，`request()` 仅在收到成功响应时 resolve，发生错误时一律 reject：若宿主同步返回错误，则抛出以 `error` 为消息的 `Error`；若通过 `http:response` 事件接收到失败，则将完整载荷附加在错误对象的 `response` 属性上；客户端看门狗超时同样触发 reject。

```javascript
try {
  const response = await fb.http.request('https://api.example.com/data');
  console.log(response.status, response.body);
} catch (err) {
  console.error('请求失败：', err);
}
```

## download(url, saveTo, options?)

签名：`fb.http.download(url: string, saveTo: string, options?: HttpDownloadOptions): Promise<HttpDownloadResponse>`

省略 `async` 时，SDK 会等待下载完成，返回 `status`、`bytesWritten` 和 `path` 或失败信封，不受桥接层 30 秒等待上限限制（2.3.0+）。宿主的连接和空闲超时默认为 60 秒，下载上限为 500 MiB。非 2xx 响应也可能替换目标文件，成功时仍须检查 `status`。传入 `{ async: true }` 后请先检查 `success`。准备阶段失败时没有回执。收到 `requestId` 后，用它匹配 `http:downloadComplete` 事件，获取最终结果。传入 `{ async: false }` 时，页面最多等待 30 秒。

```javascript
const receipt = await fb.http.download(
	'https://example.com/cover.jpg',
	'C:\\Covers\\cover.jpg',
	{ async: true }
);
```

## abort(requestId)

签名：`fb.http.abort(requestId: string): Promise<HttpAbortResponse>`

用回执中的 `requestId` 取消排队中或正在执行的异步请求或下载。排队中的请求无需等待工作线程空闲，即可通过完成事件报告 `CANCELLED`。请求已结束或 ID 不存在时，返回 `cancelled: false`。

```javascript
const receipt = await fb.http.download(
	'https://example.com/cover.jpg',
	'C:\\Covers\\cover.jpg',
	{ async: true }
);
if (receipt.success === false) throw new Error(receipt.error);
if (receipt.requestId) {
	await fb.http.abort(receipt.requestId);
}
```

## disableDefaultDownloadLogger()

签名：`fb.http.disableDefaultDownloadLogger(): void`

移除模块级默认日志器；该日志器会通过 `console.warn` 报告未取消的 `http:downloadComplete` 失败。不传 `async` 的下载不经它报告，失败由返回的 Promise 给出。此操作可重复调用。

```javascript
fb.http.disableDefaultDownloadLogger();
fb.on('http:downloadComplete', (e) => {
	if (e.success === false && !e.cancelled) console.error('下载失败：', e.error);
});
```

## 请求选项

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `headers` | `Record<string, string>` | 请求头 |
| `timeout` | `number` | 宿主超时，单位毫秒，默认 `30000` |
| `async` | `boolean` | 为 `true` 时异步派发；各请求方法默认为 `true` |
| `redirect` | `'follow' \| 'error' \| 'manual'` | 重定向策略，默认 `follow` |
| `responseType` | `'text' \| 'base64' \| 'arraybuffer' \| 'binary'` | 响应体的解码方式 |
| `insecureTls` | `boolean` | 请求跳过无效证书检查，宿主的高级设置也允许时才生效 |
| `signal` | `AbortSignal` | 仅 `request()` 使用：代替客户端超时，限制整个请求的时长（2.3.0+） |

指定 `arraybuffer` 或 `binary` 时，`request()` 和传入 `async: false` 的方法会把响应体解码为 `ArrayBuffer`。直接监听 `http:response` 时，`body` 仍为 Base64 字符串。携带凭据或个人数据的请求请勿启用 `insecureTls`。已弃用的 `verifyTls`、`sync` 选项，以及 `download()` 的 `requestId` 选项均已失效且不再传递给宿主。

## 事件

- `http:response` 携带回执中的 `requestId` 与结果：成功时包含 `status`、`headers`、`body`、`responseType`（HEAD 请求收到数值型 `Content-Length` 时另带 `contentLength`）；失败时包含 `error` 与 `code`（若被 `abort()` 取消，则包含 `cancelled: true`）。
- `http:fetchHead`、`http:fetchChunk`、`http:fetchEnd` 与 `http:fetchProgress` 承载 `fetch()` 的响应，由 `fetch()` 自行处理，见[事件](../api/events.md#http-fetchhead)。
- `http:downloadComplete` 携带 `requestId`：成功时包含 `status`、`bytesWritten`、`path`；失败时包含 `error` 与 `code`（若被 `abort()` 取消，则包含 `cancelled: true`）。
