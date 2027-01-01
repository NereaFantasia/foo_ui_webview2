# fb.event Cross-Window Events

`fb.event` emits application-defined events to connected windows. Subscribe with `fb.on()` or `fb.once()`. Use the returned function to unsubscribe, or `fb.off()` with the original `fb.on()` handler. The handler receives `{ payload, sourceWindowId }`, the value the sender gave and the ID of the window that sent it.

## emit(eventName, payload?, excludeSelf?)

Signature: `fb.event.emit(eventName: string, payload?: JsonValue, excludeSelf?: boolean): Promise<EventEmitResponse>`

Broadcasts an event to every connected window and returns the number of targets in `recipients`. An omitted or `null` payload arrives as `{}`. Set `excludeSelf` to `true` to omit the originating window; it defaults to `false`.

```javascript
await fb.event.emit('theme:accentChanged', { color: '#4cc2ff' }, true);
```

## emitTo(eventName, payload, targetWindowId)

Signature: `fb.event.emitTo(eventName: string, payload: JsonValue, targetWindowId: string): Promise<EventEmitToResponse>`

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `eventName` | `string` | Yes | Custom event name |
| `payload` | `JsonValue` | Yes | JSON-serializable event payload; `null` arrives as `{}` |
| `targetWindowId` | `string` | Yes | Destination window ID, such as `main` or a `windowId` a port reports |

Sends the event to one window only. If the target does not exist, the failure envelope includes `code: "NOT_FOUND"` and a top-level `targetWindowId`.

```javascript
await fb.event.emitTo(
	'theme:focusSearch',
	{ selectAll: true },
	targetWindowId
);
```
