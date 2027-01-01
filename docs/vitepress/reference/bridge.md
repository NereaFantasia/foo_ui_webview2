# Bridge Protocol

The component talks to the C++ host through WebView2 `window.chrome.webview.postMessage`, wrapped as the `window.fb2k` object.

## Bridge object

The component injects `window.fb2k` with this shape:

```ts
interface Fb2k {
    // Call an API
    invoke(method: string, params?: object): Promise<any>;

    // Subscribe to an event; returns a function that removes this handler
    on(event: string, callback: (data: any) => void): () => void;

    // Remove a handler that was passed to on()
    off(event: string, callback: (data: any) => void): void;
}
```

Members whose names start with `_` are internal; do not use them.

## Request format

```json
{
    "type": "invoke",
    "id": 1,
    "method": "playback.play",
    "params": {}
}
```

| Field | Type | Description |
| --- | --- | --- |
| `type` | string | `invoke` |
| `id` | number | Auto-increment request id used to match responses |
| `method` | string | API method name as `namespace.action` |
| `params` | object | Request parameters |

## Response format

### Success

```json
{
    "type": "response",
    "id": 1,
    "result": { "success": true }
}
```

A failure that the handler reports itself also arrives in `result`, and `fb2k.invoke()` resolves with it:

```json
{
    "type": "response",
    "id": 2,
    "result": {
        "success": false,
        "error": "Invalid playlist index",
        "code": "INVALID_INDEX"
    }
}
```

### Error

When the host refuses the request itself (no `method`, an unknown method, or a handler that threw), the response carries `error` and `code` instead of `result`:

```json
{
    "type": "response",
    "id": 3,
    "error": "Method not found: foo.bar",
    "code": "METHOD_NOT_FOUND"
}
```

`fb2k.invoke()` then rejects with an `Error` whose `message` is `error` and whose `code` property is `code`. See the [error reference](./errors.md) for the codes.

## Event format

```json
{
    "type": "event",
    "event": "playback:trackChanged",
    "data": {
        "title": "Song Name",
        "artist": "Artist Name",
        "album": "Album Name",
        "duration": 180.5
    }
}
```

## Operation results {#operation-results}

Expanding playlist files, copying files asynchronously, probing tags in the background and resolving drops use receipts and completion events. A drop can finish before its receipt arrives. Both carry the same operation ID (`operationId`, or `copyId` for drag-and-drop copies).

- **A receipt is not a result.** `status: 'pending'` means the final outcome is pending. `playlist.addPathsAsync` may already have added tracks by then.
- **How it ended.** Use `status` on `playlist:addComplete` (`completed`, `partial`, `cancelled` or `failed`). Its `success` is always `true`, and cancellation keeps earlier additions. Drop resolution uses `ready` for success. A drag-and-drop copy may report `unknown`.
- **Subscribe first.** `playlist:addComplete` can arrive immediately after the receipt. Subscribe before calling and keep events until you can match their operation IDs.

```javascript
async function addPathsAndWait(paths) {
    const early = new Map();
    let waiter = null;
    const off = fb2k.on('playlist:addComplete', (event) => {
        if (waiter?.id === event.operationId) waiter.resolve(event);
        else early.set(event.operationId, event);
    });
    try {
        const receipt = await fb2k.invoke('playlist.addPathsAsync', { paths });
        if (!receipt.success) return receipt;
        return early.get(receipt.operationId)
            ?? await new Promise((resolve) => { waiter = { id: receipt.operationId, resolve }; });
    } finally {
        off();
    }
}
```

- **Missed events.** Use `dnd.getResolveState` and `dnd.getCopyState` in the originating document only. Reloading invalidates its IDs. `jitSession.getOperation` can still read retained records after a reload using the session and operation IDs.
- **Commands do not report completion.** Menu command responses include `completion: 'unknown'`: foobar2000 does not report whether a command completed execution or whether a dialog it opened was cancelled.
- **A timeout leaves the outcome unknown.** By default, `fb2k.invoke()` waits 30 seconds, then rejects with `code: 'TIMEOUT'` and discards late responses. The operation may still be running. The page restarts the timer on periodic notifications from the host while a modal dialog or menu is open (2.3.0+) and while [`playlist.addPathsAsync`](../api/playlist.md#playlist-addpathsasync) reads files and folders (2.5.0+).

## Important notes

### Async calls

Every `fb2k.invoke()` returns a Promise. **Use `await` or `.then()` to read the result**:

```javascript
// ✅ Correct
await fb2k.invoke('playback.play');
const current = await fb2k.invoke('playback.getCurrentTrack');

// ❌ Wrong: the caller proceeds without waiting for a response
fb2k.invoke('playback.play');
const pending = fb2k.invoke('playback.getCurrentTrack'); // Promise, not result
```

### Event name format

Namespaced host events use **colon-separated** names:

```javascript
// ✅ Correct
fb2k.on('playback:trackChanged', callback);
fb2k.on('playback:stateChanged', callback);
fb2k.on('playlist:itemsAdded', callback);
```

```javascript @ts-nocheck
// ❌ Unsupported
fb2k.on('playback.trackChanged', callback);
fb2k.on('playbackTrackChanged', callback);
```

### Volume format

| Context | Range | Notes |
| --- | --- | --- |
| API input/output | 0-100 | Percent as a number, not necessarily whole; 0=mute, 100=max |
| Slider controls | 0-100 | Bind directly |
| dB conversion | - | At or below −100 dB use 0%. Otherwise use 100 × 10^(dB/20), capped at 100% |

### Path format

A full track row includes these path fields:

| Field | Description |
| --- | --- |
| `path` | foobar2000 internal path (may be `file-relative://`, etc.) |
| `absolutePath` | Native path without a subsong suffix, or the stored path if conversion fails |
| `handle` | `absolutePath` with `\|subsong:N` appended for a nonzero subsong |

::: warning Keep the subsong index
Use `handle` with track APIs that accept a subsong suffix, such as `artwork.getForTrack`. For local file operations, use the physical file path.
:::

#### Path kinds

| Prefix | Kind | Example |
| --- | --- | --- |
| `C:\` `D:\` | Local file | `D:\Music\song.flac` |
| `file://` | URI form | `file://D:/Music/song.flac` |
| `file-relative://` | Relative path | `file-relative://../../song.flac` |
| `archive://` | Archive entry | `archive://D:\Album.zip\|track01.flac` |
| `cdda://` | CD track | `cdda://E,1` |
| `http://` `https://` | Network stream | `https://stream.example.com/live` |

#### File type detection

```javascript
function getFileType(absolutePath) {
    if (!absolutePath) return 'unknown';
    if (absolutePath.startsWith('http://') || 
        absolutePath.startsWith('https://')) return 'stream';
    if (absolutePath.startsWith('cdda://')) return 'cd';
    if (absolutePath.startsWith('archive://') ||
        absolutePath.startsWith('unpack://')) return 'archive';
    return 'local';
}
```
