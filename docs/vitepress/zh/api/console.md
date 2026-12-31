# Console 控制台 API

读取 foobar2000 和其他组件写入的消息，或向 foobar2000 控制台写入消息。

## Console API - 控制台 (4 个 API)

### console.read

<!-- api-schema:begin console.read -->
从旧到新读取 foobar2000 控制台最近的 1000 行。首次读取后，所有窗口都能收到 `console:lines` 事件

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `after` | `integer` | 否 | 仅读取序号大于此值的行。省略此字段或传入大于 `lastSeq` 的值时，从最早保留的行开始读取。不小于 `0`。 |

**返回值**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `lines` | `ConsoleLine[]` | 按序号排列的控制台记录。首行序号大于 `after + 1` 表示中间的行已被清空或淘汰 |
| `lines[].seq` | `integer` | 序号从 1 开始，清空控制台后继续递增，重启 foobar2000 后重新编号 |
| `lines[].timestamp` | `integer` | 写入时刻，单位为 Unix 毫秒。无法换算控制台时间时省略 |
| `lines[].text` | `string` | 控制台原文，不含时间戳 |
| `lastSeq` | `integer` | 本次运行中最后分配的序号，尚未写入任何行时为 0 |

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

宿主保留最近 1000 行，包括组件启动时控制台已有的记录。清空控制台后，读取结果为空。一次写入超过 300 行时，foobar2000 只提供最后 300 行，舍弃的行没有序号。

受信任的页面都能读取控制台。其他组件写入的消息可能包含本机路径或网址。控制台服务不可用时，调用返回 `NOT_SUPPORTED`。

要接收新消息，请订阅 [`console:lines`](./events.md#console-lines) 并调用 `console.read`。不要在事件处理函数中再写入控制台，否则会再次触发事件。

```js
const initial = await fb2k.invoke('console.read');
if (initial.success) {
    const next = await fb2k.invoke('console.read', { after: initial.lastSeq });
}
```

### console.log

<!-- api-schema:begin console.log -->
向 foobar2000 系统控制台输出普通日志信息（前缀为 [WebView]）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `message` | `any` | 否 | 待输出的控制台正文内容（字符串原样输出，其余类型序列化为 JSON 文本；与 args 同时提供时优先采用） |
| `args` | `any[]` | 否 | 待输出的参数值列表（以空格连接输出；字符串原样输出，其余类型序列化为 JSON 文本；仅在缺省 message 时使用） |

**返回值**

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

需提供 `message` 或 `args` 之一；两者都没有时以 `INVALID_PARAMS`（`message is required`）失败。

```javascript
await fb2k.invoke('console.log', { message: '普通日志' });
await fb2k.invoke('console.log', { args: ['用户:', userName, '播放次数:', 42] });
```

### console.warn

<!-- api-schema:begin console.warn -->
向 foobar2000 系统控制台输出警告日志信息（前缀为 [WebView][WARN]）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `message` | `any` | 否 | 待输出的控制台正文内容（字符串原样输出，其余类型序列化为 JSON 文本；与 args 同时提供时优先采用） |
| `args` | `any[]` | 否 | 待输出的参数值列表（以空格连接输出；字符串原样输出，其余类型序列化为 JSON 文本；仅在缺省 message 时使用） |

**返回值**

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

需提供 `message` 或 `args` 之一；两者都没有时以 `INVALID_PARAMS`（`message is required`）失败。

### console.error

<!-- api-schema:begin console.error -->
向 foobar2000 系统控制台输出错误日志信息（前缀为 [WebView][ERROR]）

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `message` | `any` | 否 | 待输出的控制台正文内容（字符串原样输出，其余类型序列化为 JSON 文本；与 args 同时提供时优先采用） |
| `args` | `any[]` | 否 | 待输出的参数值列表（以空格连接输出；字符串原样输出，其余类型序列化为 JSON 文本；仅在缺省 message 时使用） |

**返回值**

成功时 `success` 为 `true`；失败时返回 `{ success: false, error, code }`，`code` 见[错误码](../reference/errors.md)。
<!-- api-schema:end -->

需提供 `message` 或 `args` 之一；两者都没有时以 `INVALID_PARAMS`（`message is required`）失败。
