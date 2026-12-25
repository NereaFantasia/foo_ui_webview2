import type { Int, Json } from './common.js';

export interface Api {
  /**
   * Send a GET request. By default the call returns a receipt at once and the response arrives
   * as `http:response` carrying the same `requestId`; with `async: false` the host blocks until
   * the response is in and returns it. Requests to a local or private network address fail with
   * `PERMISSION_DENIED` unless the host setting allows them, checked again at every redirect.
   * @zh 发送 HTTP GET 请求（默认立即返回回执并通过携带相同 requestId 的 http:response 事件异步回送响应；传 async: false 时宿主阻塞至收到响应后直接返回；除非宿主高级设置明确允许，否则请求本地或局域网私有地址将以 PERMISSION_DENIED 拒绝，每次重定向均会重新校验）
   */
  get(params: RequestParams): RequestResult;

  /**
   * Send a POST request; otherwise the same as `http.get`.
   * @zh 发送 HTTP POST 请求（其余参数行为与 http.get 一致）
   */
  post(params: BodyRequestParams): RequestResult;

  /**
   * Send a PUT request; otherwise the same as `http.get`.
   * @zh 发送 HTTP PUT 请求（其余参数行为与 http.get 一致）
   */
  put(params: BodyRequestParams): RequestResult;

  /**
   * Send a DELETE request; otherwise the same as `http.get`.
   * @zh 发送 HTTP DELETE 请求（其余参数行为与 http.get 一致）
   */
  delete(params: BodyRequestParams): RequestResult;

  /**
   * Send a PATCH request; otherwise the same as `http.get`.
   * @zh 发送 HTTP PATCH 请求（其余参数行为与 http.get 一致）
   */
  patch(params: BodyRequestParams): RequestResult;

  /**
   * Send a HEAD request; otherwise the same as `http.get`. The response body is always empty
   * text, and `contentLength` is added when the server sends a numeric `Content-Length`.
   * @zh 发送 HTTP HEAD 请求（其余参数行为与 http.get 一致；响应体恒为空字符串，若服务器返回数字形式的 Content-Length 则同步附带 contentLength）
   */
  head(params: HeadParams): HeadResult;

  /**
   * Download a URL to a file. The host expands path variables and creates missing parent
   * directories. By default the call waits for the file. With `async: true`, preparation
   * failures still fail the call directly. Once the call returns a receipt, the outcome
   * arrives as `http:downloadComplete`. Downloads over 500 MB fail with `OPERATION_FAILED`.
   * @zh 将指定 URL 的内容下载到文件。宿主展开路径变量并创建缺失的父目录。默认等待文件写入完成。设置 `async: true` 后，准备阶段的错误仍由调用直接返回。收到回执后，通过 `http:downloadComplete` 获取最终结果。下载超过 500 MB 时以 `OPERATION_FAILED` 失败
   */
  download(params: DownloadParams): DownloadResult;

  /**
   * Cancel a queued or running asynchronous request or download. The completion event
   * reports `CANCELLED`. Queued requests need not wait for a free worker to report cancellation.
   * @zh 取消排队中或正在执行的异步 HTTP 请求或下载。完成事件会报告 `CANCELLED`。取消排队中的请求无需等待工作线程空闲
   */
  abort(params: AbortParams): AbortResult;

  /**
   * Send a request and stream the response. Use the receipt's `requestId` to match events.
   * A response starts with `http:fetchHead` and may include `http:fetchChunk` events.
   * Wait for `http:fetchEnd` even if no headers arrive. Requests with `bodyFile` or `saveTo`
   * also report progress on `http:fetchProgress`. Only the calling page receives these events.
   * Navigating away or closing the page cancels the request. Requests to local, private or
   * shared (`100.64.0.0/10`) addresses fail with `PERMISSION_DENIED` unless the host allows
   * local network access or the endpoint is on this computer and has been approved through
   * `http.requestLocalAccess`. The host does not automatically send the current Windows user's
   * credentials to servers. The SDK exposes this method as `fb.http.fetch` following WHATWG Fetch.
   * @zh 发送 HTTP 请求并流式接收响应。立即返回回执，用其中的 `requestId` 关联事件。响应以 `http:fetchHead` 开始，随后可能收到多个 `http:fetchChunk`。即使没有收到响应头，也要等待 `http:fetchEnd`。带 `bodyFile` 或 `saveTo` 的请求另发 `http:fetchProgress`。事件仅发给发起请求的页面，页面导航或关闭时请求随之取消。访问本机、私有网段或 `100.64.0.0/10` 地址时，宿主须允许本地网络，或已通过 `http.requestLocalAccess` 授权对应的本机端点，否则以 `PERMISSION_DENIED` 失败。宿主不会自动向服务器发送当前 Windows 用户的凭据。SDK 的 `fb.http.fetch` 按 WHATWG Fetch 封装本方法
   */
  fetch(params: FetchParams): FetchResult;

  /**
   * Ask the user to let this page reach a service on this computer through `http.fetch`, such as
   * Ollama at `http://127.0.0.1:11434`. When the endpoint is already allowed for this page, the
   * call answers at once. Otherwise the host shows a dialog that names the template or page, the
   * endpoint and `reason`, and the call answers when the user chooses. Each template, development
   * server and URL page has its own list of allowed endpoints, which the user can revoke in
   * Preferences; a refusal is not kept. Fails with `INVALID_PARAMS` when `origin` is not an
   * endpoint on this computer, with `PERMISSION_DENIED` for built-in pages, pages in the component
   * folder and pages that navigated away from the address the host loaded, and with
   * `OPERATION_FAILED` while another such dialog is open. When the host setting allows local
   * network access, `http.fetch` reaches every local address without this call.
   * @zh 请用户允许本页面经 http.fetch 访问本机上的服务，例如 http://127.0.0.1:11434 上的 Ollama（本页面已获准访问该端点时立即返回；否则宿主弹出对话框，写明模板或页面、端点与 reason，用户选择后返回；每个模板、开发服务器与 URL 页面各有一份获准端点的列表，用户可在首选项中撤销；拒绝不会被记住；origin 不是本机端点时以 INVALID_PARAMS 失败；内置页面、组件目录中的页面以及离开了宿主加载地址的页面以 PERMISSION_DENIED 失败；已有同类对话框打开时以 OPERATION_FAILED 失败；宿主高级设置允许本地网络时，http.fetch 无需本方法即可访问所有本地地址）
   */
  requestLocalAccess(params: RequestLocalAccessParams): RequestLocalAccessResult;
}

export interface Events {
  /**
   * The outcome of an async `http.get`, `http.post`, `http.put`, `http.delete`, `http.patch` or
   * `http.head`, carrying the receipt's `requestId`. On success it has the fields of the
   * synchronous response; on failure `error` and `code`, like a failed call. Sent to the page
   * that made the request, or to a page under the same top-level window when that one cannot be
   * found, or else to the main window's page.
   * @zh 异步 HTTP 请求结果事件（涵盖 get、post、put、delete、patch 或 head 调用，载荷携带回执中的 requestId；成功时包含各同步响应字段，失败时包含 error 与 code；定向派发给发起请求的页面，若页面不可达则派发给同一顶层窗口的其他页面或主窗口页面）
   * @delivery caller
   */
  response: ResponsePayload;

  /**
   * The outcome of `http.download` with `async: true`, carrying the receipt's `requestId`. On
   * success it has the fields of a synchronous download; on failure `error` and `code`.
   * Delivered like `http:response`.
   * @zh 异步 http.download 任务完成或失败事件（载荷携带回执中的 requestId；成功时包含各同步下载字段，失败时包含 error 与 code；投递范围规则同 http:response）
   * @delivery caller
   */
  downloadComplete: DownloadCompletePayload;

  /**
   * The status and headers of an `http.fetch` response, sent once before its body. Absent when
   * the request fails before a response arrives.
   * @zh http.fetch 的响应状态与响应头（在响应体之前发送一次；收到响应之前就失败的请求没有此事件）
   * @delivery caller
   */
  fetchHead: FetchHeadPayload;

  /**
   * A piece of an `http.fetch` response body. The host merges small reads and sends a piece once
   * 64 KiB has accumulated or 30 ms after the first unsent byte arrived.
   * @zh http.fetch 响应体的一段（宿主合并零碎的读取：攒满 64 KiB，或距第一个未发出的字节满 30 毫秒时发出一段）
   * @delivery caller
   */
  fetchChunk: FetchChunkPayload;

  /**
   * The final outcome of `http.fetch`, sent once after any response chunks. A worker startup
   * failure is reported here with `OPERATION_FAILED`, without a preceding `http:fetchHead`.
   * @zh `http.fetch` 的最终结果，在所有响应分块之后发送一次。工作线程启动失败时，直接通过此事件报告 `OPERATION_FAILED`，此前没有 `http:fetchHead`
   * @delivery caller
   */
  fetchEnd: FetchEndPayload;

  /**
   * Progress of an `http.fetch` request with `bodyFile` or `saveTo`, sent at most every 100 ms
   * and once more when a phase ends. Not sent while the page is suspended.
   * @zh 带 bodyFile 或 saveTo 的 http.fetch 请求的进度（最多每 100 毫秒发送一次，每个阶段结束时另发一次；页面挂起期间不发送）
   * @delivery caller
   */
  fetchProgress: FetchProgressPayload;
}

interface ResponsePayload {
  /**
   * Id from the receipt.
   * @zh 请求回执中分配的唯一标识符 requestId
   */
  requestId: string;
  /**
   * Whether a response came back. A response with an error status such as `404` is a success.
   * @zh 是否成功接收到 HTTP 响应（接收到 404 等 HTTP 错误状态码亦视为网络请求成功）
   */
  success: boolean;
  /**
   * HTTP status code: on success that of the response; on failure only when a redirect was
   * refused under `redirect: "error"`, that of the redirect.
   * @zh HTTP 状态码（请求成功时为服务端返回的状态码；仅当 redirect: "error" 拒绝重定向时作为失败原因提供重定向状态码）
   */
  status?: Int;
  /**
   * Response headers by name; of repeated headers the last one wins. Present on success.
   * @zh 响应头键值对（键名保持服务器给出的大小写；存在重复响应头时以最后出现的数值为准；请求成功时提供）
   */
  headers?: Record<string, string>;
  /**
   * Response body, as text or Base64 according to `responseType`; always empty for `http.head`.
   * Present on success.
   * @zh 响应体内容（依据 responseType 格式化为纯文本或 Base64 编码字符串；http.head 恒为空字符串；请求成功时提供）
   */
  body?: string;
  /**
   * `text` or `base64`, the encoding of `body`. Present on success.
   * @zh 响应体内容的编码格式（text 或 base64；请求成功时提供）
   */
  responseType?: 'text' | 'base64';
  /**
   * The `Content-Length` header as a number; present on success of `http.head` when the server
   * sends one that parses.
   * @zh 数值形式的 Content-Length 响应头（仅在 http.head 请求成功且服务端返回合法数字时提供）
   */
  contentLength?: Int;
  /**
   * Why the request failed; present on failure.
   * @zh 请求失败的具体错误原因描述（仅在请求失败时提供）
   */
  error?: string;
  /**
   * The error code: `INVALID_PARAMS` for a URL that is not `http` or `https`,
   * `PERMISSION_DENIED` for a local or private network address the host setting does not allow,
   * `CANCELLED` after `http.abort`, `OPERATION_FAILED` otherwise. Present on failure.
   * @zh 错误码代码（URL 非 http/https 时为 INVALID_PARAMS；未授权访问本地或局域网私有地址为 PERMISSION_DENIED；被 http.abort 中止为 CANCELLED；其余网络错误为 OPERATION_FAILED；仅在失败时提供）
   */
  code?: 'INVALID_PARAMS' | 'PERMISSION_DENIED' | 'CANCELLED' | 'OPERATION_FAILED';
  /**
   * `true` when the request was cancelled by `http.abort`; absent otherwise.
   * @zh 请求是否由 http.abort 主动中止（仅在被取消时为 true，其余情况缺省）
   */
  cancelled?: boolean;
}

interface DownloadCompletePayload {
  /**
   * Id from the receipt.
   * @zh 下载任务回执中分配的唯一标识符 requestId
   */
  requestId: string;
  /**
   * Whether the file was written. A response with an error status such as `404` is saved and
   * counts as a success.
   * @zh 文件是否已成功写入本地磁盘（服务端返回 404 等响应内容亦会写入并视为成功）
   */
  success: boolean;
  /**
   * HTTP status code: on success that of the response; on failure only when a redirect was
   * refused under `redirect: "error"`, that of the redirect.
   * @zh HTTP 状态码（成功时为服务端响应码；仅在 redirect: "error" 拦截重定向时提供重定向状态码）
   */
  status?: Int;
  /**
   * Bytes written; present on success.
   * @zh 实际写入磁盘的文件总字节数（仅在成功时提供）
   */
  bytesWritten?: Int;
  /**
   * The file written, with path variables expanded; present on success.
   * @zh 实际写入文件的完整绝对路径（已展开路径变量；仅在成功时提供）
   */
  path?: string;
  /**
   * Why the download failed; present on failure.
   * @zh 下载失败的具体错误原因描述（仅在失败时提供）
   */
  error?: string;
  /**
   * The error code, as in `http:response`. Present on failure.
   * @zh 错误码代码（规则同 http:response；仅在失败时提供）
   */
  code?: 'INVALID_PARAMS' | 'PERMISSION_DENIED' | 'CANCELLED' | 'OPERATION_FAILED';
  /**
   * `true` when the download was cancelled by `http.abort`; absent otherwise.
   * @zh 下载任务是否由 http.abort 主动中止（仅在被取消时为 true，其余情况缺省）
   */
  cancelled?: boolean;
}

interface RequestParams {
  /**
   * Request URL; only `http` and `https` are allowed.
   * @zh 目标请求 URL（仅支持 http 与 https 协议）
   * @minLength 1
   */
  url: string;
  /**
   * Custom request headers. `User-Agent` overrides the host default on the initial request.
   * A header whose name or value contains a line break is dropped. Custom headers are omitted
   * after a redirect, including `User-Agent`, so redirected requests use the host default.
   * @zh 自定义 HTTP 请求头（User-Agent 可覆盖首次请求的宿主默认值；键名或键值包含换行符的请求头将被直接丢弃；发生重定向后将丢弃全部自定义头并恢复 User-Agent 为宿主默认值）
   */
  headers?: Record<string, string>;
  /**
   * Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less
   * keeps the WinHTTP defaults.
   * @zh 域名解析、建立连接、发送数据与接收响应各自的超时时间（单位毫秒；传入 0 或负数保留 WinHTTP 默认值）
   * @default 30000
   */
  timeout?: Int;
  /**
   * Return a receipt at once and deliver the response as `http:response`; `false` blocks until
   * the response is in, and `fb2k.invoke()` stops waiting for it after 30 seconds.
   * @zh 是否以异步模式执行（默认 true，立即返回任务回执并通过 http:response 派发响应；传 false 时阻塞当前调用至接收到响应，fb2k.invoke() 最多等待 30 秒）
   * @default true
   */
  async?: boolean;
  /**
   * `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect;
   * `manual` returns the redirect response as it is.
   * @zh 重定向处理策略（follow 最多自动跟随 10 次重定向；error 在遇到重定向时以 OPERATION_FAILED 报错；manual 原样返回重定向响应）
   * @default "follow"
   */
  redirect?: 'follow' | 'error' | 'manual';
  /**
   * `text` returns the body as text; `base64`, and its spellings `arraybuffer` and `binary`,
   * return it Base64-encoded.
   * @zh 响应体数据格式（text 返回纯文本；base64 及其别名 arraybuffer、binary 返回 Base64 编码字符串）
   * @default "text"
   */
  responseType?: 'text' | 'base64' | 'arraybuffer' | 'binary';
  /**
   * Accept invalid or self-signed certificates; takes effect only when the host setting allows
   * insecure TLS as well.
   * @zh 是否接受无效或自签名 TLS 证书（仅在宿主高级设置中同时启用了不安全 TLS 选项时方可生效）
   * @default false
   */
  insecureTls?: boolean;
}

interface BodyRequestParams {
  /**
   * Request URL; only `http` and `https` are allowed.
   * @zh 目标请求 URL（仅支持 http 与 https 协议）
   * @minLength 1
   */
  url: string;
  /**
   * Request body: a string is sent as it is, an object or array as its JSON text, and any other
   * value as an empty body.
   * @zh 请求体内容（字符串原样发送，对象或数组序列化为 JSON 文本发送，其余类型作为空请求体发送）
   */
  body?: Json;
  /**
   * Custom request headers. `User-Agent` overrides the host default on the initial request.
   * A header whose name or value contains a line break is dropped. Custom headers are omitted
   * after a redirect, including `User-Agent`, so redirected requests use the host default.
   * @zh 自定义 HTTP 请求头（User-Agent 可覆盖首次请求的宿主默认值；键名或键值包含换行符的请求头将被直接丢弃；发生重定向后将丢弃全部自定义头并恢复 User-Agent 为宿主默认值）
   */
  headers?: Record<string, string>;
  /**
   * Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less
   * keeps the WinHTTP defaults.
   * @zh 域名解析、建立连接、发送数据与接收响应各自的超时时间（单位毫秒；传入 0 或负数保留 WinHTTP 默认值）
   * @default 30000
   */
  timeout?: Int;
  /**
   * Return a receipt at once and deliver the response as `http:response`; `false` blocks until
   * the response is in, and `fb2k.invoke()` stops waiting for it after 30 seconds.
   * @zh 是否以异步模式执行（默认 true，立即返回任务回执并通过 http:response 派发响应；传 false 时阻塞当前调用至接收到响应，fb2k.invoke() 最多等待 30 秒）
   * @default true
   */
  async?: boolean;
  /**
   * `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect;
   * `manual` returns the redirect response as it is.
   * @zh 重定向处理策略（follow 最多自动跟随 10 次重定向；error 在遇到重定向时以 OPERATION_FAILED 报错；manual 原样返回重定向响应）
   * @default "follow"
   */
  redirect?: 'follow' | 'error' | 'manual';
  /**
   * `text` returns the body as text; `base64`, and its spellings `arraybuffer` and `binary`,
   * return it Base64-encoded.
   * @zh 响应体数据格式（text 返回纯文本；base64 及其别名 arraybuffer、binary 返回 Base64 编码字符串）
   * @default "text"
   */
  responseType?: 'text' | 'base64' | 'arraybuffer' | 'binary';
  /**
   * Accept invalid or self-signed certificates; takes effect only when the host setting allows
   * insecure TLS as well.
   * @zh 是否接受无效或自签名 TLS 证书（仅在宿主高级设置中同时启用了不安全 TLS 选项时方可生效）
   * @default false
   */
  insecureTls?: boolean;
}

interface HeadParams {
  /**
   * Request URL; only `http` and `https` are allowed.
   * @zh 目标请求 URL（仅支持 http 与 https 协议）
   * @minLength 1
   */
  url: string;
  /**
   * Custom request headers. `User-Agent` overrides the host default on the initial request.
   * A header whose name or value contains a line break is dropped. Custom headers are omitted
   * after a redirect, including `User-Agent`, so redirected requests use the host default.
   * @zh 自定义 HTTP 请求头（User-Agent 可覆盖首次请求的宿主默认值；键名或键值包含换行符的请求头将被直接丢弃；发生重定向后将丢弃全部自定义头并恢复 User-Agent 为宿主默认值）
   */
  headers?: Record<string, string>;
  /**
   * Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less
   * keeps the WinHTTP defaults.
   * @zh 域名解析、建立连接、发送数据与接收响应各自的超时时间（单位毫秒；传入 0 或负数保留 WinHTTP 默认值）
   * @default 30000
   */
  timeout?: Int;
  /**
   * Return a receipt at once and deliver the response as `http:response`; `false` blocks until
   * the response is in, and `fb2k.invoke()` stops waiting for it after 30 seconds.
   * @zh 是否以异步模式执行（默认 true，立即返回任务回执并通过 http:response 派发响应；传 false 时阻塞当前调用至接收到响应，fb2k.invoke() 最多等待 30 秒）
   * @default true
   */
  async?: boolean;
  /**
   * `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect;
   * `manual` returns the redirect response as it is.
   * @zh 重定向处理策略（follow 最多自动跟随 10 次重定向；error 在遇到重定向时以 OPERATION_FAILED 报错；manual 原样返回重定向响应）
   * @default "follow"
   */
  redirect?: 'follow' | 'error' | 'manual';
  /**
   * Accept invalid or self-signed certificates; takes effect only when the host setting allows
   * insecure TLS as well.
   * @zh 是否接受无效或自签名 TLS 证书（仅在宿主高级设置中同时启用了不安全 TLS 选项时方可生效）
   * @default false
   */
  insecureTls?: boolean;
}

interface RequestResult {
  /**
   * Id of the request; present in an async receipt. `http:response` and `http.abort` use it.
   * @zh 异步请求任务分配的唯一标识符 requestId（仅在异步回执中提供，用于关联 http:response 或传给 http.abort）
   */
  requestId?: string;
  /**
   * `true` in an async receipt.
   * @zh 是否为异步任务回执（异步模式下固定为 true）
   */
  async?: boolean;
  /**
   * HTTP status code; present in a synchronous response.
   * @zh HTTP 状态码（仅在同步请求完成时提供）
   */
  status?: Int;
  /**
   * Response headers by name; of repeated headers the last one wins. Present in a synchronous
   * response.
   * @zh 响应头键值对（键名保持服务器给出的大小写；重复响应头以最后出现的数值为准；仅在同步请求完成时提供）
   */
  headers?: Record<string, string>;
  /**
   * Response body, as text or Base64 according to `responseType`; present in a synchronous
   * response.
   * @zh 响应体内容（依据 responseType 格式化；仅在同步请求完成时提供）
   */
  body?: string;
  /**
   * `text` or `base64`, the encoding of `body`; present in a synchronous response.
   * @zh 响应体内容的编码格式（text 或 base64；仅在同步请求完成时提供）
   */
  responseType?: 'text' | 'base64';
}

interface HeadResult {
  /**
   * Id of the request; present in an async receipt. `http:response` and `http.abort` use it.
   * @zh 异步请求任务分配的唯一标识符 requestId（仅在异步回执中提供，用于关联 http:response 或传给 http.abort）
   */
  requestId?: string;
  /**
   * `true` in an async receipt.
   * @zh 是否为异步任务回执（异步模式下固定为 true）
   */
  async?: boolean;
  /**
   * HTTP status code; present in a synchronous response.
   * @zh HTTP 状态码（仅在同步请求完成时提供）
   */
  status?: Int;
  /**
   * Response headers by name; of repeated headers the last one wins. Present in a synchronous
   * response.
   * @zh 响应头键值对（键名保持服务器给出的大小写；重复响应头以最后出现的数值为准；仅在同步请求完成时提供）
   */
  headers?: Record<string, string>;
  /**
   * Always empty; present in a synchronous response.
   * @zh 响应体内容（HEAD 请求固定为空字符串；仅在同步请求完成时提供）
   */
  body?: string;
  /**
   * Always `text`; present in a synchronous response.
   * @zh 响应体编码格式（HEAD 请求固定为 text；仅在同步请求完成时提供）
   */
  responseType?: 'text' | 'base64';
  /**
   * The `Content-Length` header as a number; present in a synchronous response when the server
   * sends one that parses.
   * @zh 数值形式的 Content-Length 响应头（仅在同步请求完成且服务端返回合法数字时提供）
   */
  contentLength?: Int;
}

// ---- download ----

interface DownloadParams {
  /**
   * URL to download; only `http` and `https` are allowed.
   * @zh 目标下载资源的 URL（仅支持 http 与 https 协议）
   * @minLength 1
   */
  url: string;
  /**
   * File to write; path variables are expanded and missing folders are created. The download is
   * written to `<saveTo>.part` and replaces an existing file only when it completes, so a failed
   * download leaves the existing file unchanged.
   * @zh 待保存的目标文件路径（支持路径变量展开并自动创建缺失的父级目录；下载先写入 `<saveTo>.part`，完成后才替换已有文件，下载失败时已有文件保持不变）
   * @minLength 1
   * @security FileWrite
   */
  saveTo: string;
  /**
   * Custom request headers. `User-Agent` overrides the host default on the initial request.
   * A header whose name or value contains a line break is dropped. Custom headers are omitted
   * after a redirect, including `User-Agent`, so redirected requests use the host default.
   * @zh 自定义 HTTP 请求头（User-Agent 可覆盖首次请求的宿主默认值；包含换行符的请求头将被丢弃；发生重定向后将丢弃自定义头）
   */
  headers?: Record<string, string>;
  /**
   * Timeout in milliseconds for resolving, connecting, sending and receiving each; `0` or less
   * keeps the WinHTTP defaults.
   * @zh 各阶段网络超时时间（单位毫秒；传入 0 或负数保留 WinHTTP 默认值）
   * @default 60000
   */
  timeout?: Int;
  /**
   * Return a receipt at once and deliver the outcome as `http:downloadComplete`; `false` blocks
   * until the file is written, and `fb2k.invoke()` stops waiting for it after 30 seconds, so pass
   * `true` for a download that can take longer.
   * @zh 是否以异步模式下载（默认 false，阻塞调用至文件写入完成，fb2k.invoke() 最多等待 30 秒，可能更久的下载请传 true；传 true 立即返回回执并通过 http:downloadComplete 派发结果）
   * @default false
   */
  async?: boolean;
  /**
   * `follow` follows up to 10 redirects; `error` fails with `OPERATION_FAILED` on a redirect;
   * `manual` saves the redirect response as it is.
   * @zh 重定向处理策略（follow 最多跟随 10 次重定向；error 遇到重定向报错；manual 原样保存重定向响应）
   * @default "follow"
   */
  redirect?: 'follow' | 'error' | 'manual';
  /**
   * Accept invalid or self-signed certificates; takes effect only when the host setting allows
   * insecure TLS as well.
   * @zh 是否允许无效或自签名 TLS 证书（须宿主全局设置开启方可生效）
   * @default false
   */
  insecureTls?: boolean;
}

interface DownloadResult {
  /**
   * Id of the download; present in an async receipt. `http:downloadComplete` and `http.abort`
   * use it.
   * @zh 异步下载任务分配的唯一标识符 requestId（仅在异步回执中提供）
   */
  requestId?: string;
  /**
   * `true` in an async receipt.
   * @zh 是否为异步任务回执（异步模式下固定为 true）
   */
  async?: boolean;
  /**
   * `Download started` in an async receipt.
   * @zh 异步任务启动状态描述（异步回执中固定为 Download started）
   */
  message?: string;
  /**
   * HTTP status code; present when the download finished synchronously.
   * @zh HTTP 状态码（仅在同步下载完成时提供）
   */
  status?: Int;
  /**
   * Bytes written; present when the download finished synchronously.
   * @zh 实际写入磁盘的文件总字节数（仅在同步下载完成时提供）
   */
  bytesWritten?: Int;
  /**
   * The file written, with path variables expanded; present when the download finished
   * synchronously.
   * @zh 实际写入文件的完整绝对路径（已展开路径变量；仅在同步下载完成时提供）
   */
  path?: string;
}

// ---- abort ----

interface AbortParams {
  /**
   * Id from the receipt of the request or download.
   * @zh 待中止请求或下载任务的唯一标识符 requestId
   * @minLength 1
   */
  requestId: string;
}

interface AbortResult {
  /**
   * The id, as given.
   * @zh 传入的任务标识符 requestId
   */
  requestId: string;
  /**
   * `true` when the request was still running and has been told to stop; `false` when it had
   * already ended or never existed.
   * @zh 任务中止结果（若请求仍在执行且已发送中止信号则为 true；若任务已结束或不存在则为 false）
   */
  cancelled: boolean;
}

// ---- fetch ----

interface FetchParams {
  /**
   * Request URL; only `http` and `https` are allowed.
   * @zh 目标请求 URL（仅支持 http 与 https 协议）
   * @minLength 1
   */
  url: string;
  /**
   * HTTP method: any RFC 9110 token except `CONNECT`, `TRACE` and `TRACK`, such as `PROPFIND` for
   * WebDAV. `DELETE`, `GET`, `HEAD`, `OPTIONS`, `PATCH`, `POST` and `PUT` match in any case and are
   * sent in uppercase; other methods are sent as given. Any other value fails with
   * `INVALID_PARAMS`.
   * @zh 请求方法（RFC 9110 的 token，CONNECT、TRACE、TRACK 除外，例如 WebDAV 的 PROPFIND；DELETE、GET、HEAD、OPTIONS、PATCH、POST、PUT 不区分大小写，按大写发送；其他方法原样发送；不合规的值以 INVALID_PARAMS 失败）
   * @default "GET"
   */
  method?: string;
  /**
   * Request headers. A header whose name or value contains a line break is dropped. They are kept
   * across same-origin redirects. A cross-origin redirect drops `Authorization`,
   * `Proxy-Authorization`, `Cookie` and `Host`.
   * @zh 请求头（键名或键值含换行符的请求头不发送；同源重定向后保留；跨源重定向去掉 Authorization、Proxy-Authorization、Cookie 与 Host）
   */
  headers?: Record<string, string>;
  /**
   * Request body sent as UTF-8 text. Give at most one of `body`, `bodyBase64` and `bodyFile`.
   * @zh 以 UTF-8 文本发送的请求体（body、bodyBase64 与 bodyFile 最多给一个）
   */
  body?: string;
  /**
   * Request body as Base64-encoded bytes. Give at most one of `body`, `bodyBase64` and
   * `bodyFile`.
   * @zh Base64 编码的二进制请求体（body、bodyBase64 与 bodyFile 最多给一个）
   */
  bodyBase64?: string;
  /**
   * File sent as the request body. Path variables are expanded. The host sets no `Content-Type`;
   * give one in `headers`. The file is read again from the start when the request is sent again,
   * after an authentication challenge or a redirect that keeps the body. A file that cannot be
   * read, is 4 GiB or larger, or gets shorter while it is sent ends the request with
   * `OPERATION_FAILED`. Give at most one of `body`, `bodyBase64` and `bodyFile`.
   * @zh 作为请求体发送的文件（支持路径变量展开；宿主不设 Content-Type，由 headers 给出；应答认证质询或跟随保留请求体的重定向而重发时，从文件开头重读；文件无法读取、不小于 4 GiB 或在发送期间变短时，请求以 OPERATION_FAILED 结束；body、bodyBase64 与 bodyFile 最多给一个）
   * @minLength 1
   * @security MediaRead
   */
  bodyFile?: string;
  /**
   * File that a `2xx` response body is written to instead of `http:fetchChunk`. Path variables
   * are expanded and missing folders are created. The body goes to `<saveTo>.part`, which
   * replaces the file before `http:fetchEnd` is sent; after a failure or cancellation the existing
   * file is unchanged. The body of a response with another status is not written and arrives in
   * `http:fetchChunk`. Fails with `INVALID_PARAMS` for a `HEAD` request.
   * @zh 2xx 响应体写入的文件，此时不发 http:fetchChunk（支持路径变量展开并自动创建缺失的父级目录；响应体先写入 `<saveTo>.part`，在 http:fetchEnd 发出之前替换目标文件；失败或取消后已有文件保持不变；其他状态码的响应体不写入文件，照常以 http:fetchChunk 送达；HEAD 请求给出本参数时以 INVALID_PARAMS 失败）
   * @minLength 1
   * @security FileWrite
   */
  saveTo?: string;
  /**
   * Milliseconds allowed for each redirect hop to resolve, connect and start sending; `0` or less
   * means no limit.
   * @zh 每一跳从解析、连接到开始发送请求的时限（单位毫秒；0 或负数表示不限）
   * @default 30000
   */
  connectTimeout?: Int;
  /**
   * Milliseconds allowed between two pieces of progress once the request is being sent, such as
   * waiting for the response or the next piece of the body; `0` or less means no limit. Time
   * the host spends paused, waiting for the page to take earlier pieces, does not count.
   * @zh 请求开始发送之后两次进展之间的时限，例如等待响应或等待下一段响应体（单位毫秒；0 或负数表示不限；宿主等待页面取走已发出的数据而暂停读取的时间不计入）
   * @default 300000
   */
  idleTimeout?: Int;
  /**
   * Milliseconds allowed for the whole request, from the call to the end of the body, including
   * time spent queued behind other requests; `0` or less means no limit.
   * @zh 整个请求的时限，从调用到响应体结束，包括排队等待的时间（单位毫秒；0 或负数表示不限）
   * @default 0
   */
  totalTimeout?: Int;
  /**
   * `follow` follows up to 10 redirects; `error` ends the request with `OPERATION_FAILED` on a
   * redirect; `manual` returns the redirect response as it is. A redirect from HTTPS to HTTP is
   * always refused. 303 changes the method to `GET` unless it is `GET` or `HEAD`, and 301 and 302
   * change `POST` to `GET`. A change to `GET` drops the body.
   * @zh 重定向处理策略（follow 最多跟随 10 次；error 遇到重定向时以 OPERATION_FAILED 结束；manual 原样返回重定向响应；从 HTTPS 重定向到 HTTP 一律拒绝；303 把 GET、HEAD 以外的方法改成 GET，301 与 302 只把 POST 改成 GET，改成 GET 时不再发送请求体）
   * @default "follow"
   */
  redirect?: 'follow' | 'error' | 'manual';
  /**
   * Accept invalid or self-signed certificates; takes effect only when the host setting allows
   * insecure TLS as well.
   * @zh 是否接受无效或自签名 TLS 证书（仅在宿主高级设置中同时启用了不安全 TLS 选项时方可生效）
   * @default false
   */
  insecureTls?: boolean;
  /**
   * Largest response body accepted, in bytes. A larger body ends the request with
   * `OPERATION_FAILED`.
   * @zh 可接受的响应体上限（单位字节；超出时请求以 OPERATION_FAILED 结束）
   * @default 104857600
   * @minimum 1
   */
  maxBytes?: Int;
  /**
   * User name for HTTP authentication, as in `XMLHttpRequest.open`. When the server answers 401
   * and accepts Negotiate, NTLM, Digest or Basic, the host answers once with `username` and
   * `password`, preferring the schemes in that order, and sends the request again. A second 401
   * reaches the page as the response. After a redirect to another origin the host no longer
   * answers. Requests with a user name use connections of their own for each template or page,
   * origin and user name.
   * @zh HTTP 认证的用户名，同 XMLHttpRequest.open（服务器返回 401 且接受 Negotiate、NTLM、Digest 或 Basic 时，宿主按此顺序择一，用 username 与 password 应答一次并重发请求；再次返回 401 时，该响应交给页面；重定向到其他来源之后不再应答；带用户名的请求按模板或页面、来源与用户名使用各自的连接）
   * @minLength 1
   */
  username?: string;
  /**
   * Password for `username`. Requires `username`.
   * @zh username 对应的密码（须同时给出 username）
   */
  password?: string;
}

interface FetchResult {
  /**
   * Id of the request. Its events and `http.abort` use it.
   * @zh 请求的唯一标识符（事件与 http.abort 都用它）
   */
  requestId: string;
}

interface FetchHeadPayload {
  /**
   * Id from the receipt.
   * @zh 回执中的 requestId
   */
  requestId: string;
  /**
   * HTTP status code.
   * @zh HTTP 状态码
   */
  status: Int;
  /**
   * Response headers. Names are lowercase, and the values of a repeated header are joined with
   * `, `. `set-cookie` is in `setCookie` instead.
   * @zh 响应头（键名为小写；同名响应头的值以 ", " 连接；set-cookie 放在 setCookie 中）
   */
  headers: Record<string, string>;
  /**
   * Values of the `Set-Cookie` headers, one per header. Absent when the response has none.
   * @zh 各个 Set-Cookie 响应头的值，每行一项（响应没有 Set-Cookie 时应答里没有此字段）
   */
  setCookie?: string[];
  /**
   * URL of the response, after any redirects.
   * @zh 响应的地址（跟随重定向之后的最终地址）
   */
  url: string;
  /**
   * Whether a redirect was followed.
   * @zh 是否跟随过重定向
   */
  redirected: boolean;
  /**
   * The HTTP version used for the response.
   * @zh 响应实际使用的 HTTP 版本
   */
  protocol: 'http/1.1' | 'h2' | 'h3';
}

interface FetchChunkPayload {
  /**
   * Id from the receipt.
   * @zh 回执中的 requestId
   */
  requestId: string;
  /**
   * Position of this piece, counting from `0`.
   * @zh 本段的序号（从 0 开始）
   */
  seq: Int;
  /**
   * The bytes, Base64-encoded.
   * @zh Base64 编码的字节
   */
  data: string;
}

interface FetchEndPayload {
  /**
   * Id from the receipt.
   * @zh 回执中的 requestId
   */
  requestId: string;
  /**
   * Whether the whole body arrived. A response with an error status such as `404` is a success.
   * @zh 响应体是否完整收到（收到 404 等 HTTP 错误状态码也算成功）
   */
  success: boolean;
  /**
   * Bytes of the response body received.
   * @zh 收到的响应体字节数
   */
  bytes: Int;
  /**
   * HTTP status of the redirect that `redirect: "error"` refused; absent otherwise.
   * @zh redirect: "error" 拒绝的重定向的状态码（其余情况应答里没有此字段）
   */
  status?: Int;
  /**
   * The `saveTo` path with its variables expanded; present when the body was written to it.
   * @zh 展开路径变量后的 saveTo（响应体已写入该文件时提供）
   */
  path?: string;
  /**
   * Why the request failed; present on failure.
   * @zh 请求失败的原因（仅在失败时提供）
   */
  error?: string;
  /**
   * The error code: `INVALID_PARAMS` for a URL that is not `http` or `https`,
   * `PERMISSION_DENIED` for a network address the host setting does not allow, `CANCELLED` after
   * `http.abort` or when the page navigated or closed, `OPERATION_FAILED` otherwise. Present on
   * failure.
   * @zh 错误码（URL 不是 http 或 https 时为 INVALID_PARAMS；访问宿主设置不允许的网络地址为 PERMISSION_DENIED；被 http.abort 中止或页面导航、关闭时为 CANCELLED；其余为 OPERATION_FAILED；仅在失败时提供）
   */
  code?: 'INVALID_PARAMS' | 'PERMISSION_DENIED' | 'CANCELLED' | 'OPERATION_FAILED';
  /**
   * `true` when the request was cancelled; absent otherwise.
   * @zh 请求被取消时为 true（其余情况应答里没有此字段）
   */
  cancelled?: boolean;
}

interface FetchProgressPayload {
  /**
   * Id from the receipt.
   * @zh 回执中的 requestId
   */
  requestId: string;
  /**
   * `send` while `bodyFile` is sent, `receive` while the body is written to `saveTo`.
   * @zh send 表示正在发送 bodyFile，receive 表示正在写入 saveTo
   */
  phase: 'send' | 'receive';
  /**
   * Bytes moved so far in this phase. When the request is sent again, the `send` count starts
   * over from `0`.
   * @zh 本阶段已传输的字节数（请求重发时，send 阶段从 0 重新计数）
   */
  bytes: Int;
  /**
   * Bytes the phase will move: the file size for `send`, the response `Content-Length` for
   * `receive`. Absent when the response has no `Content-Length`, which is also the case when the
   * host decompressed it.
   * @zh 本阶段的总字节数（send 时为文件大小，receive 时取响应的 Content-Length；响应没有 Content-Length 时应答里没有此字段，宿主解压过的响应也是如此）
   */
  total?: Int;
}

// ---- requestLocalAccess ----

interface RequestLocalAccessParams {
  /**
   * The endpoint, as `http` or `https`, a host of `localhost`, an address in `127.0.0.0/8` or
   * `[::1]`, and an optional port, with no path, for example `http://127.0.0.1:11434`.
   * `http://localhost:11434` and `http://127.0.0.1:11434` are different endpoints: request the
   * one that the page's URLs use.
   * @zh 端点：协议为 http 或 https，主机为 localhost、127.0.0.0/8 中的地址或 [::1]，可带端口，不带路径，例如 http://127.0.0.1:11434（http://localhost:11434 与 http://127.0.0.1:11434 是两个端点，请申请页面请求地址里用的那个）
   * @minLength 1
   */
  origin: string;
  /**
   * Why the theme needs the endpoint, shown in the dialog as the theme's words; at most 200
   * characters.
   * @zh 主题需要访问该端点的理由（以主题的原话显示在对话框中；最多 200 个字符）
   * @minLength 1
   */
  reason: string;
}

interface RequestLocalAccessResult {
  /**
   * Whether the page may reach the endpoint through `http.fetch`.
   * @zh 本页面是否可以经 http.fetch 访问该端点
   */
  granted: boolean;
}
