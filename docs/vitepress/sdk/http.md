# fb.http HTTP Client

`fb.http` sends requests from the host process, so WebView2 CORS rules do not apply. Only `http` and `https` URLs are allowed, and local or private network addresses fail with `PERMISSION_DENIED` unless the host's Advanced Settings allow them. `fetch()` also accepts a loopback endpoint approved through `requestLocalAccess()`.

## fetch(input, init?)

Requires version 2.4.0 or later of both the component and the [SDK](../how-to/load-sdk.md).

Signature: `fb.http.fetch(input: RequestInfo | URL, init?: HttpFetchInit): Promise<Response>`

The host sends the request and returns a native `Response`. For streaming responses, `fetch()` resolves when the headers arrive and `response.body` delivers the data as it arrives. You can pass this method as the `fetch` option of SDKs such as OpenAI's.

Run `npm install openai` in your theme project. This example reads the `apiKey` saved under `deepseek` in the [credential example](./credential.md#create-options). Use a key supplied by the user only in a theme they trust.

```javascript @ts-nocheck
import OpenAI from 'openai';
import fb from 'foo-webview-sdk';

const saved = fb.unwrap(await fb.credential.get('deepseek'));
const apiKey = saved.fields?.apiKey;
if (!apiKey) throw new Error('Save a DeepSeek API key first');
const client = new OpenAI({
  apiKey,
  baseURL: 'https://api.deepseek.com',
  fetch: fb.http.fetch,
  dangerouslyAllowBrowser: true,
});
```

Reading a stream yourself:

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

Differences from the browser `fetch`:

- Only `http` and `https` URLs. Local, private and `100.64.0.0/10` addresses fail unless the host's Advanced Settings allow local network access. A service on this computer can be allowed with [`requestLocalAccess()`](#requestlocalaccess-origin-reason).
- Any method token other than `CONNECT`, `TRACE` and `TRACK` is sent, such as WebDAV's `PROPFIND`. `PATCH` is uppercased like `GET` and the other standard methods.
- The request body can be a string, `ArrayBuffer`, typed array, `Blob`, `URLSearchParams` or `FormData`. A `ReadableStream` body rejects with `TypeError`. To send a file without reading it into the page, use `init.fb2k.bodyFile`.
- Request headers such as `Cookie` and `User-Agent` are sent as given. A cross-origin redirect drops `Authorization`, `Proxy-Authorization`, `Cookie` and `Host`, and a redirect from HTTPS to HTTP is refused.
- `response.headers.get('set-cookie')` is `null`. Read the cookies with `response.headers.getSetCookie()`.
- `mode`, `credentials`, `cache`, `integrity`, `keepalive` and `referrer` are ignored. `credentials` concerns browser cookies and has nothing to do with HTTP authentication.
- The host does not send the current Windows user's credentials to servers.

A network failure raises a `TypeError` whose `cause` is the `http:fetchEnd` payload. Aborting `init.signal` cancels the request with the signal’s reason. Before `fetch()` resolves, it rejects on failure or cancellation. After it resolves, the error reaches the response body reader. The host also cancels the request when the page navigates or closes.

`init.fb2k` holds the host options. Timeouts are in milliseconds, and `0` or less means no limit.

| Field | Default | Description |
| --- | --- | --- |
| `connectTimeout` | `30000` | Time for each redirect hop to resolve, connect and start sending |
| `idleTimeout` | `300000` | Time allowed between two pieces of progress, such as waiting for the response or the next piece of the body |
| `totalTimeout` | `0` | Time for the whole request, including time queued behind other requests |
| `maxBytes` | `104857600` | Largest response body accepted, in bytes |
| `insecureTls` | `false` | Accept invalid certificates when the host setting also allows it |
| `username` | | User name for HTTP authentication |
| `password` | | Password for `username` |
| `bodyFile` | | File sent as the request body |
| `saveTo` | | File that a `2xx` response body is written to |
| `onProgress` | | Called with `{ phase, bytes, total }` while `bodyFile` is sent or the body is written to `saveTo` |

With `username`, the host answers a 401 that asks for Negotiate, NTLM, Digest or Basic once, preferring them in that order, and sends the request again. A second 401, or a 401 after a redirect to another origin, resolves as the response. Keep the password in [`fb.credential`](./credential.md) rather than in the page's code.

`bodyFile` and `saveTo` transfer file contents directly between disk and network. Set `Content-Type` in `headers` when sending a file with `bodyFile`.

`HEAD` does not accept `saveTo`. With `saveTo`, the host writes a `2xx` response to `<saveTo>.part` and replaces the destination only on success. Await `response.arrayBuffer()` to wait for the file. The returned buffer is empty. For 204 and 205, `response.body` is null, so `fetch()` itself waits for the save and rejects with `TypeError` if it fails. For other status classes, read the server’s response as usual. See [`http.fetch`](../api/http.md#http-fetch) for the limits.

```javascript
const response = await fb.http.fetch('https://dav.example.com/music/album.flac', {
  fb2k: {
    saveTo: 'C:\\Music\\album.flac',
    onProgress: ({ bytes, total }) => console.log(bytes, total),
  },
});
if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
await response.arrayBuffer(); // resolves once the file is in place
```

## requestLocalAccess(origin, reason)

Signature: `fb.http.requestLocalAccess(origin: string, reason: string): Promise<HttpRequestLocalAccessResponse>`

Asks the user to let this page reach a service on this computer through `fetch()`, such as a local AI model. It resolves at once when the endpoint is already allowed; otherwise the host shows a dialog with `reason` as the page's words and resolves with `granted` once the user answers. Allowed endpoints are stored by template name or, for development servers and URL pages, by origin, and the user can revoke them under Preferences > Display > WebView2 UI. A refusal is not kept.

`origin` names the endpoint as the page's URLs write it: `http://localhost:11434` and `http://127.0.0.1:11434` are different endpoints.

```javascript
const res = await fb.http.requestLocalAccess('http://127.0.0.1:11434', 'Chat with the AI model that runs on this computer');
if (res.success && res.granted) {
  const reply = await fb.http.fetch('http://127.0.0.1:11434/api/tags');
  console.log(await reply.json());
}
```

## get(url, options?)

Signature: `fb.http.get(url: string, options?: HttpRequestOptions): Promise<HttpResponse | HttpBinaryResponse>`

Dispatches a GET request. Host requests are asynchronous by default, so the immediate result is normally `{ success, requestId, async: true }`; the final response is emitted as `http:response`. Pass `{ async: false }` for a direct full response, or use `request()` to await the event-driven result.

```javascript
const response = await fb.http.get('https://api.example.com/data', { async: false });
```

## post(url, body?, options?)

Signature: `fb.http.post(url: string, body?: JsonValue, options?: HttpRequestOptions): Promise<HttpResponse | HttpBinaryResponse>`

Dispatches a POST request. The host sends strings as given, serializes objects and arrays as JSON, and sends an empty body for other values.

```javascript
const receipt = await fb.http.post('https://api.example.com/submit', { title: 'test' });
if (receipt.success === false) throw new Error(receipt.error);
```

## put(url, body?, options?)

Signature: `fb.http.put(url: string, body?: JsonValue, options?: HttpRequestOptions): Promise<HttpResponse | HttpBinaryResponse>`

Dispatches a PUT request using the same body and option semantics as `post()`.

```javascript
await fb.http.put('https://api.example.com/items/42', { title: 'Renamed' });
```

## delete(url, body?, options?)

Signature: `fb.http.delete(url: string, body?: JsonValue, options?: HttpRequestOptions): Promise<HttpResponse | HttpBinaryResponse>`

Dispatches a DELETE request. The optional body is the second positional argument.

```javascript
await fb.http.delete('https://api.example.com/items/42');
```

## patch(url, body?, options?)

Signature: `fb.http.patch(url: string, body?: JsonValue, options?: HttpRequestOptions): Promise<HttpResponse | HttpBinaryResponse>`

Dispatches a PATCH request using the same body and option semantics as `post()`.

```javascript
await fb.http.patch('https://api.example.com/items/42', { title: 'Renamed' });
```

## head(url, options?)

Signature: `fb.http.head(url: string, options?: Omit<HttpRequestOptions, 'responseType'>): Promise<HttpHeadResponse>`

Dispatches a HEAD request. Like `get()`, it is asynchronous by default: pass `{ async: false }` for a direct response; otherwise the result arrives via `http:response`. A synchronous response may include the parsed `contentLength` convenience field.

```javascript
const res = await fb.http.head('https://example.com/file.zip', { async: false });
if (res.success === false) throw new Error(res.error);
console.log(res.status, res.contentLength);
```

## request(url, options?)

Signature: `fb.http.request(url: string, options?: HttpRequestOptions): Promise<HttpGetSuccess | HttpBinarySuccess>`

::: warning Deprecated
Use [`fetch()`](#fetch-input-init), which supports every method and streams the body. `request()` remains available throughout 2.x.
:::

Performs an event-driven GET and resolves once the matching `http:response` event arrives; a synchronous host response is handled as well. `options.timeout` applies to each network phase on the host. After the asynchronous receipt arrives, the SDK waits for the event for `options.timeout + 5000` ms, 35 seconds by default. To set that limit yourself, pass `options.signal`, for example `AbortSignal.timeout(300000)` for a large or slow response; the client-side timeout then does not apply, and aborting the signal cancels the request on the host and rejects with the signal's reason (2.3.0+). The SDK removes its event listener and clears the timeout on every completion path.

Unlike other methods, `request()` resolves only on a successful response and rejects on failure: a host-reported failure throws an `Error` with its `error` string as the message; a failure delivered via `http:response` attaches the full payload to the `response` property of the `Error` instance. Client watchdog timeout also triggers rejection.

```javascript
try {
  const response = await fb.http.request('https://api.example.com/data');
  console.log(response.status, response.body);
} catch (err) {
  console.error('Request failed:', err);
}
```

## download(url, saveTo, options?)

Signature: `fb.http.download(url: string, saveTo: string, options?: HttpDownloadOptions): Promise<HttpDownloadResponse>`

Without `async`, the SDK waits for the download to finish and returns `status`, `bytesWritten` and `path` or a failure envelope, without the bridge’s 30-second wait limit (2.3.0+). The host timeout defaults to 60 seconds for connection and inactivity. The download limit is 500 MiB. Check `status` even on success because non-2xx responses can also replace the file. With `{ async: true }`, check `success` first. Preparation can fail before the host issues a receipt. Once you have a `requestId`, match it to `http:downloadComplete` for the outcome. With `{ async: false }`, the page waits up to 30 seconds for the host to finish writing the file.

```javascript
const receipt = await fb.http.download(
	'https://example.com/cover.jpg',
	'C:\\Covers\\cover.jpg',
	{ async: true }
);
```

## abort(requestId)

Signature: `fb.http.abort(requestId: string): Promise<HttpAbortResponse>`

Cancel a queued or running asynchronous request or download using its `requestId`. A queued request reports `CANCELLED` without waiting for a free worker. If the ID is unknown or the request has finished, `cancelled` is `false`.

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

Signature: `fb.http.disableDefaultDownloadLogger(): void`

Detaches the module-level logger that writes non-cancelled `http:downloadComplete` failures to `console.warn`. It skips downloads started without `async`, whose returned promise reports the failure. The operation is idempotent.

```javascript
fb.http.disableDefaultDownloadLogger();
fb.on('http:downloadComplete', (e) => {
	if (e.success === false && !e.cancelled) console.error('Download failed:', e.error);
});
```

## Request Options

| Field | Type | Description |
| --- | --- | --- |
| `headers` | `Record<string, string>` | Request headers |
| `timeout` | `number` | Host timeout in milliseconds; defaults to `30000` |
| `async` | `boolean` | Asynchronous dispatch when `true`; defaults to `true` for verbs |
| `redirect` | `'follow' \| 'error' \| 'manual'` | Redirect policy; defaults to `follow` |
| `responseType` | `'text' \| 'base64' \| 'arraybuffer' \| 'binary'` | Response decoding mode |
| `insecureTls` | `boolean` | Requests invalid-certificate bypass when the host advanced setting also permits it |
| `signal` | `AbortSignal` | Used by `request()` only: limits the whole request in place of the client-side timeout (2.3.0+) |

For `arraybuffer` or `binary`, `request()` and calls with `async: false` decode the response into an `ArrayBuffer`. In a raw `http:response` event, `body` is still a Base64 string. Avoid enabling `insecureTls` for requests carrying credentials or sensitive data. The deprecated `verifyTls` and `sync` options, as well as the `requestId` option of `download()`, have no effect and are omitted from host requests.

## Events

- `http:response` carries the receipt `requestId` and result: on success, it includes `status`, `headers`, `body`, and `responseType` (plus `contentLength` for HEAD when `Content-Length` is numeric); on failure, it includes `error` and `code` (plus `cancelled: true` when cancelled by `abort()`).
- `http:fetchHead`, `http:fetchChunk`, `http:fetchEnd` and `http:fetchProgress` carry a `fetch()` response; `fetch()` handles them itself. See [Events](../api/events.md#http-fetchhead).
- `http:downloadComplete` carries the `requestId`: on success, it includes `status`, `bytesWritten`, and `path`; on failure, it includes `error` and `code` (plus `cancelled: true` when cancelled by `abort()`).
