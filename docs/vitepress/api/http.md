# Http API

Provides WinHTTP-backed network request methods supporting GET, POST, PUT, DELETE, PATCH, HEAD, streamed responses, file downloads, and cancellation. For new code, prefer `http.fetch`, through the SDK's [`fb.http.fetch`](../sdk/http.md#fetch-input-init).

::: warning Security Restrictions

- Only `http://` and `https://` protocols are permitted.
- Private and local-network destinations are blocked by default for SSRF mitigation (including IPv4/IPv6 private ranges).
- **Redirect security**: SSRF rules are re-evaluated on every redirect hop (up to 10 redirects).
- Single response body size is capped at 100 MB; single download size is capped at 500 MB.
- At most 10 requests run at once, including downloads and calls with `async: false`. Later requests wait in a queue; when 64 are already waiting, a new request fails with `OPERATION_FAILED`. `http.fetch` has its own limits: 16 running and 64 waiting.
- Detailed diagnostic information is returned when TLS handshake fails.
- An option in foobar2000's Advanced Preferences allows requests to local-network destinations. Pages cannot change it.
- Intended strictly for trusted external endpoints.

:::

## Custom User-Agent

Set `headers: { 'User-Agent': 'MyTheme/1.0' }` to identify your theme. This works for GET, POST, PUT, DELETE, PATCH, HEAD and downloads. Without an override, the host sends `foo_ui_webview2/<version> (WinHTTP)`, where `<version>` is the component version.

Custom headers apply only to the initial request. After a redirect, they are omitted and `User-Agent` returns to the host default. Use the final URL directly when a service requires your User-Agent on every request.

## Shared request options

`http.get`, `http.post`, `http.put`, `http.delete`, and `http.patch` share identical parameters, except that the latter four add an optional `body`. `http.head` omits `responseType`, and `http.download` adds `saveTo` with synchronous default execution and 60000 ms default timeout.

### HTTP method support matrix

| Method | Request body | Response body | Default timeout | Notes |
| --- | --- | --- | --- | --- |
| `http.get` | No | Yes | 30000 ms | Standard GET request |
| `http.post` | Yes | Yes | 30000 ms | Sends string or JSON object/array |
| `http.put` | Yes | Yes | 30000 ms | Replaces target resource |
| `http.delete` | Optional | Yes | 30000 ms | Deletes target resource |
| `http.patch` | Yes | Yes | 30000 ms | Partial resource update |
| `http.head` | No | Headers only | 30000 ms | No `responseType`; returns headers and optional `contentLength` |
| `http.download` | No | File on disk | 60000 ms | Saves directly to `saveTo`; synchronous by default |

### responseType values

| Value | Raw body type (C++ backend) | Decoded type via SDK facade |
| --- | --- | --- |
| `text` | UTF-8 string | `string` |
| `base64` | Base64 string | `string` |
| `arraybuffer` | Base64 string (internal transport) | `ArrayBuffer` (auto-decoded by SDK) |
| `binary` | Base64 string (`arraybuffer` alias) | `ArrayBuffer` (same as above) |

::: tip Binary Response Handling
When calling through the SDK facade `fb.http.get(url, { responseType: 'arraybuffer' })`, `body` is automatically decoded into an `ArrayBuffer`. When calling directly via `bridge.invoke('http.get', ...)`, `body` remains a Base64-encoded string and must be decoded manually by the theme.
:::

## http

### http.abort

<!-- api-schema:begin http.abort -->
Cancel a queued or running asynchronous request or download. The completion event reports `CANCELLED`. Queued requests need not wait for a free worker to report cancellation.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `requestId` | `string` | Yes | Id from the receipt of the request or download. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `requestId` | `string` | The id, as given. |
| `cancelled` | `boolean` | `true` when the request was still running and has been told to stop; `false` when it had already ended or never existed. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
const res = await fb2k.invoke('http.get', { url: 'https://example.com/large' });
if (res.success === false) throw new Error(res.error);
const { requestId } = res;
await fb2k.invoke('http.abort', { requestId });
```

### http.delete

<!-- api-schema:begin http.delete -->
Send a DELETE request; otherwise the same as `http.get`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `url` | `string` | Yes | Request URL; only `http` and `https` are allowed. Must not be empty. |
| `body` | `any` | No | Request body: a string is sent as it is, an object or array as its JSON text, and any other value as an empty body. |
| `headers` | `Record<string, string>` | No | Custom request headers. `User-Agent` overrides the host default on the initial request. A header whose name or value contains a line break is dropped. Custom headers are omitted after a redirect, including `User-Agent`, so redirected requests use the host default. |
| `timeout` | `integer` | No | Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less keeps the WinHTTP defaults. Default: `30000`. |
| `async` | `boolean` | No | Return a receipt at once and deliver the response as `http:response`; `false` blocks until the response is in, and `fb2k.invoke()` stops waiting for it after 30 seconds. Default: `true`. |
| `redirect` | `"follow" \| "error" \| "manual"` | No | `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect; `manual` returns the redirect response as it is. Default: `"follow"`. |
| `responseType` | `"text" \| "base64" \| "arraybuffer" \| "binary"` | No | `text` returns the body as text; `base64`, and its spellings `arraybuffer` and `binary`, return it Base64-encoded. Default: `"text"`. |
| `insecureTls` | `boolean` | No | Accept invalid or self-signed certificates; takes effect only when the host setting allows insecure TLS as well. Default: `false`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `requestId` | `string` | Id of the request; present in an async receipt. `http:response` and `http.abort` use it. |
| `async` | `boolean` | `true` in an async receipt. |
| `status` | `integer` | HTTP status code; present in a synchronous response. |
| `headers` | `Record<string, string>` | Response headers by name; of repeated headers the last one wins. Present in a synchronous response. |
| `body` | `string` | Response body, as text or Base64 according to `responseType`; present in a synchronous response. |
| `responseType` | `"text" \| "base64"` | `text` or `base64`, the encoding of `body`; present in a synchronous response. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
await fb2k.invoke('http.delete', { url: 'https://example.com/api/items/1' });
```

### http.download

<!-- api-schema:begin http.download -->
Download a URL to a file. The host expands path variables and creates missing parent directories. By default the call waits for the file. With `async: true`, preparation failures still fail the call directly. Once the call returns a receipt, the outcome arrives as `http:downloadComplete`. Downloads over 500 MB fail with `OPERATION_FAILED`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `url` | `string` | Yes | URL to download; only `http` and `https` are allowed. Must not be empty. |
| `saveTo` | `string` | Yes | File to write; path variables are expanded and missing folders are created. The download is written to `<saveTo>.part` and replaces an existing file only when it completes, so a failed download leaves the existing file unchanged. Must not be empty. |
| `headers` | `Record<string, string>` | No | Custom request headers. `User-Agent` overrides the host default on the initial request. A header whose name or value contains a line break is dropped. Custom headers are omitted after a redirect, including `User-Agent`, so redirected requests use the host default. |
| `timeout` | `integer` | No | Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less keeps the WinHTTP defaults. Default: `60000`. |
| `async` | `boolean` | No | Return a receipt at once and deliver the outcome as `http:downloadComplete`; `false` blocks until the file is written, and `fb2k.invoke()` stops waiting for it after 30 seconds, so pass `true` for a download that can take longer. Default: `false`. |
| `redirect` | `"follow" \| "error" \| "manual"` | No | `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect; `manual` saves the redirect response as it is. Default: `"follow"`. |
| `insecureTls` | `boolean` | No | Accept invalid or self-signed certificates; takes effect only when the host setting allows insecure TLS as well. Default: `false`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `requestId` | `string` | Id of the download; present in an async receipt. `http:downloadComplete` and `http.abort` use it. |
| `async` | `boolean` | `true` in an async receipt. |
| `message` | `string` | `Download started` in an async receipt. |
| `status` | `integer` | HTTP status code; present when the download finished synchronously. |
| `bytesWritten` | `integer` | Bytes written; present when the download finished synchronously. |
| `path` | `string` | The file written, with path variables expanded; present when the download finished synchronously. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

Unlike the other `http` methods, `async` defaults to `false` here, so the call resolves only once the file is written.

```js
const result = await fb2k.invoke('http.download', {
    url: 'https://example.com/cover.jpg',
    saveTo: 'C:\\Temp\\cover.jpg',
});
```

### http.fetch

Requires component version 2.4.0 or later.

<!-- api-schema:begin http.fetch -->
Send a request and stream the response. Use the receipt's `requestId` to match events. A response starts with `http:fetchHead` and may include `http:fetchChunk` events. Wait for `http:fetchEnd` even if no headers arrive. Requests with `bodyFile` or `saveTo` also report progress on `http:fetchProgress`. Only the calling page receives these events. Navigating away or closing the page cancels the request. Requests to local, private or shared (`100.64.0.0/10`) addresses fail with `PERMISSION_DENIED` unless the host allows local network access or the endpoint is on this computer and has been approved through `http.requestLocalAccess`. The host does not automatically send the current Windows user's credentials to servers. The SDK exposes this method as `fb.http.fetch` following WHATWG Fetch.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `url` | `string` | Yes | Request URL; only `http` and `https` are allowed. Must not be empty. |
| `method` | `string` | No | HTTP method: any RFC 9110 token except `CONNECT`, `TRACE` and `TRACK`, such as `PROPFIND` for WebDAV. `DELETE`, `GET`, `HEAD`, `OPTIONS`, `PATCH`, `POST` and `PUT` match in any case and are sent in uppercase; other methods are sent as given. Any other value fails with `INVALID_PARAMS`. Default: `"GET"`. |
| `headers` | `Record<string, string>` | No | Request headers. A header whose name or value contains a line break is dropped. They are kept across same-origin redirects. A cross-origin redirect drops `Authorization`, `Proxy-Authorization`, `Cookie` and `Host`. |
| `body` | `string` | No | Request body sent as UTF-8 text. Give at most one of `body`, `bodyBase64` and `bodyFile`. |
| `bodyBase64` | `string` | No | Request body as Base64-encoded bytes. Give at most one of `body`, `bodyBase64` and `bodyFile`. |
| `bodyFile` | `string` | No | File sent as the request body. Path variables are expanded. The host sets no `Content-Type`; give one in `headers`. The file is read again from the start when the request is sent again, after an authentication challenge or a redirect that keeps the body. A file that cannot be read, is 4 GiB or larger, or gets shorter while it is sent ends the request with `OPERATION_FAILED`. Give at most one of `body`, `bodyBase64` and `bodyFile`. Must not be empty. |
| `saveTo` | `string` | No | File that a `2xx` response body is written to instead of `http:fetchChunk`. Path variables are expanded and missing folders are created. The body goes to `<saveTo>.part`, which replaces the file before `http:fetchEnd` is sent; after a failure or cancellation the existing file is unchanged. The body of a response with another status is not written and arrives in `http:fetchChunk`. Fails with `INVALID_PARAMS` for a `HEAD` request. Must not be empty. |
| `connectTimeout` | `integer` | No | Milliseconds allowed for each redirect hop to resolve, connect and start sending; `0` or less means no limit. Default: `30000`. |
| `idleTimeout` | `integer` | No | Milliseconds allowed between two pieces of progress once the request is being sent, such as waiting for the response or the next piece of the body; `0` or less means no limit. Time the host spends paused, waiting for the page to take earlier pieces, does not count. Default: `300000`. |
| `totalTimeout` | `integer` | No | Milliseconds allowed for the whole request, from the call to the end of the body, including time spent queued behind other requests; `0` or less means no limit. Default: `0`. |
| `redirect` | `"follow" \| "error" \| "manual"` | No | `follow` follows up to 10 redirects; `error` ends the request with `OPERATION_FAILED` on a redirect; `manual` returns the redirect response as it is. A redirect from HTTPS to HTTP is always refused. 303 changes the method to `GET` unless it is `GET` or `HEAD`, and 301 and 302 change `POST` to `GET`. A change to `GET` drops the body. Default: `"follow"`. |
| `insecureTls` | `boolean` | No | Accept invalid or self-signed certificates; takes effect only when the host setting allows insecure TLS as well. Default: `false`. |
| `maxBytes` | `integer` | No | Largest response body accepted, in bytes. A larger body ends the request with `OPERATION_FAILED`. At least `1`. Default: `104857600`. |
| `username` | `string` | No | User name for HTTP authentication, as in `XMLHttpRequest.open`. When the server answers 401 and accepts Negotiate, NTLM, Digest or Basic, the host answers once with `username` and `password`, preferring the schemes in that order, and sends the request again. A second 401 reaches the page as the response. After a redirect to another origin the host no longer answers. Requests with a user name use connections of their own for each template or page, origin and user name. Must not be empty. |
| `password` | `string` | No | Password for `username`. Requires `username`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `requestId` | `string` | Id of the request. Its events and `http.abort` use it. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

Call it through the SDK's [`fb.http.fetch`](../sdk/http.md#fetch-input-init), which turns the receipt and the events into a standard `Response`. Calling the method directly:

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

### http.get

<!-- api-schema:begin http.get -->
Send a GET request. By default the call returns a receipt at once and the response arrives as `http:response` carrying the same `requestId`; with `async: false` the host blocks until the response is in and returns it. Requests to a local or private network address fail with `PERMISSION_DENIED` unless the host setting allows them, checked again at every redirect.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `url` | `string` | Yes | Request URL; only `http` and `https` are allowed. Must not be empty. |
| `headers` | `Record<string, string>` | No | Custom request headers. `User-Agent` overrides the host default on the initial request. A header whose name or value contains a line break is dropped. Custom headers are omitted after a redirect, including `User-Agent`, so redirected requests use the host default. |
| `timeout` | `integer` | No | Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less keeps the WinHTTP defaults. Default: `30000`. |
| `async` | `boolean` | No | Return a receipt at once and deliver the response as `http:response`; `false` blocks until the response is in, and `fb2k.invoke()` stops waiting for it after 30 seconds. Default: `true`. |
| `redirect` | `"follow" \| "error" \| "manual"` | No | `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect; `manual` returns the redirect response as it is. Default: `"follow"`. |
| `responseType` | `"text" \| "base64" \| "arraybuffer" \| "binary"` | No | `text` returns the body as text; `base64`, and its spellings `arraybuffer` and `binary`, return it Base64-encoded. Default: `"text"`. |
| `insecureTls` | `boolean` | No | Accept invalid or self-signed certificates; takes effect only when the host setting allows insecure TLS as well. Default: `false`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `requestId` | `string` | Id of the request; present in an async receipt. `http:response` and `http.abort` use it. |
| `async` | `boolean` | `true` in an async receipt. |
| `status` | `integer` | HTTP status code; present in a synchronous response. |
| `headers` | `Record<string, string>` | Response headers by name; of repeated headers the last one wins. Present in a synchronous response. |
| `body` | `string` | Response body, as text or Base64 according to `responseType`; present in a synchronous response. |
| `responseType` | `"text" \| "base64"` | `text` or `base64`, the encoding of `body`; present in a synchronous response. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
// async is the default: the response arrives on the http:response event
const res2 = await fb2k.invoke('http.get', { url: 'https://example.com/api' });
if (res2.success === false) throw new Error(res2.error);
const { requestId } = res2;

// pass async: false to receive status, headers, and body directly
const res = await fb2k.invoke('http.get', { url: 'https://example.com/api', async: false });
```

### http.head

<!-- api-schema:begin http.head -->
Send a HEAD request; otherwise the same as `http.get`. The response body is always empty text, and `contentLength` is added when the server sends a numeric `Content-Length`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `url` | `string` | Yes | Request URL; only `http` and `https` are allowed. Must not be empty. |
| `headers` | `Record<string, string>` | No | Custom request headers. `User-Agent` overrides the host default on the initial request. A header whose name or value contains a line break is dropped. Custom headers are omitted after a redirect, including `User-Agent`, so redirected requests use the host default. |
| `timeout` | `integer` | No | Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less keeps the WinHTTP defaults. Default: `30000`. |
| `async` | `boolean` | No | Return a receipt at once and deliver the response as `http:response`; `false` blocks until the response is in, and `fb2k.invoke()` stops waiting for it after 30 seconds. Default: `true`. |
| `redirect` | `"follow" \| "error" \| "manual"` | No | `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect; `manual` returns the redirect response as it is. Default: `"follow"`. |
| `insecureTls` | `boolean` | No | Accept invalid or self-signed certificates; takes effect only when the host setting allows insecure TLS as well. Default: `false`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `requestId` | `string` | Id of the request; present in an async receipt. `http:response` and `http.abort` use it. |
| `async` | `boolean` | `true` in an async receipt. |
| `status` | `integer` | HTTP status code; present in a synchronous response. |
| `headers` | `Record<string, string>` | Response headers by name; of repeated headers the last one wins. Present in a synchronous response. |
| `body` | `string` | Always empty; present in a synchronous response. |
| `responseType` | `"text" \| "base64"` | Always `text`; present in a synchronous response. |
| `contentLength` | `integer` | The `Content-Length` header as a number; present in a synchronous response when the server sends one that parses. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

`contentLength` is present only on a synchronous call whose response carried that header.

```js
const res = await fb2k.invoke('http.head', { url: 'https://example.com/file.zip', async: false });
```

### http.patch

<!-- api-schema:begin http.patch -->
Send a PATCH request; otherwise the same as `http.get`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `url` | `string` | Yes | Request URL; only `http` and `https` are allowed. Must not be empty. |
| `body` | `any` | No | Request body: a string is sent as it is, an object or array as its JSON text, and any other value as an empty body. |
| `headers` | `Record<string, string>` | No | Custom request headers. `User-Agent` overrides the host default on the initial request. A header whose name or value contains a line break is dropped. Custom headers are omitted after a redirect, including `User-Agent`, so redirected requests use the host default. |
| `timeout` | `integer` | No | Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less keeps the WinHTTP defaults. Default: `30000`. |
| `async` | `boolean` | No | Return a receipt at once and deliver the response as `http:response`; `false` blocks until the response is in, and `fb2k.invoke()` stops waiting for it after 30 seconds. Default: `true`. |
| `redirect` | `"follow" \| "error" \| "manual"` | No | `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect; `manual` returns the redirect response as it is. Default: `"follow"`. |
| `responseType` | `"text" \| "base64" \| "arraybuffer" \| "binary"` | No | `text` returns the body as text; `base64`, and its spellings `arraybuffer` and `binary`, return it Base64-encoded. Default: `"text"`. |
| `insecureTls` | `boolean` | No | Accept invalid or self-signed certificates; takes effect only when the host setting allows insecure TLS as well. Default: `false`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `requestId` | `string` | Id of the request; present in an async receipt. `http:response` and `http.abort` use it. |
| `async` | `boolean` | `true` in an async receipt. |
| `status` | `integer` | HTTP status code; present in a synchronous response. |
| `headers` | `Record<string, string>` | Response headers by name; of repeated headers the last one wins. Present in a synchronous response. |
| `body` | `string` | Response body, as text or Base64 according to `responseType`; present in a synchronous response. |
| `responseType` | `"text" \| "base64"` | `text` or `base64`, the encoding of `body`; present in a synchronous response. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
await fb2k.invoke('http.patch', {
    url: 'https://example.com/api/items/1',
    body: { rating: 5 },
    headers: { 'Content-Type': 'application/json' },
});
```

### http.post

<!-- api-schema:begin http.post -->
Send a POST request; otherwise the same as `http.get`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `url` | `string` | Yes | Request URL; only `http` and `https` are allowed. Must not be empty. |
| `body` | `any` | No | Request body: a string is sent as it is, an object or array as its JSON text, and any other value as an empty body. |
| `headers` | `Record<string, string>` | No | Custom request headers. `User-Agent` overrides the host default on the initial request. A header whose name or value contains a line break is dropped. Custom headers are omitted after a redirect, including `User-Agent`, so redirected requests use the host default. |
| `timeout` | `integer` | No | Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less keeps the WinHTTP defaults. Default: `30000`. |
| `async` | `boolean` | No | Return a receipt at once and deliver the response as `http:response`; `false` blocks until the response is in, and `fb2k.invoke()` stops waiting for it after 30 seconds. Default: `true`. |
| `redirect` | `"follow" \| "error" \| "manual"` | No | `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect; `manual` returns the redirect response as it is. Default: `"follow"`. |
| `responseType` | `"text" \| "base64" \| "arraybuffer" \| "binary"` | No | `text` returns the body as text; `base64`, and its spellings `arraybuffer` and `binary`, return it Base64-encoded. Default: `"text"`. |
| `insecureTls` | `boolean` | No | Accept invalid or self-signed certificates; takes effect only when the host setting allows insecure TLS as well. Default: `false`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `requestId` | `string` | Id of the request; present in an async receipt. `http:response` and `http.abort` use it. |
| `async` | `boolean` | `true` in an async receipt. |
| `status` | `integer` | HTTP status code; present in a synchronous response. |
| `headers` | `Record<string, string>` | Response headers by name; of repeated headers the last one wins. Present in a synchronous response. |
| `body` | `string` | Response body, as text or Base64 according to `responseType`; present in a synchronous response. |
| `responseType` | `"text" \| "base64"` | `text` or `base64`, the encoding of `body`; present in a synchronous response. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
await fb2k.invoke('http.post', {
    url: 'https://example.com/api/items',
    body: { title: 'New item' },
    headers: { 'Content-Type': 'application/json' },
});
```

### http.requestLocalAccess

<!-- api-schema:begin http.requestLocalAccess -->
Ask the user to let this page reach a service on this computer through `http.fetch`, such as Ollama at `http://127.0.0.1:11434`. When the endpoint is already allowed for this page, the call answers at once. Otherwise the host shows a dialog that names the template or page, the endpoint and `reason`, and the call answers when the user chooses. Each template, development server and URL page has its own list of allowed endpoints, which the user can revoke in Preferences; a refusal is not kept. Fails with `INVALID_PARAMS` when `origin` is not an endpoint on this computer, with `PERMISSION_DENIED` for built-in pages, pages in the component folder and pages that navigated away from the address the host loaded, and with `OPERATION_FAILED` while another such dialog is open. When the host setting allows local network access, `http.fetch` reaches every local address without this call.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `origin` | `string` | Yes | The endpoint, as `http` or `https`, a host of `localhost`, an address in `127.0.0.0/8` or `[::1]`, and an optional port, with no path, for example `http://127.0.0.1:11434`. `http://localhost:11434` and `http://127.0.0.1:11434` are different endpoints: request the one that the page's URLs use. Must not be empty. |
| `reason` | `string` | Yes | Why the theme needs the endpoint, shown in the dialog as the theme's words; at most 200 characters. Must not be empty. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `granted` | `boolean` | Whether the page may reach the endpoint through `http.fetch`. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

Ask once before the first request, then call `http.fetch` with the same origin:

```js
const res = await fb2k.invoke('http.requestLocalAccess', {
    origin: 'http://127.0.0.1:11434',
    reason: 'Chat with the AI model that runs on this computer',
});
if (res.success === false) throw new Error(res.error);
if (!res.granted) console.log('The user did not allow it');
```

### http.put

<!-- api-schema:begin http.put -->
Send a PUT request; otherwise the same as `http.get`.

| Parameter | Type | Required | Description |
| --- | --- | --- | --- |
| `url` | `string` | Yes | Request URL; only `http` and `https` are allowed. Must not be empty. |
| `body` | `any` | No | Request body: a string is sent as it is, an object or array as its JSON text, and any other value as an empty body. |
| `headers` | `Record<string, string>` | No | Custom request headers. `User-Agent` overrides the host default on the initial request. A header whose name or value contains a line break is dropped. Custom headers are omitted after a redirect, including `User-Agent`, so redirected requests use the host default. |
| `timeout` | `integer` | No | Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less keeps the WinHTTP defaults. Default: `30000`. |
| `async` | `boolean` | No | Return a receipt at once and deliver the response as `http:response`; `false` blocks until the response is in, and `fb2k.invoke()` stops waiting for it after 30 seconds. Default: `true`. |
| `redirect` | `"follow" \| "error" \| "manual"` | No | `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect; `manual` returns the redirect response as it is. Default: `"follow"`. |
| `responseType` | `"text" \| "base64" \| "arraybuffer" \| "binary"` | No | `text` returns the body as text; `base64`, and its spellings `arraybuffer` and `binary`, return it Base64-encoded. Default: `"text"`. |
| `insecureTls` | `boolean` | No | Accept invalid or self-signed certificates; takes effect only when the host setting allows insecure TLS as well. Default: `false`. |

**Returns**

| Field | Type | Description |
| --- | --- | --- |
| `requestId` | `string` | Id of the request; present in an async receipt. `http:response` and `http.abort` use it. |
| `async` | `boolean` | `true` in an async receipt. |
| `status` | `integer` | HTTP status code; present in a synchronous response. |
| `headers` | `Record<string, string>` | Response headers by name; of repeated headers the last one wins. Present in a synchronous response. |
| `body` | `string` | Response body, as text or Base64 according to `responseType`; present in a synchronous response. |
| `responseType` | `"text" \| "base64"` | `text` or `base64`, the encoding of `body`; present in a synchronous response. |

`success` is `true` on success. On failure the response is `{ success: false, error, code }`; see [Error codes](../reference/errors.md) for `code`.
<!-- api-schema:end -->

```js
await fb2k.invoke('http.put', {
    url: 'https://example.com/api/items/1',
    body: { title: 'Updated' },
    headers: { 'Content-Type': 'application/json' },
});
```

## Request lifecycle and security

- `http.fetch` differs from the other methods: its events go only to the page that made the request, and navigating away or closing that page cancels the request. It follows the Fetch standard for redirects, refuses redirects from HTTPS to HTTP, uses HTTP/2 when the server supports it, lowercases response header names, and does not send the current Windows user's credentials to servers.

- `http.get`, `http.post`, `http.put`, `http.delete`, `http.patch`, and `http.head` default to asynchronous execution. Their immediate `success: true` response means only that dispatch succeeded and contains `requestId`; it is not the HTTP result. Final results are sent to the invoking window as `http:response` and must be correlated by `requestId`.
- The SDK `fb.http.request()` helper waits for the matching completion event; use it when application code needs an awaited final result without manually subscribing to `http:response`.
- The SDK convenience call `fb.http.get(` is a facade over the same invoke contract and may decode binary response bodies for its caller.
- For synchronous execution, pass `async: false`. Successful non-download responses include `status`, `headers`, `body`, and `responseType`. A successful synchronous or asynchronous HEAD response may additionally include numeric `contentLength` when the response exposes `Content-Length`.
- `http.download` defaults to synchronous execution. With `async: true`, its final result is emitted as `http:downloadComplete` with `requestId`; `http.abort` requests cancellation of an active asynchronous request.
- Only `http` and `https` URLs are accepted. Private or local-network destinations are denied unless the host's Advanced Settings permits them; redirects are checked again at every hop and the redirect limit is 10.
- Failures carry `code`, in the reply and in the `http:response` / `http:downloadComplete` events alike: `PERMISSION_DENIED` for a denied local or private destination, `INVALID_PARAMS` for a URL that does not parse or whose scheme is not `http` or `https`, `CANCELLED` (with `cancelled: true`) after `http.abort`, and `OPERATION_FAILED` for network errors, `redirect: "error"` meeting a redirect (with `status`), and the size limits.
- `insecureTls: true` takes effect only when the caller opts in **and** the host's invalid-certificate setting is enabled. This bypass is unsuitable for public Internet traffic.

::: warning Security Risks
Enabling `insecureTls` skips all certificate verification (including expired certificates, hostname mismatches, and untrusted CAs). Use this only in controlled scenarios:

- Accessing internal services with self-signed certificates
- Local development and debugging
- **Never enable this for public Internet traffic** — it completely disables HTTPS man-in-the-middle protections

A safer alternative is to import the target CA certificate into the system trusted root store.
:::

- Response bodies are limited to 100 MB and downloads to 500 MB. `http.download.saveTo` is checked at the [`FileWrite`](/reference/permissions#filewrite) level, like the destinations of `file.*`.
