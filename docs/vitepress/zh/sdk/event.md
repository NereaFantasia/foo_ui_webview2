# fb.event 跨窗口事件

`fb.event` 向已连接的窗口发出应用自定义的事件。接收方用 `fb.on()` 或 `fb.once()` 订阅。取消订阅时调用返回的函数，或将 `fb.on()` 的原处理函数传给 `fb.off()`。处理函数收到 `{ payload, sourceWindowId }`：`payload` 是发送方给的值，`sourceWindowId` 是发送窗口的 ID。

## emit(eventName, payload?, excludeSelf?)

签名：`fb.event.emit(eventName: string, payload?: JsonValue, excludeSelf?: boolean): Promise<EventEmitResponse>`

向所有已连接窗口广播事件，`recipients` 返回目标窗口数。省略载荷或传入 `null` 时，接收方收到的 `payload` 为 `{}`。将 `excludeSelf` 设为 `true` 可排除发起调用的窗口；默认值为 `false`。

```javascript
await fb.event.emit('theme:accentChanged', { color: '#4cc2ff' }, true);
```

## emitTo(eventName, payload, targetWindowId)

签名：`fb.event.emitTo(eventName: string, payload: JsonValue, targetWindowId: string): Promise<EventEmitToResponse>`

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `eventName` | `string` | 是 | 自定义事件名 |
| `payload` | `JsonValue` | 是 | 可序列化为 JSON 的事件载荷；`null` 送达时为 `{}` |
| `targetWindowId` | `string` | 是 | 目标窗口 ID，如 `main`，或端口报告的 `windowId` |

只把事件发给一个窗口。目标窗口不存在时以 `NOT_FOUND` 失败，失败信封顶层带 `targetWindowId`。

```javascript
await fb.event.emitTo(
	'theme:focusSearch',
	{ selectAll: true },
	targetWindowId
);
```
