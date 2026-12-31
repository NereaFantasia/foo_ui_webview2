# Console API

Read messages from foobar2000 and other components, or write messages to the foobar2000 console.

## console

### console.read

<!-- api-schema:begin console.read -->
Read up to 1000 recent lines from the foobar2000 console, oldest first. The first read enables `console:lines` for all windows.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `after` | `integer` | No | Return only lines with a higher sequence number. Omit this field or pass a value above `lastSeq` to start at the oldest retained line. At least `0`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `lines` | `ConsoleLine[]` | Retained lines in sequence order. A first sequence number above `after + 1` indicates that earlier lines were cleared or evicted. |
| `lines[].seq` | `integer` | Sequence number starting at 1 for each foobar2000 session. Clearing the console does not reset it. |
| `lines[].timestamp` | `integer` | Write time in Unix milliseconds. Omitted if the console time cannot be converted. |
| `lines[].text` | `string` | Console text without the timestamp. |
| `lastSeq` | `integer` | Last sequence number assigned in this session, or 0 before the first line. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

The host keeps the most recent 1000 lines, including those already in the console when the component starts. Clearing the console empties the history. If a single write contains more than 300 lines, foobar2000 supplies only the last 300. The discarded lines receive no sequence numbers.

Any trusted page can read the console. Messages from other components may contain local paths or URLs. If the console service is unavailable, the call fails with `NOT_SUPPORTED`.

To follow new messages, subscribe to [`console:lines`](./events.md#console-lines) and call `console.read`. Avoid writing to the console in the handler. Each write triggers another event.

```js
const initial = await fb2k.invoke('console.read');
if (initial.success) {
    const next = await fb2k.invoke('console.read', { after: initial.lastSeq });
}
```

### console.error

<!-- api-schema:begin console.error -->
Write an error line to the foobar2000 console, prefixed with `[WebView][ERROR]`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `message` | `any` | No | What to write. A string is written as it is; any other JSON value as its JSON text. Takes precedence over `args`. |
| `args` | `any[]` | No | Values to write, separated by spaces: strings as they are, other values as their JSON text. Used only when `message` is absent. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

Provide one of `message` or `args`; a call with neither fails with `INVALID_PARAMS` (`message is required`).

```js
const result = await fb2k.invoke('console.error', { message: 'failed to load artwork' });
```

### console.log

<!-- api-schema:begin console.log -->
Write a line to the foobar2000 console, prefixed with `[WebView]`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `message` | `any` | No | What to write. A string is written as it is; any other JSON value as its JSON text. Takes precedence over `args`. |
| `args` | `any[]` | No | Values to write, separated by spaces: strings as they are, other values as their JSON text. Used only when `message` is absent. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

Provide one of `message` or `args`; a call with neither fails with `INVALID_PARAMS` (`message is required`).

```js
const result = await fb2k.invoke('console.log', { message: 'track started' });
```

### console.warn

<!-- api-schema:begin console.warn -->
Write a warning line to the foobar2000 console, prefixed with `[WebView][WARN]`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `message` | `any` | No | What to write. A string is written as it is; any other JSON value as its JSON text. Takes precedence over `args`. |
| `args` | `any[]` | No | Values to write, separated by spaces: strings as they are, other values as their JSON text. Used only when `message` is absent. |

**Returns**

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

Provide one of `message` or `args`; a call with neither fails with `INVALID_PARAMS` (`message is required`).

```js
const result = await fb2k.invoke('console.warn', { args: ['retry', 3] });
```

## Owner-family behavior and limits

- `console.log`, `console.warn` and `console.error` share their `message` / `args` rule with `log.write`; see [Log API](./log.md#owner-family-behavior-and-limits).
