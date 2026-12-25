# HTTP API

提供基于 WinHTTP 的网络请求能力，支持 GET、POST、PUT、DELETE、PATCH、HEAD、流式响应、文件下载及任务中止控制。新代码建议使用 `http.fetch`，经 SDK 的 [`fb.http.fetch`](../sdk/http.md#fetch-input-init) 调用。

::: warning 安全限制

- 仅允许 `http://` 和 `https://` 协议
- 默认禁止访问内网地址（SSRF 防护），包括 IPv4/IPv6 私有地址
- **重定向安全**: 每次重定向跳转都会重新检查 SSRF 规则，最多 10 次跳转
- 单次响应体上限 100MB，单次下载上限 500MB
- 最多同时执行 10 个请求（含下载与 `async: false` 的调用），其余请求排队；已有 64 个请求在排队时，新请求以 `OPERATION_FAILED` 失败。`http.fetch` 单独计数：同时执行 16 个，排队 64 个
- TLS 连接失败时返回详细诊断信息
- 可在 foobar2000 高级设置中启用相应选项，允许访问本机与局域网地址；页面无法修改这一选项
- 建议仅用于访问可信的外部 API

:::

## 自定义 User-Agent

传入 `headers: { 'User-Agent': 'MyTheme/1.0' }` 即可标识自己的主题，适用于 GET、POST、PUT、DELETE、PATCH、HEAD 和下载。不指定时，宿主发送 `foo_ui_webview2/<版本号> (WinHTTP)`，版本号是组件的版本。

自定义请求头仅用于首次请求。重定向后不再携带，`User-Agent` 也恢复为宿主默认值。如果服务要求每次请求都使用你的 User-Agent，应直接请求最终 URL。

## 共享请求选项

`http.get`、`http.post`、`http.put`、`http.delete`、`http.patch` 的参数相同，只是后四个多一个 `body`；`http.head` 没有 `responseType`，`http.download` 另有 `saveTo`，默认同步、超时 60000 毫秒。各方法的参数表见下文，下面两项需要额外说明。

### HTTP 方法支持矩阵

| 方法 | 请求体 body | 响应体 body | 默认超时 | 说明 |
| --- | --- | --- | --- | --- |
| `http.get` | 否 | 是 | 30000 ms | 标准 GET 请求 |
| `http.post` | 是 | 是 | 30000 ms | 支持字符串或 JSON 对象/数组 |
| `http.put` | 是 | 是 | 30000 ms | 替换目标资源 |
| `http.delete` | 是（可选） | 是 | 30000 ms | 删除目标资源 |
| `http.patch` | 是 | 是 | 30000 ms | 部分修改目标资源 |
| `http.head` | 否 | 仅响应头 | 30000 ms | 无 `responseType`，可返回 `contentLength` |
| `http.download` | 否 | 写入文件 | 60000 ms | 保存至 `saveTo` 路径，默认同步执行 |

### responseType 取值

| 取值 | body 字段类型（C++ 原始返回） | SDK facade 自动解码后的类型 |
| --- | --- | --- |
| `text` | UTF-8 字符串 | `string` |
| `base64` | base64 字符串 | `string` |
| `arraybuffer` | base64 字符串（host 内部传输） | `ArrayBuffer`（SDK 自动 base64 → ArrayBuffer） |
| `binary` | base64 字符串（`arraybuffer` 别名） | `ArrayBuffer`（同上） |

::: tip 二进制响应建议
通过 SDK facade 调用 `fb.http.get(url, { responseType: 'arraybuffer' })` 时返回值的 `body` 已是 `ArrayBuffer`，无需手动 base64 解码。直接用 `bridge.invoke('http.get', ...)` 时 `body` 仍为 base64 字符串，需要主题侧自行解码。
:::

### insecureTls：跳过 TLS 校验（双层门禁）

某些场景需要访问自签证书或证书已过期的 https 服务（局域网仪表盘、本地 Plex/Jellyfin、自建 Lidarr）。`insecureTls: true` 跳过 WinHTTP 的证书校验，但**必须同时满足两层条件**才生效：

1. **全局开关 ON**：foobar2000 高级设置 `Tools → WebView UI → HTTP Security → Allow self-signed / invalid TLS certificates`（默认 OFF）
2. **每请求 opt-in**：调用时显式传 `insecureTls: true`

任一条件不满足时，WinHTTP 仍执行严格 TLS 校验。这是有意为之 —— 全局开关让用户对 host 具有最终控制，per-request flag 防止一次配置后所有请求长期裸奔。

::: warning 安全风险
启用此选项会跳过所有证书校验（包括过期、域名不匹配、未知 CA）。仅在以下场景使用：

- 访问内网受控的自签证书服务
- 调试本地开发环境
- **绝对禁止**对公网 https 流量启用 — 等同于关闭 https 防中间人保护

更安全的替代方案：把目标 CA 加入系统受信任根证书。
:::

```javascript
// 启用前请先打开高级设置全局开关，否则此请求仍会被严格校验
const result = await fb2k.invoke('http.get', {
    url: 'https://192.168.1.100:8096/Status',
    insecureTls: true,
    timeout: 5000
});
```

### http.get

<!-- api-schema:begin http.get -->
发送 HTTP GET 请求（默认立即返回回执并通过携带相同 requestId 的 http:response 事件异步回送响应；传 async: false 时宿主阻塞至收到响应后直接返回；除非宿主高级设置明确允许，否则请求本地或局域网私有地址将以 PERMISSION_DENIED 拒绝，每次重定向均会重新校验）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `url` | `string` | 是 | 目标请求 URL（仅支持 http 与 https 协议）。不能为空。 |
| `headers` | `Record<string, string>` | 否 | 自定义 HTTP 请求头（User-Agent 可覆盖首次请求的宿主默认值；键名或键值包含换行符的请求头将被直接丢弃；发生重定向后将丢弃全部自定义头并恢复 User-Agent 为宿主默认值） |
| `timeout` | `integer` | 否 | 域名解析、建立连接、发送数据与接收响应各自的超时时间（单位毫秒；传入 0 或负数保留 WinHTTP 默认值）。默认 `30000`。 |
| `async` | `boolean` | 否 | 是否以异步模式执行（默认 true，立即返回任务回执并通过 http:response 派发响应；传 false 时阻塞当前调用至接收到响应，fb2k.invoke() 最多等待 30 秒）。默认 `true`。 |
| `redirect` | `"follow" \| "error" \| "manual"` | 否 | 重定向处理策略（follow 最多自动跟随 10 次重定向；error 在遇到重定向时以 OPERATION_FAILED 报错；manual 原样返回重定向响应）。默认 `"follow"`。 |
| `responseType` | `"text" \| "base64" \| "arraybuffer" \| "binary"` | 否 | 响应体数据格式（text 返回纯文本；base64 及其别名 arraybuffer、binary 返回 Base64 编码字符串）。默认 `"text"`。 |
| `insecureTls` | `boolean` | 否 | 是否接受无效或自签名 TLS 证书（仅在宿主高级设置中同时启用了不安全 TLS 选项时方可生效）。默认 `false`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `requestId` | `string` | 异步请求任务分配的唯一标识符 requestId（仅在异步回执中提供，用于关联 http:response 或传给 http.abort） |
| `async` | `boolean` | 是否为异步任务回执（异步模式下固定为 true） |
| `status` | `integer` | HTTP 状态码（仅在同步请求完成时提供） |
| `headers` | `Record<string, string>` | 响应头键值对（键名保持服务器给出的大小写；重复响应头以最后出现的数值为准；仅在同步请求完成时提供） |
| `body` | `string` | 响应体内容（依据 responseType 格式化；仅在同步请求完成时提供） |
| `responseType` | `"text" \| "base64"` | 响应体内容的编码格式（text 或 base64；仅在同步请求完成时提供） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### http.post

<!-- api-schema:begin http.post -->
发送 HTTP POST 请求（其余参数行为与 http.get 一致）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `url` | `string` | 是 | 目标请求 URL（仅支持 http 与 https 协议）。不能为空。 |
| `body` | `any` | 否 | 请求体内容（字符串原样发送，对象或数组序列化为 JSON 文本发送，其余类型作为空请求体发送） |
| `headers` | `Record<string, string>` | 否 | 自定义 HTTP 请求头（User-Agent 可覆盖首次请求的宿主默认值；键名或键值包含换行符的请求头将被直接丢弃；发生重定向后将丢弃全部自定义头并恢复 User-Agent 为宿主默认值） |
| `timeout` | `integer` | 否 | 域名解析、建立连接、发送数据与接收响应各自的超时时间（单位毫秒；传入 0 或负数保留 WinHTTP 默认值）。默认 `30000`。 |
| `async` | `boolean` | 否 | 是否以异步模式执行（默认 true，立即返回任务回执并通过 http:response 派发响应；传 false 时阻塞当前调用至接收到响应，fb2k.invoke() 最多等待 30 秒）。默认 `true`。 |
| `redirect` | `"follow" \| "error" \| "manual"` | 否 | 重定向处理策略（follow 最多自动跟随 10 次重定向；error 在遇到重定向时以 OPERATION_FAILED 报错；manual 原样返回重定向响应）。默认 `"follow"`。 |
| `responseType` | `"text" \| "base64" \| "arraybuffer" \| "binary"` | 否 | 响应体数据格式（text 返回纯文本；base64 及其别名 arraybuffer、binary 返回 Base64 编码字符串）。默认 `"text"`。 |
| `insecureTls` | `boolean` | 否 | 是否接受无效或自签名 TLS 证书（仅在宿主高级设置中同时启用了不安全 TLS 选项时方可生效）。默认 `false`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `requestId` | `string` | 异步请求任务分配的唯一标识符 requestId（仅在异步回执中提供，用于关联 http:response 或传给 http.abort） |
| `async` | `boolean` | 是否为异步任务回执（异步模式下固定为 true） |
| `status` | `integer` | HTTP 状态码（仅在同步请求完成时提供） |
| `headers` | `Record<string, string>` | 响应头键值对（键名保持服务器给出的大小写；重复响应头以最后出现的数值为准；仅在同步请求完成时提供） |
| `body` | `string` | 响应体内容（依据 responseType 格式化；仅在同步请求完成时提供） |
| `responseType` | `"text" \| "base64"` | 响应体内容的编码格式（text 或 base64；仅在同步请求完成时提供） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### http.head

<!-- api-schema:begin http.head -->
发送 HTTP HEAD 请求（其余参数行为与 http.get 一致；响应体恒为空字符串，若服务器返回数字形式的 Content-Length 则同步附带 contentLength）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `url` | `string` | 是 | 目标请求 URL（仅支持 http 与 https 协议）。不能为空。 |
| `headers` | `Record<string, string>` | 否 | 自定义 HTTP 请求头（User-Agent 可覆盖首次请求的宿主默认值；键名或键值包含换行符的请求头将被直接丢弃；发生重定向后将丢弃全部自定义头并恢复 User-Agent 为宿主默认值） |
| `timeout` | `integer` | 否 | 域名解析、建立连接、发送数据与接收响应各自的超时时间（单位毫秒；传入 0 或负数保留 WinHTTP 默认值）。默认 `30000`。 |
| `async` | `boolean` | 否 | 是否以异步模式执行（默认 true，立即返回任务回执并通过 http:response 派发响应；传 false 时阻塞当前调用至接收到响应，fb2k.invoke() 最多等待 30 秒）。默认 `true`。 |
| `redirect` | `"follow" \| "error" \| "manual"` | 否 | 重定向处理策略（follow 最多自动跟随 10 次重定向；error 在遇到重定向时以 OPERATION_FAILED 报错；manual 原样返回重定向响应）。默认 `"follow"`。 |
| `insecureTls` | `boolean` | 否 | 是否接受无效或自签名 TLS 证书（仅在宿主高级设置中同时启用了不安全 TLS 选项时方可生效）。默认 `false`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `requestId` | `string` | 异步请求任务分配的唯一标识符 requestId（仅在异步回执中提供，用于关联 http:response 或传给 http.abort） |
| `async` | `boolean` | 是否为异步任务回执（异步模式下固定为 true） |
| `status` | `integer` | HTTP 状态码（仅在同步请求完成时提供） |
| `headers` | `Record<string, string>` | 响应头键值对（键名保持服务器给出的大小写；重复响应头以最后出现的数值为准；仅在同步请求完成时提供） |
| `body` | `string` | 响应体内容（HEAD 请求固定为空字符串；仅在同步请求完成时提供） |
| `responseType` | `"text" \| "base64"` | 响应体编码格式（HEAD 请求固定为 text；仅在同步请求完成时提供） |
| `contentLength` | `integer` | 数值形式的 Content-Length 响应头（仅在同步请求完成且服务端返回合法数字时提供） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### http.put

<!-- api-schema:begin http.put -->
发送 HTTP PUT 请求（其余参数行为与 http.get 一致）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `url` | `string` | 是 | 目标请求 URL（仅支持 http 与 https 协议）。不能为空。 |
| `body` | `any` | 否 | 请求体内容（字符串原样发送，对象或数组序列化为 JSON 文本发送，其余类型作为空请求体发送） |
| `headers` | `Record<string, string>` | 否 | 自定义 HTTP 请求头（User-Agent 可覆盖首次请求的宿主默认值；键名或键值包含换行符的请求头将被直接丢弃；发生重定向后将丢弃全部自定义头并恢复 User-Agent 为宿主默认值） |
| `timeout` | `integer` | 否 | 域名解析、建立连接、发送数据与接收响应各自的超时时间（单位毫秒；传入 0 或负数保留 WinHTTP 默认值）。默认 `30000`。 |
| `async` | `boolean` | 否 | 是否以异步模式执行（默认 true，立即返回任务回执并通过 http:response 派发响应；传 false 时阻塞当前调用至接收到响应，fb2k.invoke() 最多等待 30 秒）。默认 `true`。 |
| `redirect` | `"follow" \| "error" \| "manual"` | 否 | 重定向处理策略（follow 最多自动跟随 10 次重定向；error 在遇到重定向时以 OPERATION_FAILED 报错；manual 原样返回重定向响应）。默认 `"follow"`。 |
| `responseType` | `"text" \| "base64" \| "arraybuffer" \| "binary"` | 否 | 响应体数据格式（text 返回纯文本；base64 及其别名 arraybuffer、binary 返回 Base64 编码字符串）。默认 `"text"`。 |
| `insecureTls` | `boolean` | 否 | 是否接受无效或自签名 TLS 证书（仅在宿主高级设置中同时启用了不安全 TLS 选项时方可生效）。默认 `false`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `requestId` | `string` | 异步请求任务分配的唯一标识符 requestId（仅在异步回执中提供，用于关联 http:response 或传给 http.abort） |
| `async` | `boolean` | 是否为异步任务回执（异步模式下固定为 true） |
| `status` | `integer` | HTTP 状态码（仅在同步请求完成时提供） |
| `headers` | `Record<string, string>` | 响应头键值对（键名保持服务器给出的大小写；重复响应头以最后出现的数值为准；仅在同步请求完成时提供） |
| `body` | `string` | 响应体内容（依据 responseType 格式化；仅在同步请求完成时提供） |
| `responseType` | `"text" \| "base64"` | 响应体内容的编码格式（text 或 base64；仅在同步请求完成时提供） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### http.delete

<!-- api-schema:begin http.delete -->
发送 HTTP DELETE 请求（其余参数行为与 http.get 一致）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `url` | `string` | 是 | 目标请求 URL（仅支持 http 与 https 协议）。不能为空。 |
| `body` | `any` | 否 | 请求体内容（字符串原样发送，对象或数组序列化为 JSON 文本发送，其余类型作为空请求体发送） |
| `headers` | `Record<string, string>` | 否 | 自定义 HTTP 请求头（User-Agent 可覆盖首次请求的宿主默认值；键名或键值包含换行符的请求头将被直接丢弃；发生重定向后将丢弃全部自定义头并恢复 User-Agent 为宿主默认值） |
| `timeout` | `integer` | 否 | 域名解析、建立连接、发送数据与接收响应各自的超时时间（单位毫秒；传入 0 或负数保留 WinHTTP 默认值）。默认 `30000`。 |
| `async` | `boolean` | 否 | 是否以异步模式执行（默认 true，立即返回任务回执并通过 http:response 派发响应；传 false 时阻塞当前调用至接收到响应，fb2k.invoke() 最多等待 30 秒）。默认 `true`。 |
| `redirect` | `"follow" \| "error" \| "manual"` | 否 | 重定向处理策略（follow 最多自动跟随 10 次重定向；error 在遇到重定向时以 OPERATION_FAILED 报错；manual 原样返回重定向响应）。默认 `"follow"`。 |
| `responseType` | `"text" \| "base64" \| "arraybuffer" \| "binary"` | 否 | 响应体数据格式（text 返回纯文本；base64 及其别名 arraybuffer、binary 返回 Base64 编码字符串）。默认 `"text"`。 |
| `insecureTls` | `boolean` | 否 | 是否接受无效或自签名 TLS 证书（仅在宿主高级设置中同时启用了不安全 TLS 选项时方可生效）。默认 `false`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `requestId` | `string` | 异步请求任务分配的唯一标识符 requestId（仅在异步回执中提供，用于关联 http:response 或传给 http.abort） |
| `async` | `boolean` | 是否为异步任务回执（异步模式下固定为 true） |
| `status` | `integer` | HTTP 状态码（仅在同步请求完成时提供） |
| `headers` | `Record<string, string>` | 响应头键值对（键名保持服务器给出的大小写；重复响应头以最后出现的数值为准；仅在同步请求完成时提供） |
| `body` | `string` | 响应体内容（依据 responseType 格式化；仅在同步请求完成时提供） |
| `responseType` | `"text" \| "base64"` | 响应体内容的编码格式（text 或 base64；仅在同步请求完成时提供） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### http.patch

<!-- api-schema:begin http.patch -->
发送 HTTP PATCH 请求（其余参数行为与 http.get 一致）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `url` | `string` | 是 | 目标请求 URL（仅支持 http 与 https 协议）。不能为空。 |
| `body` | `any` | 否 | 请求体内容（字符串原样发送，对象或数组序列化为 JSON 文本发送，其余类型作为空请求体发送） |
| `headers` | `Record<string, string>` | 否 | 自定义 HTTP 请求头（User-Agent 可覆盖首次请求的宿主默认值；键名或键值包含换行符的请求头将被直接丢弃；发生重定向后将丢弃全部自定义头并恢复 User-Agent 为宿主默认值） |
| `timeout` | `integer` | 否 | 域名解析、建立连接、发送数据与接收响应各自的超时时间（单位毫秒；传入 0 或负数保留 WinHTTP 默认值）。默认 `30000`。 |
| `async` | `boolean` | 否 | 是否以异步模式执行（默认 true，立即返回任务回执并通过 http:response 派发响应；传 false 时阻塞当前调用至接收到响应，fb2k.invoke() 最多等待 30 秒）。默认 `true`。 |
| `redirect` | `"follow" \| "error" \| "manual"` | 否 | 重定向处理策略（follow 最多自动跟随 10 次重定向；error 在遇到重定向时以 OPERATION_FAILED 报错；manual 原样返回重定向响应）。默认 `"follow"`。 |
| `responseType` | `"text" \| "base64" \| "arraybuffer" \| "binary"` | 否 | 响应体数据格式（text 返回纯文本；base64 及其别名 arraybuffer、binary 返回 Base64 编码字符串）。默认 `"text"`。 |
| `insecureTls` | `boolean` | 否 | 是否接受无效或自签名 TLS 证书（仅在宿主高级设置中同时启用了不安全 TLS 选项时方可生效）。默认 `false`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `requestId` | `string` | 异步请求任务分配的唯一标识符 requestId（仅在异步回执中提供，用于关联 http:response 或传给 http.abort） |
| `async` | `boolean` | 是否为异步任务回执（异步模式下固定为 true） |
| `status` | `integer` | HTTP 状态码（仅在同步请求完成时提供） |
| `headers` | `Record<string, string>` | 响应头键值对（键名保持服务器给出的大小写；重复响应头以最后出现的数值为准；仅在同步请求完成时提供） |
| `body` | `string` | 响应体内容（依据 responseType 格式化；仅在同步请求完成时提供） |
| `responseType` | `"text" \| "base64"` | 响应体内容的编码格式（text 或 base64；仅在同步请求完成时提供） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### http.abort

<!-- api-schema:begin http.abort -->
取消排队中或正在执行的异步 HTTP 请求或下载。完成事件会报告 `CANCELLED`。取消排队中的请求无需等待工作线程空闲

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `requestId` | `string` | 是 | 待中止请求或下载任务的唯一标识符 requestId。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `requestId` | `string` | 传入的任务标识符 requestId |
| `cancelled` | `boolean` | 任务中止结果（若请求仍在执行且已发送中止信号则为 true；若任务已结束或不存在则为 false） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

> 当 `requestId` 对应的请求已完成或不存在时，返回 `cancelled: false`。当 `requestId` 为空时，返回 `success: false`。

**示例**：

```javascript
// 发起异步请求
const res = await fb2k.invoke('http.get', {
    url: 'https://api.example.com/large-data',
    async: true
});
if (res.success === false) throw new Error(res.error);
const { requestId } = res;

// 中止请求
const result = await fb2k.invoke('http.abort', { requestId });
if (result.success === false) throw new Error(result.error);
if (result.cancelled) {
    console.log('请求已中止');
} else {
    console.log('请求已完成，无法中止');
}
```

### http.download

<!-- api-schema:begin http.download -->
将指定 URL 的内容下载到文件。宿主展开路径变量并创建缺失的父目录。默认等待文件写入完成。设置 `async: true` 后，准备阶段的错误仍由调用直接返回。收到回执后，通过 `http:downloadComplete` 获取最终结果。下载超过 500 MB 时以 `OPERATION_FAILED` 失败

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `url` | `string` | 是 | 目标下载资源的 URL（仅支持 http 与 https 协议）。不能为空。 |
| `saveTo` | `string` | 是 | 待保存的目标文件路径（支持路径变量展开并自动创建缺失的父级目录；下载先写入 `<saveTo>.part`，完成后才替换已有文件，下载失败时已有文件保持不变）。不能为空。 |
| `headers` | `Record<string, string>` | 否 | 自定义 HTTP 请求头（User-Agent 可覆盖首次请求的宿主默认值；包含换行符的请求头将被丢弃；发生重定向后将丢弃自定义头） |
| `timeout` | `integer` | 否 | 各阶段网络超时时间（单位毫秒；传入 0 或负数保留 WinHTTP 默认值）。默认 `60000`。 |
| `async` | `boolean` | 否 | 是否以异步模式下载（默认 false，阻塞调用至文件写入完成，fb2k.invoke() 最多等待 30 秒，可能更久的下载请传 true；传 true 立即返回回执并通过 http:downloadComplete 派发结果）。默认 `false`。 |
| `redirect` | `"follow" \| "error" \| "manual"` | 否 | 重定向处理策略（follow 最多跟随 10 次重定向；error 遇到重定向报错；manual 原样保存重定向响应）。默认 `"follow"`。 |
| `insecureTls` | `boolean` | 否 | 是否允许无效或自签名 TLS 证书（须宿主全局设置开启方可生效）。默认 `false`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `requestId` | `string` | 异步下载任务分配的唯一标识符 requestId（仅在异步回执中提供） |
| `async` | `boolean` | 是否为异步任务回执（异步模式下固定为 true） |
| `message` | `string` | 异步任务启动状态描述（异步回执中固定为 Download started） |
| `status` | `integer` | HTTP 状态码（仅在同步下载完成时提供） |
| `bytesWritten` | `integer` | 实际写入磁盘的文件总字节数（仅在同步下载完成时提供） |
| `path` | `string` | 实际写入文件的完整绝对路径（已展开路径变量；仅在同步下载完成时提供） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

### http.fetch

需要 2.4.0 或更高版本的组件。

<!-- api-schema:begin http.fetch -->
发送 HTTP 请求并流式接收响应。立即返回回执，用其中的 `requestId` 关联事件。响应以 `http:fetchHead` 开始，随后可能收到多个 `http:fetchChunk`。即使没有收到响应头，也要等待 `http:fetchEnd`。带 `bodyFile` 或 `saveTo` 的请求另发 `http:fetchProgress`。事件仅发给发起请求的页面，页面导航或关闭时请求随之取消。访问本机、私有网段或 `100.64.0.0/10` 地址时，宿主须允许本地网络，或已通过 `http.requestLocalAccess` 授权对应的本机端点，否则以 `PERMISSION_DENIED` 失败。宿主不会自动向服务器发送当前 Windows 用户的凭据。SDK 的 `fb.http.fetch` 按 WHATWG Fetch 封装本方法

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `url` | `string` | 是 | 目标请求 URL（仅支持 http 与 https 协议）。不能为空。 |
| `method` | `string` | 否 | 请求方法（RFC 9110 的 token，CONNECT、TRACE、TRACK 除外，例如 WebDAV 的 PROPFIND；DELETE、GET、HEAD、OPTIONS、PATCH、POST、PUT 不区分大小写，按大写发送；其他方法原样发送；不合规的值以 INVALID_PARAMS 失败）。默认 `"GET"`。 |
| `headers` | `Record<string, string>` | 否 | 请求头（键名或键值含换行符的请求头不发送；同源重定向后保留；跨源重定向去掉 Authorization、Proxy-Authorization、Cookie 与 Host） |
| `body` | `string` | 否 | 以 UTF-8 文本发送的请求体（body、bodyBase64 与 bodyFile 最多给一个） |
| `bodyBase64` | `string` | 否 | Base64 编码的二进制请求体（body、bodyBase64 与 bodyFile 最多给一个） |
| `bodyFile` | `string` | 否 | 作为请求体发送的文件（支持路径变量展开；宿主不设 Content-Type，由 headers 给出；应答认证质询或跟随保留请求体的重定向而重发时，从文件开头重读；文件无法读取、不小于 4 GiB 或在发送期间变短时，请求以 OPERATION_FAILED 结束；body、bodyBase64 与 bodyFile 最多给一个）。不能为空。 |
| `saveTo` | `string` | 否 | 2xx 响应体写入的文件，此时不发 http:fetchChunk（支持路径变量展开并自动创建缺失的父级目录；响应体先写入 `<saveTo>.part`，在 http:fetchEnd 发出之前替换目标文件；失败或取消后已有文件保持不变；其他状态码的响应体不写入文件，照常以 http:fetchChunk 送达；HEAD 请求给出本参数时以 INVALID_PARAMS 失败）。不能为空。 |
| `connectTimeout` | `integer` | 否 | 每一跳从解析、连接到开始发送请求的时限（单位毫秒；0 或负数表示不限）。默认 `30000`。 |
| `idleTimeout` | `integer` | 否 | 请求开始发送之后两次进展之间的时限，例如等待响应或等待下一段响应体（单位毫秒；0 或负数表示不限；宿主等待页面取走已发出的数据而暂停读取的时间不计入）。默认 `300000`。 |
| `totalTimeout` | `integer` | 否 | 整个请求的时限，从调用到响应体结束，包括排队等待的时间（单位毫秒；0 或负数表示不限）。默认 `0`。 |
| `redirect` | `"follow" \| "error" \| "manual"` | 否 | 重定向处理策略（follow 最多跟随 10 次；error 遇到重定向时以 OPERATION_FAILED 结束；manual 原样返回重定向响应；从 HTTPS 重定向到 HTTP 一律拒绝；303 把 GET、HEAD 以外的方法改成 GET，301 与 302 只把 POST 改成 GET，改成 GET 时不再发送请求体）。默认 `"follow"`。 |
| `insecureTls` | `boolean` | 否 | 是否接受无效或自签名 TLS 证书（仅在宿主高级设置中同时启用了不安全 TLS 选项时方可生效）。默认 `false`。 |
| `maxBytes` | `integer` | 否 | 可接受的响应体上限（单位字节；超出时请求以 OPERATION_FAILED 结束）。不小于 `1`。默认 `104857600`。 |
| `username` | `string` | 否 | HTTP 认证的用户名，同 XMLHttpRequest.open（服务器返回 401 且接受 Negotiate、NTLM、Digest 或 Basic 时，宿主按此顺序择一，用 username 与 password 应答一次并重发请求；再次返回 401 时，该响应交给页面；重定向到其他来源之后不再应答；带用户名的请求按模板或页面、来源与用户名使用各自的连接）。不能为空。 |
| `password` | `string` | 否 | username 对应的密码（须同时给出 username） |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `requestId` | `string` | 请求的唯一标识符（事件与 http.abort 都用它） |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

建议经 SDK 的 [`fb.http.fetch`](../sdk/http.md#fetch-input-init) 调用，它把回执与事件转成标准的 `Response`。直接调用时：

```js
let requestId;
fb2k.on('http:fetchChunk', (e) => {
    if (e.requestId === requestId) console.log(atob(e.data));
});
fb2k.on('http:fetchEnd', (e) => {
    if (e.requestId === requestId) console.log('done', e.success, e.bytes);
});
const receipt = await fb2k.invoke('http.fetch', {
    url: 'https://api.example.com/v1/stream',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stream: true }),
});
if (receipt.success === false) throw new Error(receipt.error);
requestId = receipt.requestId;
```

### http.requestLocalAccess

<!-- api-schema:begin http.requestLocalAccess -->
请用户允许本页面经 http.fetch 访问本机上的服务，例如 http://127.0.0.1:11434 上的 Ollama（本页面已获准访问该端点时立即返回；否则宿主弹出对话框，写明模板或页面、端点与 reason，用户选择后返回；每个模板、开发服务器与 URL 页面各有一份获准端点的列表，用户可在首选项中撤销；拒绝不会被记住；origin 不是本机端点时以 INVALID_PARAMS 失败；内置页面、组件目录中的页面以及离开了宿主加载地址的页面以 PERMISSION_DENIED 失败；已有同类对话框打开时以 OPERATION_FAILED 失败；宿主高级设置允许本地网络时，http.fetch 无需本方法即可访问所有本地地址）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `origin` | `string` | 是 | 端点：协议为 http 或 https，主机为 localhost、127.0.0.0/8 中的地址或 [::1]，可带端口，不带路径，例如 http://127.0.0.1:11434（http://localhost:11434 与 http://127.0.0.1:11434 是两个端点，请申请页面请求地址里用的那个）。不能为空。 |
| `reason` | `string` | 是 | 主题需要访问该端点的理由（以主题的原话显示在对话框中；最多 200 个字符）。不能为空。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `granted` | `boolean` | 本页面是否可以经 http.fetch 访问该端点 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

第一次请求之前申请一次，之后用同一来源调用 `http.fetch`：

```js
const res = await fb2k.invoke('http.requestLocalAccess', {
    origin: 'http://127.0.0.1:11434',
    reason: '与本机运行的 AI 模型对话',
});
if (res.success === false) throw new Error(res.error);
if (!res.granted) console.log('用户没有允许');
```

## 错误处理

传入 `async: false` 后，调用直接返回 HTTP 状态和响应体。默认的异步调用只返回回执，
需要按 `requestId` 等待 `http:response` 事件。使用 SDK 时也可以调用 [`fb.http.fetch()`](../sdk/http.md#fetch-input-init)。

```javascript
async function getData(url) {
    const result = await fb2k.invoke('http.get', { url, async: false });
    if (result.success === false) {
        throw new Error(`${result.code} ${result.error}`);
    }
    if (result.status !== 200) throw new Error(`HTTP ${result.status}`);
    return JSON.parse(result.body);
}

try {
    const data = await getData('https://api.example.com/data');
    console.log(data);
} catch (error) {
    console.error(error.message);
}
```

## 安全配置

在 foobar2000 高级设置中配置 HTTP 安全选项：

**Preferences → Advanced → Tools → WebView UI**

- `Allow HTTP access to local network`：允许访问本机与局域网地址（默认禁用）
- `Allow self-signed / invalid TLS certificates for fb.http.*`：允许 `insecureTls` 跳过 TLS 校验（默认禁用，是 `insecureTls: true` 生效的必要条件）

这些选项只能由用户在首选项中修改，页面调用 `config.setAdvancedConfigValue` 写入时以 `PERMISSION_DENIED` 失败。

## 相关文档

- [File API](./file) - 文件读写
- [Events API](./events) - 事件监听系统

## 请求生命周期与安全

- `http.fetch` 与其他方法不同：事件只发给发起请求的页面，该页面导航或关闭时请求随之取消。重定向按 Fetch 标准处理，拒绝从 HTTPS 重定向到 HTTP；服务器支持时使用 HTTP/2；响应头键名为小写；不向服务器自动发送当前 Windows 用户的凭据。
- `http.get`、`http.post`、`http.put`、`http.delete`、`http.patch` 和 `http.head` 默认异步执行。立即返回的 `success: true` 只表示派发成功，并包含 `requestId`；它不是 HTTP 最终结果。最终结果会以 `http:response` 发回调用窗口，调用方必须按 `requestId` 关联。
- 若需同步执行，传入 `async: false`。成功的非下载响应包含 `status`、`headers`、`body` 和 `responseType`。当响应包含 `Content-Length` 时，成功的同步或异步 HEAD 结果还可能包含数值 `contentLength`。
- `http.download` 默认同步。传入 `async: true` 后，最终结果会作为带 `requestId` 的 `http:downloadComplete` 发出；`http.abort` 用于请求取消活跃的异步请求。
- 仅接受 `http` 与 `https` URL。除非 host 的 Advanced Settings 显式允许，否则私有或本地网络目标会被拒绝；每次重定向都会重新检查，最多允许 10 跳。
- 失败带 `code`，直接返回的结果与 `http:response`、`http:downloadComplete` 事件一致：本地或私有网络目标被拒为 `PERMISSION_DENIED`；URL 无法解析或协议不是 `http`、`https` 为 `INVALID_PARAMS`；被 `http.abort` 取消为 `CANCELLED`，并带 `cancelled: true`；网络错误、`redirect: "error"` 遇到重定向（带 `status`）以及超过大小上限为 `OPERATION_FAILED`。
- 只有调用方传入 `insecureTls: true` **且** host 的无效证书设置已启用时，才会跳过 TLS 校验。该绕过方式不适用于公网流量。
- 响应体上限为 100 MB，下载上限为 500 MB。`http.download.saveTo` 按 [`FileWrite`](/zh/reference/permissions#filewrite) 级别校验，与 `file.*` 的写入目标相同。
