# fb.console Host Console

`fb.console` reads and writes messages in the foobar2000 console. It is separate from the browser's global `console` object.

`log`, `warn` and `error` prefix the message as shown below. An empty formatted message fails with `INVALID_PARAMS`. Any values after `message` are appended to the same line, separated by spaces: strings as they are, any other JSON value (number, boolean, `null`, array, object) as its JSON text, like the browser console. The SDK then sends everything as the host's `args`, because the host reads `args` only when `message` is absent.

## read(options?)

Signature: `fb.console.read(options?: ConsoleReadParams): Promise<ConsoleReadResponse>`

Read the last 1000 lines, oldest first. Messages from foobar2000 and other components may contain local paths or URLs. If a single write exceeds 300 lines, foobar2000 supplies only the last 300.

Pass `{ after: lastSeq }` to read newer lines. If `after` exceeds the current `lastSeq`, the host returns all retained lines. Clearing the console empties the history and preserves the sequence number until foobar2000 restarts. See [`console.read`](../api/console.md#console-read) for the fields and how to detect gaps.

## onLines(handler)

Signature: `fb.console.onLines(handler: (data: ConsoleLinesPayload) => void): () => void`

Subscribe to [`console:lines`](../api/events.md#console-lines) and get a function that unsubscribes the handler. Delivery starts for all windows after the first `read()`. The host collects new lines for 100 ms and sends up to 200 per event. A suspended page receives the events in order when it resumes.

Avoid writing to the foobar2000 console in the handler. Your own messages trigger the same event. If you combine reads with events, use `seq` to skip duplicates.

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

Signature: `fb.console.error(message: string, ...args: NonNullable<ConsoleErrorParams['args']>): Promise<ConsoleErrorResponse>`

Writes an error-level line, prefixed with `[WebView][ERROR]`.

```javascript
await fb.console.error('Artwork loading failed');
```

## log(message, ...args)

Signature: `fb.console.log(message: string, ...args: NonNullable<ConsoleLogParams['args']>): Promise<ConsoleLogResponse>`

Writes an informational line, prefixed with `[WebView]`.

```javascript
await fb.console.log('Theme initialized');

// Writes: [WebView] Loaded 42 tracks {"view":"albums"}
const r = await fb.console.log('Loaded', 42, 'tracks', { view: 'albums' });
if (r.success === false) {
    console.warn('console.log failed:', r.error);
}
```

## warn(message, ...args)

Signature: `fb.console.warn(message: string, ...args: NonNullable<ConsoleWarnParams['args']>): Promise<ConsoleWarnResponse>`

Writes a warning-level line, prefixed with `[WebView][WARN]`.

```javascript
await fb.console.warn('Using fallback artwork');
await fb.console.warn('Cover missing for', 'C:\\Music\\a.flac');
```
