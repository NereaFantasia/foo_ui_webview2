# Error reference

> Overview: the unified `ErrorEnvelope` failure contract shared by every API.

## Error structure

Handler failures, rejected Bridge requests and asynchronous failures are reported separately.

### Synchronous API failures

When the handler reports a failure, `fb2k.invoke()` resolves with a result like this:

```json
{
  "success": false,
  "error": "Human-readable error message",
  "code": "MACHINE_READABLE_CODE"
}
```

- `success` — always `false`
- `error` — human-readable message (`string`)
- `code` — machine-readable code (`string`, `UPPER_SNAKE_CASE`)

Some handlers attach extra fields at the top level or in a `details` object:

```json
{
  "success": false,
  "error": "Playlist is locked",
  "code": "LOCKED",
  "details": { "playlist": 3, "isLocked": true }
}
```

### Asynchronous failure events

Background or async work may push a failure event payload:

```json
{
  "error": "Failed to open decoder",
  "code": "DECODER_FAILED",
  "taskId": "waveform_42",
  "path": "E:\\Music\\song.flac"
}
```

### Framework-level failures

The following failures reject the Promise with an `Error` instead of resolving with `success: false`. The error's `message` describes the failure, and its `code` property holds the code.

| Cause | `code` |
| --- | --- |
| The method name is missing | `INVALID_REQUEST` |
| The method does not exist | `METHOD_NOT_FOUND` |
| The host receives a non-null `params` value that is not an object | `INVALID_PARAMS` |
| The handler threw an exception | `INTERNAL_ERROR` |
| The page origin is not trusted | `ORIGIN_DENIED` |
| The call came from a subframe | `NOT_SUPPORTED` |
| No response or `pending` notice for 30 seconds | `TIMEOUT` |

### Timeouts

`fb2k.invoke()` starts a 30-second timer. Each `pending` notice restarts it. On expiry the call rejects with an `Error` whose `code` is `TIMEOUT`. The host may still be executing the operation or may have already completed it; late responses are dropped, so callers should treat the outcome as unknown. The host sends these notices while a modal dialog or menu is open and while `playlist.addPathsAsync` reads files and folders. See [operation results](./bridge.md#operation-results).

## Standard error codes (`ApiErrorCode`)

### Framework

| Code | Meaning |
| --- | --- |
| `INVALID_REQUEST` | Request is missing the method field |
| `METHOD_NOT_FOUND` | The method name is not registered |
| `INTERNAL_ERROR` | Handler threw an uncaught exception |

### Parameter errors

| Code | Meaning |
| --- | --- |
| `REQUIRED_PARAM` | A required parameter is missing. No method currently returns it: a missing parameter fails with `INVALID_PARAMS` and the message `<name> is required` |
| `INVALID_PARAMS` | A parameter value is invalid |
| `INVALID_INDEX` | An index is out of range |

### State / resource errors

| Code | Meaning |
| --- | --- |
| `NOT_FOUND` | Resource does not exist |
| `BUSY` | The subsystem or native operation is currently busy processing another task |
| `RESOURCE_LIMIT` | Resource limit exceeded (payload size, item count, or concurrent handle limits) |
| `OPERATION_PENDING` | Operation or ticket is still in progress (cannot be released until terminal), or the media library is still loading |
| `STALE_TARGET` | Target version or state is outdated (optimistic concurrency conflict) |
| `LOCKED` | Playlist or resource is locked |
| `NOT_SUPPORTED` | The environment or the data does not support this operation |
| `PANEL_MODE_UNSUPPORTED` | Called from a DUI/CUI panel, but the method needs the standalone main window. Use `window.getMode` to learn the mode beforehand |
| `LIBRARY_DISABLED` | Media library is disabled |
| `NO_ACTIVE_ITEM` | No active playlist or now-playing item, or no ready next entry for `jitSession.skip` |
| `CONFLICT` | State conflicts with the session command, or a request ID was reused with another payload or has expired |
| `NOT_OWNER` | The calling document does not hold the current JIT session control token |

### Operation failures

| Code | Meaning |
| --- | --- |
| `OPERATION_FAILED` | Generic operation failure |
| `CANCELLED` | The caller cancelled an async task (for example `audio.cancelFullWaveform`) |
| `TIMEOUT` | The page stopped waiting after 30 seconds without a response or `pending` notice. The call may still have run. Reported by `fb2k.invoke()` itself, not by the host |

### Security

| Code | Meaning |
| --- | --- |
| `PERMISSION_DENIED` | Path security policy rejected the request. A parameter that fails on shape or type instead of on path policy returns `INVALID_PARAMS` |
| `ORIGIN_DENIED` | The page's origin is not trusted for this capability. Every call from a page the host does not trust fails with it (see [Security reference](./security.md#which-pages-can-call-the-api)); `dnd.prepareDrag` returns it for a page that is not given file paths, and `audio:pcmFailed` carries it when the page navigated to an untrusted origin while `audio.decodePcm` was running |

### Media / path

| Code | Meaning |
| --- | --- |
| `MISSING_PATH` | Path parameter was not provided |
| `INVALID_PATH` | Path is invalid or the file does not exist |
| `INVALID_HANDLE` | Metadb handle creation failed |
| `NO_INFO` | Technical file information is unavailable |
| `DECODER_FAILED` | Audio decoder open failed |
| `DECODE_FAILED` | Decoding failed |
| `UNKNOWN_ERROR` | Unknown error |
| `EXCEPTION` | Catch-all exception path |

### Menu and port

Specialized error codes for menu command invocation and inter-component port messaging. They were published before the shared codes above and are kept as they are:

| Code | Meaning |
| --- | --- |
| `MENU_ITEM_DISABLED` | The command is disabled, or a checked context menu item or its parent is disabled or hidden (`menu.runMainMenuCommand`, `menu.runContextCommandById`) |
| `MENU_MATCH_AMBIGUOUS` | Multiple matches. `menu.runMainMenuCommand` lists candidates in `details.candidates`. `menu.runContextCommandById` reports `details.reason: "ambiguousPath"` for a non-unique path. |
| `MENU_COMMAND_NOT_FOUND` | No menu command has that name or path (`menu.runMainMenuCommand`, `menu.runContextCommand`) |
| `PORT_NOT_FOUND` | No open port has that id (`port.disconnect`, `port.postMessage`, `port.postMessageTo`) |
| `TARGET_NOT_FOUND` | The target port of `port.postMessageTo` does not exist |

## TypeScript types

```typescript
import type { ErrorEnvelope, FailureEventPayload, ApiErrorCode, BaseResponse } from 'foo-webview-sdk';
```

- `ErrorEnvelope` — minimum synchronous failure shape
- `FailureEventPayload` — minimum async failure event data
- `ApiErrorCode` — union of standard codes
- `BaseResponse` — shared optional `error` / `code` fields

## Handling examples

```javascript
try {
  const result = await fb2k.invoke('library.browseTree', { rootId: 'invalid' });
  if (result.success === false) {
    console.error(`Error [${result.code}]: ${result.error}`);
  }
} catch (err) {
  // Framework-level failure: unknown method, untrusted origin, timeout and so on
  console.error(`Rejected [${err.code}]: ${err.message}`);
}

fb2k.on('audio:fullWaveformFailed', (event) => {
  console.error(`Waveform failed [${event.code}]: ${event.error}`);
  console.error(`taskId=${event.taskId} path=${event.path}`);
});

fb2k.on('http:response', (data) => {
  if (data.error) {
    console.error(`HTTP ${data.requestId} failed [${data.code}]: ${data.error}`);
  }
});
```

## Compatibility notes

- Synchronous API failure responses consistently provide `success: false` and a human-readable `error` description.
- Machine-readable `code` fields cover all standard error categories; consumers should branch on `code` rather than parsing error message strings, and treat `code` as optional when reading payloads from older hosts.
- For `artwork.getForTrack`, `available` indicates whether artwork was read. For `artwork.getFb2kUrl`, it only indicates that a URL was built.
