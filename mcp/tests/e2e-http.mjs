/**
 * http.* 的实机回归：宿主经 WinHTTP 访问套件进程内的 node:http 服务。
 *
 * 服务监听 127.0.0.1 的随机端口，宿主默认拒绝本地网络地址。页面不能修改这项高级设置，
 * 所以要先在首选项中打开“Allow HTTP access to local network”，否则套件记为 blocked。
 * 下载写到 %TEMP% 下的临时目录，结束时删除。
 * 不涉及播放与音量。
 */

import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
let releaseRequests;
const queueGate = new Promise((resolve) => { releaseRequests = resolve; });
let inFlight = 0;
let maxInFlight = 0;
const binary = Buffer.from(Array.from({ length: 256 }, (_, i) => i));

// HTTP 认证的测试凭据与 Digest 质询（RFC 7616，MD5，qop=auth）
const AUTH_USER = "e2e-user";
const AUTH_PASSWORD = "e2e-pass";
const DIGEST_REALM = "e2e";
const DIGEST_NONCE = "e2e-nonce-0001";
const md5 = (text) => createHash("md5").update(text).digest("hex");

function digestValid(req) {
    const header = req.headers.authorization ?? "";
    if (!header.startsWith("Digest ")) return false;
    const fields = Object.fromEntries(
        [...header.slice(7).matchAll(/(\w+)=(?:"([^"]*)"|([^,\s]+))/g)].map((m) => [m[1], m[2] ?? m[3]]),
    );
    const ha1 = md5(`${fields.username}:${DIGEST_REALM}:${AUTH_PASSWORD}`);
    const ha2 = md5(`${req.method}:${fields.uri}`);
    const expected = md5(`${ha1}:${fields.nonce}:${fields.nc}:${fields.cnonce}:${fields.qop}:${ha2}`);
    return fields.username === AUTH_USER && fields.nonce === DIGEST_NONCE && fields.response === expected;
}

function authorized(res, req) {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ method: req.method, body: req.body }));
}

function route(url, req, res) {
    switch (url.pathname) {
    case "/echo": {
        const body = JSON.stringify({ method: req.method, body: req.body, ua: req.headers["user-agent"] ?? null,
            contentType: req.headers["content-type"] ?? null });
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
    case "/queue-hold":
        queueGate.then(() => res.end("done"));
        return;
    case "/queue-cancel":
        res.end("unexpected");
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
    case "/no-content":
        res.writeHead(204);
        res.end();
        return;
    case "/reset-content":
        res.writeHead(205, { "Content-Length": "0" });
        res.end();
        return;
    case "/cookies":
        res.setHeader("Set-Cookie", ["a=1; Path=/", "b=2; Expires=Wed, 21 Oct 2026 07:28:00 GMT"]);
        res.end("cookies");
        return;
    case "/sse": {
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        let n = 0;
        const timer = setInterval(() => {
            res.write(`data: ${n}\n\n`);
            if (++n === 3) {
                clearInterval(timer);
                res.end();
            }
        }, 300);
        return;
    }
    case "/to-same":
        res.writeHead(Number(url.searchParams.get("status")), { Location: "/echo" });
        res.end();
        return;
    case "/basic": {
        const expected = `Basic ${Buffer.from(`${AUTH_USER}:${AUTH_PASSWORD}`).toString("base64")}`;
        if (req.headers.authorization === expected) {
            authorized(res, req);
        } else {
            res.writeHead(401, { "WWW-Authenticate": `Basic realm="${DIGEST_REALM}"` });
            res.end("unauthorized");
        }
        return;
    }
    case "/digest":
        if (digestValid(req)) {
            authorized(res, req);
        } else {
            res.writeHead(401, {
                "WWW-Authenticate": `Digest realm="${DIGEST_REALM}", qop="auth", nonce="${DIGEST_NONCE}", algorithm=MD5`,
            });
            res.end("unauthorized");
        }
        return;
    case "/to-cross-basic":
        res.writeHead(307, { Location: `http://localhost:${server.address().port}/basic` });
        res.end();
        return;
    case "/to-cross":
        // 主机名不同即为跨源
        res.writeHead(307, { Location: `http://localhost:${server.address().port}/echo` });
        res.end();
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

    // 先占用全部十个请求名额，直到排队任务报告取消才放行，避免靠延时猜测排队状态
    const holders = new Set();
    let waitingId;
    let cancelled;
    let completedWhileQueued;
    try {
        for (let i = 0; i < 10; ++i) {
            const receipt = await call("http.get", { url: `${base}/queue-hold?i=${i}`, timeout: 30000 });
            if (receipt?.requestId) holders.add(receipt.requestId);
        }
        waitingId = (await call("http.get", { url: `${base}/queue-cancel` }))?.requestId;
        if (waitingId) {
            cancelled = await call("http.abort", { requestId: waitingId });
            await events.waitFor((list) => list.some((e) => e.payload?.requestId === waitingId), { timeoutMs: 5000 });
            completedWhileQueued = events.received.some((e) => e.payload?.requestId === waitingId) &&
                !events.received.some((e) => holders.has(e.payload?.requestId));
        }
    } finally {
        releaseRequests();
    }
    await events.waitFor((list) => [...holders].every((id) => list.some((e) => e.payload?.requestId === id)),
        { timeoutMs: 15000 });
    const responses = events.received.filter((e) => e.payload?.requestId === waitingId);
    const finished = events.received.filter((e) => holders.has(e.payload?.requestId) && e.payload.success);
    recorder.assertCase(
        "HT-41 aborting a queued request delivers one cancellation before a worker is free",
        holders.size === 10 && finished.length === 10 && completedWhileQueued && cancelled?.cancelled === true &&
            responses.length === 1 && responses[0].name === "http:response" &&
            failedWith(responses[0].payload, "CANCELLED") && responses[0].payload.cancelled === true &&
            requestsTo("/queue-cancel").length === 0,
        { completedWhileQueued, cancelled, responses, finished: finished.length, sent: requestsTo("/queue-cancel").length },
        { completedWhileQueued: true, code: "CANCELLED", responses: 1, finished: 10, sent: 0 },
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

    // HT-21..27 http.fetch：回执、三种事件与 Fetch 标准的重定向
    const fetchEvents = await createEventCollector(bridge,
        ["http:fetchHead", "http:fetchChunk", "http:fetchEnd", "http:fetchProgress"], { collectorId: `${runId}-fetch` });
    const fetchOnce = async (params) => {
        const receipt = await call("http.fetch", params);
        const id = receipt?.requestId;
        if (!id) return { receipt };
        await fetchEvents.waitFor((list) => list.some((e) => e.name === "http:fetchEnd" && e.payload?.requestId === id),
            { timeoutMs: 15000 });
        const mine = fetchEvents.received.filter((e) => e.payload?.requestId === id);
        const chunks = mine.filter((e) => e.name === "http:fetchChunk");
        return {
            receipt,
            head: mine.find((e) => e.name === "http:fetchHead")?.payload,
            chunks,
            text: Buffer.concat(chunks.map((e) => Buffer.from(e.payload.data, "base64"))).toString("utf8"),
            end: mine.find((e) => e.name === "http:fetchEnd"),
            progress: mine.filter((e) => e.name === "http:fetchProgress").map((e) => e.payload),
        };
    };

    const posted = await fetchOnce({ url: `${base}/echo`, method: "POST", body: "fetch-body",
        headers: { "Content-Type": "text/plain" } });
    const postedEcho = posted.text ? JSON.parse(posted.text) : null;
    recorder.assertCase(
        "HT-21 http.fetch answers with a receipt, then a lowercase head, the body and the end",
        typeof posted.receipt?.requestId === "string" && posted.head?.status === 200 &&
            posted.head.headers?.["x-custom-case"] === "kept" && posted.head.headers?.["x-dup"] === "first, second" &&
            posted.head.protocol === "http/1.1" && posted.head.redirected === false &&
            postedEcho?.method === "POST" && postedEcho.body === "fetch-body" &&
            posted.end?.payload.success === true && posted.end.payload.bytes === Buffer.byteLength(posted.text) &&
            posted.chunks.every((e, i) => e.payload.seq === i),
        { receipt: posted.receipt, head: posted.head, echo: postedEcho, end: posted.end?.payload },
        { status: 200, "x-dup": "first, second", protocol: "http/1.1", method: "POST", body: "fetch-body" },
    );

    const sse = await fetchOnce({ url: `${base}/sse` });
    const firstChunkAt = sse.chunks[0]?.at;
    recorder.assertCase(
        "HT-22 a streamed response arrives piece by piece rather than at the end",
        sse.text === "data: 0\n\ndata: 1\n\ndata: 2\n\n" && sse.chunks.length >= 2 &&
            sse.end && sse.end.at - firstChunkAt >= 400,
        { chunks: sse.chunks.length, spanMs: sse.end && firstChunkAt ? sse.end.at - firstChunkAt : null, text: sse.text },
        { chunks: ">= 2", spanMs: ">= 400" },
    );

    const kept = await fetchOnce({ url: `${base}/to-same?status=307`, method: "POST", body: "keep-me",
        headers: { Authorization: "Bearer same", "X-Test": "1" } });
    const keptHop = requestsTo("/echo").at(-1);
    const changed = await fetchOnce({ url: `${base}/to-same?status=303`, method: "PUT", body: "drop-me",
        headers: { "Content-Type": "text/plain", "X-Test": "1" } });
    const changedEcho = changed.text ? JSON.parse(changed.text) : null;
    recorder.assertCase(
        "HT-23 same-origin redirects keep the headers; 307 keeps POST and its body, 303 turns PUT into a GET without body headers",
        kept.head?.redirected === true && kept.head.url === `${base}/echo` && JSON.parse(kept.text).method === "POST" &&
            JSON.parse(kept.text).body === "keep-me" && keptHop?.headers.authorization === "Bearer same" &&
            keptHop?.headers["x-test"] === "1" && changedEcho?.method === "GET" && changedEcho.body === "" &&
            changedEcho.contentType === null && requestsTo("/echo").at(-1)?.headers["x-test"] === "1",
        { kept: kept.text, keptHeaders: keptHop && { authorization: keptHop.headers.authorization, xTest: keptHop.headers["x-test"] },
            changed: changedEcho },
        { kept: "POST keep-me with Authorization and X-Test", changed: "GET, empty body, no Content-Type" },
    );

    const crossed = await fetchOnce({ url: `${base}/to-cross`, headers: { Authorization: "Bearer cross", Cookie: "c=1", "X-Test": "1" } });
    const crossHop = requestsTo("/echo").at(-1);
    recorder.assertCase(
        "HT-24 a cross-origin redirect drops Authorization and Cookie and keeps other headers",
        crossed.end?.payload.success === true && crossHop?.headers.host?.startsWith("localhost:") &&
            crossHop.headers.authorization === undefined && crossHop.headers.cookie === undefined &&
            crossHop.headers["x-test"] === "1",
        { end: crossed.end?.payload, hop: crossHop && { host: crossHop.headers.host, authorization: crossHop.headers.authorization,
            cookie: crossHop.headers.cookie, xTest: crossHop.headers["x-test"] } },
        { host: "localhost:<port>", authorization: undefined, cookie: undefined, xTest: "1" },
    );

    const binaryBody = await fetchOnce({ url: `${base}/echo`, method: "POST", bodyBase64: Buffer.from("bin-body").toString("base64") });
    const both = await call("http.fetch", { url: `${base}/echo`, method: "POST", body: "a", bodyBase64: "YQ==" });
    const cookies = await fetchOnce({ url: `${base}/cookies` });
    recorder.assertCase(
        "HT-25 bodyBase64 sends bytes, body with bodyBase64 fails with INVALID_PARAMS, and Set-Cookie lines stay separate",
        JSON.parse(binaryBody.text || "{}").body === "bin-body" && failedWith(both, "INVALID_PARAMS") &&
            JSON.stringify(cookies.head?.setCookie) === JSON.stringify(["a=1; Path=/", "b=2; Expires=Wed, 21 Oct 2026 07:28:00 GMT"]) &&
            cookies.head?.headers?.["set-cookie"] === undefined,
        { binary: binaryBody.text, both, setCookie: cookies.head?.setCookie },
        { binary: "bin-body", both: "INVALID_PARAMS", setCookie: 2 },
    );

    const hangReceipt = await call("http.fetch", { url: `${base}/hang` });
    await new Promise((resolve) => setTimeout(resolve, 500));
    const fetchAbortStarted = Date.now();
    const fetchAborted = await call("http.abort", { requestId: hangReceipt?.requestId });
    await fetchEvents.waitFor((list) => list.some((e) => e.name === "http:fetchEnd" && e.payload?.requestId === hangReceipt?.requestId),
        { timeoutMs: 5000 });
    const fetchAbortEnd = fetchEvents.received.find((e) => e.name === "http:fetchEnd" && e.payload?.requestId === hangReceipt?.requestId);
    recorder.assertCase(
        "HT-26 http.abort ends an http.fetch at once with a cancelled http:fetchEnd",
        fetchAborted?.cancelled === true && fetchAbortEnd?.payload.code === "CANCELLED" &&
            fetchAbortEnd.payload.cancelled === true && fetchAbortEnd.at - fetchAbortStarted < 2000,
        { aborted: fetchAborted, end: fetchAbortEnd?.payload },
        { cancelled: true, code: "CANCELLED", withinMs: 2000 },
    );

    const tooLarge = await fetchOnce({ url: `${base}/bin`, maxBytes: 100 });
    const refusedFetch = await fetchOnce({ url: `${base}/dir/sub/redirect`, redirect: "error" });
    recorder.assertCase(
        "HT-27 maxBytes and redirect: error end the request with OPERATION_FAILED",
        tooLarge.end?.payload.success === false && tooLarge.end.payload.code === "OPERATION_FAILED" &&
            refusedFetch.end?.payload.code === "OPERATION_FAILED" && refusedFetch.end.payload.status === 302 &&
            refusedFetch.head === undefined,
        { tooLarge: tooLarge.end?.payload, refused: refusedFetch.end?.payload },
        { tooLarge: "OPERATION_FAILED", refused: "OPERATION_FAILED + status 302" },
    );
    // HT-29..34 http.fetch 的 HTTP 认证：401 质询只应答一轮，跨源重定向之后不再应答
    const auth = { username: AUTH_USER, password: AUTH_PASSWORD };
    const since = (path, from) => requests.slice(from).filter((r) => r.path === path);

    let mark = requests.length;
    const basic = await fetchOnce({ url: `${base}/basic`, ...auth });
    const basicRequests = since("/basic", mark);
    recorder.assertCase(
        "HT-29 http.fetch answers a Basic challenge once with username and password",
        basic.head?.status === 200 && basicRequests.length === 2 && !basicRequests[0].headers.authorization &&
            basicRequests[1].headers.authorization?.startsWith("Basic "),
        { status: basic.head?.status, requests: basicRequests.length, end: basic.end?.payload },
        { status: 200, requests: 2 },
    );

    mark = requests.length;
    const digest = await fetchOnce({ url: `${base}/digest`, method: "POST", body: "digest-body",
        headers: { "Content-Type": "text/plain" }, ...auth });
    const digestEcho = digest.text ? JSON.parse(digest.text) : null;
    const digestRequests = since("/digest", mark);
    recorder.assertCase(
        "HT-30 http.fetch answers a Digest challenge and sends the request body again in full",
        digest.head?.status === 200 && digestEcho?.body === "digest-body" && digestRequests.length === 2 &&
            digestRequests.every((r) => r.body === "digest-body"),
        { status: digest.head?.status, echo: digestEcho, requests: digestRequests.length },
        { status: 200, body: "digest-body" },
    );

    mark = requests.length;
    const wrong = await fetchOnce({ url: `${base}/basic`, username: AUTH_USER, password: "wrong" });
    recorder.assertCase(
        "HT-31 a second 401 reaches the page as the response, after one answer",
        wrong.head?.status === 401 && wrong.end?.payload?.success === true && since("/basic", mark).length === 2,
        { status: wrong.head?.status, requests: since("/basic", mark).length },
        { status: 401, requests: 2 },
    );

    mark = requests.length;
    const anonymous = await fetchOnce({ url: `${base}/basic` });
    recorder.assertCase(
        "HT-32 without username the 401 reaches the page and nothing is answered",
        anonymous.head?.status === 401 && since("/basic", mark).length === 1,
        { status: anonymous.head?.status, requests: since("/basic", mark).length },
        { status: 401, requests: 1 },
    );

    mark = requests.length;
    const crossAuth = await fetchOnce({ url: `${base}/to-cross-basic`, ...auth });
    const crossRequests = since("/basic", mark);
    recorder.assertCase(
        "HT-33 after a redirect to another origin the host no longer answers the challenge",
        crossAuth.head?.status === 401 && crossAuth.head?.redirected === true && crossRequests.length === 1 &&
            !crossRequests[0].headers.authorization,
        { status: crossAuth.head?.status, requests: crossRequests.length },
        { status: 401, requests: 1 },
    );

    const passwordOnly = await call("http.fetch", { url: `${base}/basic`, password: "x" });
    recorder.assertCase(
        "HT-34 password without username fails with INVALID_PARAMS",
        failedWith(passwordOnly, "INVALID_PARAMS"),
        passwordOnly,
        { code: "INVALID_PARAMS" },
    );

    // HT-35..39 任意请求方法、saveTo 与 bodyFile（设计稿 §15）
    const propfind = await fetchOnce({ url: `${base}/echo`, method: "PROPFIND", body: "<propfind/>",
        headers: { "Content-Type": "application/xml", Depth: "1" } });
    const lowerGet = await fetchOnce({ url: `${base}/echo`, method: "get" });
    const badMethods = [];
    for (const method of ["TRACE", "connect", "GET /", ""]) badMethods.push(await call("http.fetch", { url: `${base}/echo`, method }));
    recorder.assertCase(
        "HT-35 http.fetch sends PROPFIND as given, uppercases get, and rejects TRACE, CONNECT and non-tokens with INVALID_PARAMS",
        JSON.parse(propfind.text || "{}").method === "PROPFIND" && JSON.parse(propfind.text || "{}").body === "<propfind/>" &&
            JSON.parse(lowerGet.text || "{}").method === "GET" && badMethods.every((r) => failedWith(r, "INVALID_PARAMS")),
        { propfind: propfind.text, lowerGet: lowerGet.text, badMethods },
        { propfind: "PROPFIND <propfind/>", lowerGet: "GET", bad: "INVALID_PARAMS" },
    );

    const fetchSaved = await fetchOnce({ url: `${base}/download`, saveTo: `%TEMP%\\${runId}\\fetch.bin` });
    const fetchSavedPath = fetchSaved.end?.payload.path;
    const lastReceive = fetchSaved.progress.filter((p) => p.phase === "receive").at(-1);
    recorder.assertCase(
        "HT-36 saveTo writes a 2xx body to the file without chunks, leaves no .part and reports the final progress",
        fetchSaved.head?.status === 200 && fetchSaved.chunks.length === 0 && fetchSaved.end?.payload.success === true &&
            fetchSaved.end.payload.bytes === 11 && fetchSavedPath && readFileSync(fetchSavedPath, "utf8") === "download-ok" &&
            !existsSync(`${fetchSavedPath}.part`) && lastReceive?.bytes === 11 && lastReceive.total === 11,
        { end: fetchSaved.end?.payload, chunks: fetchSaved.chunks.length, progress: fetchSaved.progress },
        { bytes: 11, chunks: 0, content: "download-ok", progress: { phase: "receive", bytes: 11, total: 11 } },
    );

    let fetchKeep;
    if (downloadDir) {
        const keepPath = join(downloadDir, "fetch-keep.bin");
        const keepSaveTo = `%TEMP%\\${runId}\\fetch-keep.bin`;
        writeFileSync(keepPath, "original");
        const errorStatus = await fetchOnce({ url: `${base}/basic`, saveTo: keepSaveTo });
        const afterError = readFileSync(keepPath, "utf8");
        const truncated = await fetchOnce({ url: `${base}/truncate`, saveTo: keepSaveTo });
        const headSave = await call("http.fetch", { url: `${base}/download`, method: "HEAD", saveTo: keepSaveTo });
        fetchKeep = { errorStatus: errorStatus.head?.status, errorText: errorStatus.text, errorPath: errorStatus.end?.payload.path,
            afterError, truncated: truncated.end?.payload, content: readFileSync(keepPath, "utf8"),
            partLeft: existsSync(`${keepPath}.part`), headSave };
    }
    recorder.assertCase(
        "HT-37 saveTo leaves the file alone for a non-2xx status and sends its body, keeps it after a failure, and rejects HEAD",
        fetchKeep?.errorStatus === 401 && fetchKeep.errorText === "unauthorized" && fetchKeep.errorPath === undefined &&
            fetchKeep.afterError === "original" && fetchKeep.truncated?.code === "OPERATION_FAILED" &&
            fetchKeep.content === "original" && fetchKeep.partLeft === false && failedWith(fetchKeep.headSave, "INVALID_PARAMS"),
        fetchKeep,
        { errorStatus: 401, errorText: "unauthorized", content: "original", truncated: "OPERATION_FAILED", head: "INVALID_PARAMS" },
    );

    const emptySaves = [];
    const responseOrder = (id) => fetchEvents.received
        .filter((e) => e.payload?.requestId === id && e.name !== "http:fetchProgress")
        .map((e) => e.name);
    const headThenEnd = (names) =>
        names.length === 2 && names[0] === "http:fetchHead" && names[1] === "http:fetchEnd";
    if (downloadDir) {
        // 用目录占住目标文件名，让 .part 能创建，直到替换目标时才失败
        const occupied = join(downloadDir, "occupied");
        mkdirSync(occupied);
        for (const [status, route] of [[204, "no-content"], [205, "reset-content"]]) {
            const url = `${base}/${route}`;
            const target = join(downloadDir, `empty-${status}.bin`);
            writeFileSync(target, "original");
            const saved = await fetchOnce({ url, saveTo: target });
            const refused = await fetchOnce({ url, saveTo: occupied });
            await fetchEvents.drain();
            emptySaves.push({
                status,
                savedEvents: responseOrder(saved.receipt?.requestId),
                refusedEvents: responseOrder(refused.receipt?.requestId),
                savedStatus: saved.head?.status,
                saved: saved.end?.payload,
                length: existsSync(target) ? readFileSync(target).length : null,
                refusedStatus: refused.head?.status,
                refused: refused.end?.payload,
                chunks: saved.chunks?.length + refused.chunks?.length,
                partLeft: existsSync(`${target}.part`) || existsSync(`${occupied}.part`),
            });
        }
    }
    recorder.assertCase(
        "HT-40 saveTo reports the file commit outcome after a 204 or 205 response head",
        emptySaves.length === 2 && emptySaves.every((r) =>
            headThenEnd(r.savedEvents) && headThenEnd(r.refusedEvents) &&
            r.savedStatus === r.status && r.saved?.success === true && r.saved.bytes === 0 &&
            r.length === 0 && r.refusedStatus === r.status && failedWith(r.refused, "OPERATION_FAILED") &&
            r.chunks === 0 && !r.partLeft),
        emptySaves,
        { statuses: [204, 205], savedBytes: 0, replacementFailure: "OPERATION_FAILED", chunks: 0, partLeft: false },
    );

    let upload;
    if (downloadDir) {
        const uploadBody = "upload-body-".repeat(10);
        writeFileSync(join(downloadDir, "upload.bin"), uploadBody);
        const bodyFile = `%TEMP%\\${runId}\\upload.bin`;
        const put = await fetchOnce({ url: `${base}/echo`, method: "PUT", bodyFile,
            headers: { "Content-Type": "application/octet-stream" } });
        const kept307 = await fetchOnce({ url: `${base}/to-same?status=307`, method: "POST", bodyFile });
        mark = requests.length;
        const digestFile = await fetchOnce({ url: `${base}/digest`, method: "POST", bodyFile, ...auth });
        const missing = await fetchOnce({ url: `${base}/echo`, method: "PUT", bodyFile: `%TEMP%\\${runId}\\missing.bin` });
        const both = await call("http.fetch", { url: `${base}/echo`, method: "PUT", body: "a", bodyFile });
        upload = { size: uploadBody.length, put: put.text && JSON.parse(put.text), progress: put.progress,
            kept307: kept307.text && JSON.parse(kept307.text).body === uploadBody,
            digest: { status: digestFile.head?.status, bodies: since("/digest", mark).map((r) => r.body === uploadBody) },
            missing: missing.end?.payload, both };
    }
    const lastSend = upload?.progress?.filter((p) => p.phase === "send").at(-1);
    recorder.assertCase(
        "HT-38 bodyFile sends the file as given, again in full after a 307 and a Digest challenge, and reports send progress",
        upload?.put?.method === "PUT" && upload.put.body === "upload-body-".repeat(10) &&
            upload.put.contentType === "application/octet-stream" && lastSend?.bytes === upload.size &&
            lastSend.total === upload.size && upload.kept307 === true && upload.digest.status === 200 &&
            upload.digest.bodies.length === 2 && upload.digest.bodies.every(Boolean),
        upload,
        { put: "PUT upload-body-x10", progress: { phase: "send", bytes: 120, total: 120 }, kept307: true, digest: [true, true] },
    );
    recorder.assertCase(
        "HT-39 a missing bodyFile ends with OPERATION_FAILED, and body with bodyFile fails with INVALID_PARAMS",
        upload?.missing?.success === false && upload.missing.code === "OPERATION_FAILED" && failedWith(upload.both, "INVALID_PARAMS"),
        { missing: upload?.missing, both: upload?.both },
        { missing: "OPERATION_FAILED", both: "INVALID_PARAMS" },
    );

    await fetchEvents.stop();

    // HT-28 http.requestLocalAccess 的参数检查。合规的申请会弹出对话框，留给人工测试
    const badOrigins = [];
    for (const origin of ["http://192.168.1.2:11434", "http://127.0.0.1:11434/api", "ftp://127.0.0.1", "http://user@localhost"]) {
        badOrigins.push(await call("http.requestLocalAccess", { origin, reason: "e2e" }));
    }
    const longReason = await call("http.requestLocalAccess", { origin: "http://127.0.0.1:11434", reason: "x".repeat(201) });
    recorder.assertCase(
        "HT-28 http.requestLocalAccess rejects endpoints off this computer, paths, other schemes and long reasons with INVALID_PARAMS",
        badOrigins.every((r) => failedWith(r, "INVALID_PARAMS")) && failedWith(longReason, "INVALID_PARAMS"),
        { badOrigins, longReason },
        { code: "INVALID_PARAMS" },
    );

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
