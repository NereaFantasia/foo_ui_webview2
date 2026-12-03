/**
 * http.* 的实机回归：宿主经 WinHTTP 访问套件进程内的 node:http 服务。
 *
 * 服务监听 127.0.0.1 的随机端口，宿主默认拒绝本地网络地址。页面不能修改这项高级设置，
 * 所以要先在首选项中打开“Allow HTTP access to local network”，否则套件记为 blocked。
 * 下载写到 %TEMP% 下的临时目录（saveTo 只允许 profile 与 temp 目录），结束时删除。
 * 不涉及播放与音量。
 */

import { createServer } from "node:http";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";

import {
    blockedError,
    closeClient,
    connectBridgePage,
    createBridge,
    createEventCollector,
    createRecorder,
    report,
} from "./lib/e2e-harness.mjs";

const LOCAL_NETWORK_GUID = "{A1B2C3D6-E5F6-7890-1234-56789ABCDEF2}";
// 页面不能写入的安全条目：本地网络、保留的不安全 HTTP、无效 TLS 证书
const SECURITY_GUIDS = [
    LOCAL_NETWORK_GUID,
    "{A1B2C3D7-E5F6-7890-1234-56789ABCDEF3}",
    "{A1B2C3DC-E5F6-7890-1234-56789ABCDEF8}",
];
const recorder = createRecorder();
const runId = `e2e-http-${Date.now()}`;

// ---- 本地服务 ----

const requests = [];
const held = new Set();
let inFlight = 0;
let maxInFlight = 0;
const binary = Buffer.from(Array.from({ length: 256 }, (_, i) => i));

function route(url, req, res) {
    switch (url.pathname) {
    case "/echo": {
        const body = JSON.stringify({ method: req.method, body: req.body, ua: req.headers["user-agent"] ?? null });
        res.setHeader("X-Custom-Case", "kept");
        res.setHeader("X-Dup", ["first", "second"]);
        res.setHeader("Content-Type", "application/json");
        res.end(body);
        return;
    }
    case "/head":
        // 小写的 content-length：contentLength 查找不区分大小写
        res.writeHead(200, { "content-length": "1234" });
        res.end();
        return;
    case "/dir/sub/redirect":
        res.writeHead(302, { Location: "../final?from=relative" });
        res.end();
        return;
    case "/dir/final":
        res.end("final");
        return;
    case "/see-other":
        res.writeHead(303, { Location: "/echo" });
        res.end();
        return;
    case "/truncate":
        res.writeHead(200, { "Content-Length": "100" });
        res.write("0123456789");
        setTimeout(() => req.socket.destroy(), 100);
        return;
    case "/hang":
        held.add(res);
        return;
    case "/slow":
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        setTimeout(() => {
            inFlight -= 1;
            res.end(url.searchParams.get("i") ?? "");
        }, Number(url.searchParams.get("ms") ?? 800));
        return;
    case "/gzip": {
        const zipped = gzipSync(Buffer.from("x".repeat(5000)));
        res.writeHead(200, { "Content-Encoding": "gzip", "Content-Length": String(zipped.length) });
        res.end(zipped);
        return;
    }
    case "/bin":
        res.writeHead(200, { "Content-Type": "application/octet-stream" });
        res.end(binary);
        return;
    case "/download":
        res.writeHead(200, { "Content-Length": "11" });
        res.end("download-ok");
        return;
    default:
        res.writeHead(404);
        res.end();
    }
}

const server = createServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
        const url = new URL(req.url, "http://127.0.0.1");
        req.body = Buffer.concat(chunks).toString("utf8");
        requests.push({ path: url.pathname, search: url.search, method: req.method, headers: req.headers, body: req.body });
        route(url, req, res);
    });
});

function requestsTo(path) {
    return requests.filter((item) => item.path === path);
}

// ---- 用例 ----

let client;
let bridge;
let fatalError;
let blocked = false;
let downloadDir;

async function call(method, params, timeoutMs) {
    const outcome = await bridge.invokeRaw(method, params, timeoutMs);
    return outcome?.kind === "result" ? outcome.value : { rejected: outcome };
}

function failedWith(result, code) {
    return result?.success === false && result.code === code;
}

try {
    ({ client } = await connectBridgePage());
    bridge = createBridge(client.Runtime, { invokeTimeoutMs: 15000 });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${server.address().port}`;

    const localNetwork = await call("config.getAdvancedConfigValue", { guid: LOCAL_NETWORK_GUID });
    if (localNetwork?.value !== true) {
        throw blockedError(
            "本地网络开关没有打开：在首选项 Advanced → Tools → WebView UI 中勾选 " +
                `Allow HTTP access to local network 后重跑（读到 ${JSON.stringify(localNetwork)}）`,
        );
    }

    // HT-01..03 同步请求与响应头
    const echo = await call("http.get", { url: `${base}/echo`, async: false });
    recorder.assertCase(
        "HT-01 a synchronous GET answers with the status, the body and the server's header names unchanged",
        echo?.success === true && echo.status === 200 && JSON.parse(echo.body).method === "GET" &&
            echo.headers?.["X-Custom-Case"] === "kept" && echo.headers?.["X-Dup"] === "second",
        { status: echo?.status, headers: echo?.headers },
        { status: 200, "X-Custom-Case": "kept", "X-Dup": "second" },
    );
    const ua = requestsTo("/echo").at(-1)?.headers["user-agent"];
    recorder.assertCase(
        "HT-02 the default User-Agent carries the component version",
        /^foo_ui_webview2\/\d+\.\d+\.\d+ \(WinHTTP\)$/.test(ua ?? ""),
        ua,
        "foo_ui_webview2/<x.y.z> (WinHTTP)",
    );
    const head = await call("http.head", { url: `${base}/head`, async: false });
    recorder.assertCase(
        "HT-03 HEAD reads contentLength from a lowercase content-length header",
        head?.success === true && head.contentLength === 1234 && head.body === "",
        head,
        { contentLength: 1234, body: "" },
    );

    // HT-04 请求体与方法
    const bodies = [];
    for (const [method, body] of [["http.post", { a: 1 }], ["http.put", "put-body"], ["http.patch", "patch-body"], ["http.delete", "delete-body"]]) {
        const result = await call(method, { url: `${base}/echo`, body, async: false });
        bodies.push(result?.success === true ? JSON.parse(result.body) : result);
    }
    recorder.assertCase(
        "HT-04 POST, PUT, PATCH and DELETE send their method and body; an object body goes as JSON text",
        JSON.stringify(bodies.map((item) => [item.method, item.body])) ===
            JSON.stringify([["POST", '{"a":1}'], ["PUT", "put-body"], ["PATCH", "patch-body"], ["DELETE", "delete-body"]]),
        bodies,
        "method and body echoed for each",
    );

    // HT-05..08 重定向
    const relative = await call("http.get", { url: `${base}/dir/sub/redirect`, headers: { "X-Test": "1" }, async: false });
    const finalHop = requestsTo("/dir/final").at(-1);
    recorder.assertCase(
        "HT-05 a relative Location is resolved against the request URL and followed (D1)",
        relative?.success === true && relative.status === 200 && relative.body === "final" &&
            finalHop?.search === "?from=relative",
        { result: relative, finalHop: finalHop && { path: finalHop.path, search: finalHop.search } },
        { status: 200, body: "final", path: "/dir/final?from=relative" },
    );
    recorder.assertCase(
        "HT-06 custom headers are sent on the first hop and dropped after a redirect",
        requestsTo("/dir/sub/redirect").at(-1)?.headers["x-test"] === "1" && finalHop?.headers["x-test"] === undefined,
        { first: requestsTo("/dir/sub/redirect").at(-1)?.headers["x-test"], final: finalHop?.headers["x-test"] },
        { first: "1", final: undefined },
    );
    const refused = await call("http.get", { url: `${base}/dir/sub/redirect`, redirect: "error", async: false });
    const manual = await call("http.get", { url: `${base}/dir/sub/redirect`, redirect: "manual", async: false });
    recorder.assertCase(
        "HT-07 redirect: error fails with the redirect status and manual returns the redirect itself",
        failedWith(refused, "OPERATION_FAILED") && refused.status === 302 && manual?.success === true && manual.status === 302,
        { refused, manual: manual?.status },
        { refused: "OPERATION_FAILED + status 302", manual: 302 },
    );
    const seeOther = await call("http.post", { url: `${base}/see-other`, body: "dropped", async: false });
    recorder.assertCase(
        "HT-08 a 303 after POST is followed as a GET without the body",
        seeOther?.success === true && JSON.parse(seeOther.body).method === "GET" && JSON.parse(seeOther.body).body === "",
        seeOther?.body,
        { method: "GET", body: "" },
    );

    // HT-09..11 截断、解压与二进制
    const truncated = await call("http.get", { url: `${base}/truncate`, async: false });
    recorder.assertCase(
        "HT-09 a body shorter than its Content-Length fails instead of passing as success (D2)",
        failedWith(truncated, "OPERATION_FAILED"),
        truncated,
        { success: false, code: "OPERATION_FAILED" },
    );
    const gzip = await call("http.get", { url: `${base}/gzip`, async: false });
    recorder.assertCase(
        "HT-10 a gzip response arrives decompressed",
        gzip?.success === true && gzip.body === "x".repeat(5000),
        { length: gzip?.body?.length, code: gzip?.code },
        { length: 5000 },
    );
    const bin = await call("http.get", { url: `${base}/bin`, responseType: "base64", async: false });
    recorder.assertCase(
        "HT-11 responseType base64 returns the bytes unchanged",
        bin?.success === true && bin.responseType === "base64" && Buffer.from(bin.body, "base64").equals(binary),
        { responseType: bin?.responseType, length: bin?.body?.length },
        { responseType: "base64", bytes: 256 },
    );

    // HT-12..14 异步、取消与超时
    const events = await createEventCollector(bridge, ["http:response", "http:downloadComplete"], { collectorId: runId });
    const asyncReceipt = await call("http.get", { url: `${base}/echo` });
    await events.waitFor((list) => list.some((e) => e.payload?.requestId === asyncReceipt?.requestId), { timeoutMs: 10000 });
    const asyncEvent = events.received.find((e) => e.payload?.requestId === asyncReceipt?.requestId)?.payload;
    recorder.assertCase(
        "HT-12 an async GET returns a receipt and delivers the response as http:response",
        asyncReceipt?.async === true && asyncEvent?.success === true && asyncEvent.status === 200,
        { receipt: asyncReceipt, event: asyncEvent && { success: asyncEvent.success, status: asyncEvent.status } },
        { receipt: { async: true }, event: { success: true, status: 200 } },
    );

    const hanging = await call("http.get", { url: `${base}/hang` });
    await new Promise((resolve) => setTimeout(resolve, 500));
    const abortStarted = Date.now();
    const aborted = await call("http.abort", { requestId: hanging?.requestId });
    await events.waitFor((list) => list.some((e) => e.payload?.requestId === hanging?.requestId), { timeoutMs: 5000 });
    const abortEvent = events.received.find((e) => e.payload?.requestId === hanging?.requestId);
    const unknownAbort = await call("http.abort", { requestId: "http_does_not_exist" });
    recorder.assertCase(
        "HT-13 http.abort ends a request still waiting for its response at once, with CANCELLED (D3)",
        aborted?.cancelled === true && abortEvent?.payload?.code === "CANCELLED" && abortEvent.payload.cancelled === true &&
            abortEvent.at - abortStarted < 2000 && unknownAbort?.cancelled === false,
        { aborted, event: abortEvent?.payload, elapsedMs: abortEvent ? abortEvent.at - abortStarted : null, unknownAbort },
        { cancelled: true, code: "CANCELLED", withinMs: 2000, unknown: false },
    );

    const timeoutStarted = Date.now();
    const timedOut = await call("http.get", { url: `${base}/hang`, timeout: 1000, async: false });
    const timeoutElapsed = Date.now() - timeoutStarted;
    recorder.assertCase(
        "HT-14 the timeout ends a request that gets no response",
        failedWith(timedOut, "OPERATION_FAILED") && /^Receive failed: .*timed out/i.test(timedOut.error) &&
            timeoutElapsed < 5000,
        { result: timedOut, elapsedMs: timeoutElapsed },
        { code: "OPERATION_FAILED", error: "/^Receive failed: .*timed out/", withinMs: 5000 },
    );

    // HT-15 超出并发上限的请求排队而不是失败（D6）
    maxInFlight = 0;
    const receipts = [];
    for (let i = 0; i < 12; ++i) receipts.push(await call("http.get", { url: `${base}/slow?ms=1500&i=${i}` }));
    const ids = new Set(receipts.map((item) => item?.requestId));
    await events.waitFor((list) => list.filter((e) => ids.has(e.payload?.requestId)).length >= ids.size, { timeoutMs: 15000 });
    const queued = events.received.filter((e) => ids.has(e.payload?.requestId)).map((e) => e.payload);
    recorder.assertCase(
        "HT-15 twelve concurrent requests all succeed, at most ten at a time (D6)",
        queued.length === 12 && queued.every((item) => item.success === true) && maxInFlight <= 10,
        { finished: queued.length, failures: queued.filter((item) => !item.success), maxInFlight },
        { finished: 12, failures: [], maxInFlight: "<= 10" },
    );

    // HT-16..18 下载
    const saveTo = `%TEMP%\\${runId}\\ok.bin`;
    const download = await call("http.download", { url: `${base}/download`, saveTo });
    const savedPath = download?.path;
    downloadDir = savedPath ? dirname(savedPath) : undefined;
    recorder.assertCase(
        "HT-16 a download writes the file, creates its folder and leaves no .part behind",
        download?.success === true && download.bytesWritten === 11 && savedPath &&
            readFileSync(savedPath, "utf8") === "download-ok" && !existsSync(`${savedPath}.part`),
        download,
        { bytesWritten: 11, content: "download-ok" },
    );

    let keepState;
    if (downloadDir) {
        const keepPath = join(downloadDir, "keep.bin");
        writeFileSync(keepPath, "original");
        const failedDownload = await call("http.download", { url: `${base}/truncate`, saveTo: `%TEMP%\\${runId}\\keep.bin` });
        keepState = {
            result: failedDownload,
            content: readFileSync(keepPath, "utf8"),
            partLeft: existsSync(`${keepPath}.part`),
        };
    }
    recorder.assertCase(
        "HT-17 a failed download leaves the existing file unchanged and removes the .part (D7)",
        failedWith(keepState?.result, "OPERATION_FAILED") && keepState.content === "original" && keepState.partLeft === false,
        keepState,
        { code: "OPERATION_FAILED", content: "original", partLeft: false },
    );

    const asyncDownload = await call("http.download", { url: `${base}/download`, saveTo: `%TEMP%\\${runId}\\async.bin`, async: true });
    await events.waitFor((list) => list.some((e) => e.payload?.requestId === asyncDownload?.requestId), { timeoutMs: 10000 });
    const downloadEvent = events.received.find((e) => e.payload?.requestId === asyncDownload?.requestId);
    recorder.assertCase(
        "HT-18 an async download returns a receipt and delivers http:downloadComplete",
        asyncDownload?.async === true && downloadEvent?.name === "http:downloadComplete" &&
            downloadEvent.payload.success === true && downloadEvent.payload.bytesWritten === 11,
        { receipt: asyncDownload, event: downloadEvent?.payload },
        { receipt: { async: true }, event: { success: true, bytesWritten: 11 } },
    );
    await events.stop();

    // HT-19 协议的拒绝；HT-20 页面写不了安全条目
    const scheme = await call("http.get", { url: "ftp://127.0.0.1/file", async: false });
    recorder.assertCase(
        "HT-19 a non-http URL fails with INVALID_PARAMS",
        failedWith(scheme, "INVALID_PARAMS"),
        scheme,
        { code: "INVALID_PARAMS" },
    );

    const writes = [];
    for (const guid of SECURITY_GUIDS) {
        const before = await call("config.getAdvancedConfigValue", { guid });
        const write = await call("config.setAdvancedConfigValue", { guid, value: !before?.value });
        const after = await call("config.getAdvancedConfigValue", { guid });
        writes.push({ guid, before: before?.value, write, after: after?.value });
    }
    recorder.assertCase(
        "HT-20 a page cannot write the security entries: each write fails with PERMISSION_DENIED and the value stays",
        writes.every((w) => typeof w.before === "boolean" && failedWith(w.write, "PERMISSION_DENIED") && w.after === w.before),
        writes,
        { code: "PERMISSION_DENIED", unchanged: true },
    );
} catch (error) {
    fatalError = error;
    blocked = Boolean(error?.blocked);
} finally {
    for (const res of held) res.destroy();
    if (downloadDir) rmSync(downloadDir, { recursive: true, force: true });
    server.close();
    await closeClient(client);
}

process.exit(report({ recorder, blocked, fatalError, extra: { suite: "e2e-http", runId } }));
